//! Cosmétiques Paranoia : catalogue public, et profil/achat/équipement authentifiés par une session
//! Paranoia obtenue via le « join » Mojang (le serveur vérifie que le joueur possède bien le compte).

use super::auth::{self, accounts::{self, Account}};
use super::catalog::PARANOIA_API;
use super::ApiError;
use crate::launch::net;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

const MOJANG_JOIN_URL: &str = "https://sessionserver.mojang.com/session/minecraft/join";

/// Jeton de session Paranoia par compte, avec son échéance.
static SESSIONS: Mutex<Option<HashMap<String, (String, Instant)>>> = Mutex::new(None);
/// Une seule authentification à la fois (le serverId de Mojang est à usage unique).
static AUTH: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

fn unreachable_service() -> ApiError {
    ApiError::new(502, "Service Paranoia injoignable. Reessaie dans un instant.")
}

async fn call(method: reqwest::Method, path: &str, token: Option<&str>, body: Option<&Value>) -> Result<Value, ApiError> {
    let mut req = net::http().request(method, format!("{PARANOIA_API}{path}")).timeout(Duration::from_secs(8)).header("accept", "application/json");
    if let Some(t) = token {
        req = req.bearer_auth(t);
    }
    if let Some(b) = body {
        req = req.json(b);
    }
    let resp = req.send().await.map_err(|_| unreachable_service())?;
    let status = resp.status().as_u16();
    let data: Value = resp.json().await.unwrap_or(Value::Null);
    if !(200..300).contains(&status) {
        let detail = data["error"].as_str().map(String::from).unwrap_or_else(|| format!("Reponse {status}"));
        return Err(ApiError::new(status, detail));
    }
    Ok(data)
}

fn cached(id: &str) -> Option<String> {
    let guard = SESSIONS.lock().unwrap();
    guard.as_ref()?.get(id).filter(|(_, until)| *until > Instant::now()).map(|(t, _)| t.clone())
}

async fn authenticate(stored: &Account) -> Result<String, ApiError> {
    let _one = AUTH.lock().await;
    let account = match auth::usable_session(&stored.id).await {
        Ok(a) => a.unwrap_or_else(|| stored.clone()),
        Err(_) => return Err(ApiError::new(409, "Session Minecraft expiree. Reconnecte ton compte dans le launcher.")),
    };
    let begin = call(reqwest::Method::POST, "/v1/auth/begin", None, None).await?;
    let server_id = begin["serverId"].as_str().ok_or_else(unreachable_service)?.to_string();
    let join = net::http()
        .post(MOJANG_JOIN_URL)
        .timeout(Duration::from_secs(8))
        .json(&json!({
            "accessToken": account.access_token,
            "selectedProfile": account.minecraft_uuid.replace('-', ""),
            "serverId": server_id,
        }))
        .send()
        .await
        .map_err(|_| unreachable_service())?;
    let status = join.status().as_u16();
    if status != 200 && status != 204 {
        return Err(ApiError::new(status, "Session Minecraft refusee par Mojang. Reconnecte ton compte dans le launcher."));
    }
    let issued = call(
        reqwest::Method::POST,
        "/v1/auth/complete",
        None,
        Some(&json!({ "username": account.minecraft_username, "serverId": server_id })),
    )
    .await?;
    let token = issued["token"].as_str().ok_or_else(unreachable_service)?.to_string();
    let ttl = issued["expiresIn"].as_u64().unwrap_or(0).saturating_sub(60);
    SESSIONS.lock().unwrap().get_or_insert_with(HashMap::new).insert(account.id.clone(), (token.clone(), Instant::now() + Duration::from_secs(ttl)));
    Ok(token)
}

async fn with_session(account: &Account, method: reqwest::Method, path: &str, body: Option<&Value>) -> Result<Value, ApiError> {
    let token = match cached(&account.id) {
        Some(t) => t,
        None => authenticate(account).await?,
    };
    match call(method.clone(), path, Some(&token), body).await {
        Err(e) if e.status == 401 => {
            if let Some(s) = SESSIONS.lock().unwrap().as_mut() {
                s.remove(&account.id);
            }
            call(method, path, Some(&authenticate(account).await?), body).await
        }
        other => other,
    }
}

/// Le compte demandé, sinon le premier enregistré (comportement de l'ancien backend).
fn resolve(account_id: Option<&str>) -> Result<Account, ApiError> {
    let list = accounts::list();
    let found = match account_id.filter(|s| !s.is_empty()) {
        Some(id) => list.into_iter().find(|a| a.id == id),
        None => list.into_iter().next(),
    };
    found.ok_or_else(|| ApiError::new(409, "Aucun compte Minecraft connecte"))
}

/// Un 401 du service Paranoia après nouvelle tentative est une panne côté service, pas une session à refaire.
fn map(r: Result<Value, ApiError>) -> Result<Value, ApiError> {
    r.map_err(|e| if e.status == 401 { ApiError::new(502, e.message) } else { e })
}

pub async fn catalog() -> Result<Value, ApiError> {
    map(call(reqwest::Method::GET, "/v1/cosmetics/catalog", None, None).await)
}

pub async fn me(account_id: Option<&str>) -> Result<Value, ApiError> {
    let account = resolve(account_id)?;
    map(with_session(&account, reqwest::Method::GET, "/v1/cosmetics/me", None).await)
}

pub async fn purchase(body: &Value) -> Result<Value, ApiError> {
    let id = body["id"].as_str().filter(|s| !s.is_empty()).ok_or_else(|| ApiError::bad_request("Requete invalide"))?;
    let account = resolve(body["accountId"].as_str())?;
    map(with_session(&account, reqwest::Method::POST, "/v1/cosmetics/purchase", Some(&json!({ "id": id }))).await)
}

pub async fn set_equipped(body: &Value) -> Result<Value, ApiError> {
    let ids: Vec<String> = serde_json::from_value(body["ids"].clone()).map_err(|_| ApiError::bad_request("Requete invalide"))?;
    if ids.len() > 16 {
        return Err(ApiError::bad_request("Requete invalide"));
    }
    let account = resolve(body["accountId"].as_str())?;
    map(with_session(&account, reqwest::Method::PUT, "/v1/cosmetics/equipped", Some(&json!({ "ids": ids }))).await)
}
