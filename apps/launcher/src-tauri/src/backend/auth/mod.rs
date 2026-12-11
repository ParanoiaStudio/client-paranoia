//! Routes `/v1/auth` : connexion Microsoft, comptes enregistrés, compte actif, renouvellement.

pub mod accounts;
mod microsoft;

use super::{ApiError, ApiResult};
use accounts::Account;
use microsoft::AuthFailure;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

const ALLOWED_REDIRECT: &str = "https://login.live.com/oauth20_desktop.srf";
const STATE_TTL: Duration = Duration::from_secs(600);

/// `state` OAuth à usage unique contre le CSRF, valable 10 minutes.
static STATES: Mutex<Option<HashMap<String, (String, Instant)>>> = Mutex::new(None);

fn issue_state(redirect_uri: &str) -> String {
    let state = format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple());
    let mut guard = STATES.lock().unwrap();
    let states = guard.get_or_insert_with(HashMap::new);
    states.retain(|_, (_, at)| at.elapsed() < STATE_TTL);
    states.insert(state.clone(), (redirect_uri.into(), Instant::now()));
    state
}

fn consume_state(state: &str) -> Option<String> {
    let mut guard = STATES.lock().unwrap();
    let (uri, at) = guard.get_or_insert_with(HashMap::new).remove(state)?;
    (at.elapsed() < STATE_TTL).then_some(uri)
}

pub fn authorize_url(redirect_uri: Option<&str>) -> ApiResult {
    let uri = redirect_uri.filter(|u| !u.is_empty()).ok_or_else(|| ApiError::bad_request("Missing redirectUri"))?;
    if uri != ALLOWED_REDIRECT {
        return Err(ApiError::bad_request("redirectUri not allowed"));
    }
    Ok(json!({ "authorizeUrl": microsoft::authorize_url(uri, &issue_state(uri)) }))
}

async fn ban_reason(account: &Account) -> Option<String> {
    super::ban::check(&account.access_token).await
}

fn banned(reason: &str) -> ApiError {
    ApiError::new(403, format!("Vous êtes banni. Raison : {reason}"))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Callback {
    code: String,
    state: String,
    redirect_uri: String,
}

pub async fn callback(body: Callback) -> ApiResult {
    if body.code.is_empty() || consume_state(&body.state).as_deref() != Some(body.redirect_uri.as_str()) {
        return Err(ApiError::bad_request("invalid or expired authentication state"));
    }
    let tokens = microsoft::complete_callback(&body.code, &body.redirect_uri)
        .await
        .map_err(|e| ApiError::new(502, e.message))?;
    let account = accounts::save(tokens)?;
    if let Some(reason) = ban_reason(&account).await {
        accounts::delete(&account.id)?;
        return Err(banned(&reason));
    }
    Ok(account.public())
}

/// Compte prêt à jouer : renouvelé s'il expire ; un refus définitif de Microsoft supprime le compte.
pub async fn usable_session(id: &str) -> Result<Option<Account>, AuthFailure> {
    let Some(account) = accounts::get(id) else { return Ok(None) };
    if !account.is_expired() {
        return Ok(Some(account));
    }
    if account.refresh_token.is_empty() {
        // jetons absents du trousseau (fichier copié depuis un autre PC, trousseau vidé) : reconnexion nécessaire
        let _ = accounts::delete(id);
        return Err(AuthFailure { message: "session absente du trousseau".into(), definitive: true });
    }
    match microsoft::refresh(&account.refresh_token).await {
        Ok(tokens) => accounts::save(tokens).map(Some).map_err(|e| AuthFailure { message: e.message().into(), definitive: false }),
        Err(e) => {
            if e.definitive {
                let _ = accounts::delete(id);
            }
            Err(e)
        }
    }
}

pub async fn refresh(id: &str) -> ApiResult {
    let account = match usable_session(id).await {
        Ok(Some(a)) => a,
        Ok(None) => return Err(ApiError::new(404, "account not found")),
        Err(e) if e.definitive => return Err(ApiError::new(401, "session expired, sign in again")),
        Err(e) => return Err(ApiError::new(503, format!("session non renouvelee: {}", e.message))),
    };
    if let Some(reason) = ban_reason(&account).await {
        return Err(banned(&reason));
    }
    Ok(account.public())
}

pub fn summary() -> Value {
    let active = accounts::active_id();
    accounts::list()
        .into_iter()
        .map(|a| {
            json!({
                "id": a.id, "minecraftUsername": a.minecraft_username, "minecraftUuid": a.minecraft_uuid,
                "active": active.as_deref() == Some(a.id.as_str()),
            })
        })
        .collect()
}

pub fn set_active(id: &str) -> ApiResult {
    if !accounts::set_active(id)? {
        return Err(ApiError::new(404, "account not found"));
    }
    Ok(Value::Null)
}

pub fn delete(id: &str) -> ApiResult {
    if !accounts::delete(id)? {
        return Err(ApiError::new(404, "account not found"));
    }
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn state_is_single_use_and_bound_to_redirect() {
        let s = issue_state(ALLOWED_REDIRECT);
        assert_eq!(consume_state(&s).as_deref(), Some(ALLOWED_REDIRECT));
        assert_eq!(consume_state(&s), None);
        assert!(authorize_url(Some("https://evil.example/cb")).is_err());
        let url = authorize_url(Some(ALLOWED_REDIRECT)).unwrap();
        assert!(url["authorizeUrl"].as_str().unwrap().contains("client_id=00000000402b5328"));
    }

    fn isolated() -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("paranoia-test-{}", uuid::Uuid::new_v4()));
        crate::backend::paths::TEST_DATA_DIR.with(|d| *d.borrow_mut() = Some(dir.clone()));
        dir
    }

    /// Compte tel qu'il est sur disque après migration : jetons au trousseau, absents du fichier.
    fn saved(id: &str, name: &str) -> Value {
        json!({ "id": id, "minecraftUuid": format!("uuid-{id}"), "minecraftUsername": name, "skinUrl": "", "expiresAt": "2099-01-01T00:00:00Z" })
    }

    fn test_id() -> String {
        format!("test-{}", uuid::Uuid::new_v4())
    }

    #[test]
    fn saved_accounts_are_restored_at_startup() {
        let dir = isolated();
        let (file, active) = (dir.join("accounts.json"), dir.join("active-account.json"));
        let (one, two) = (test_id(), test_id());
        crate::backend::store::write(&file, &json!([saved(&one, "Joueur"), saved(&two, "Amie")])).unwrap();
        crate::backend::store::write(&active, &json!({ "id": two })).unwrap();
        let on_disk = std::fs::read(&file).unwrap();

        let list = summary();
        assert_eq!(list.as_array().unwrap().len(), 2, "{list}");
        assert_eq!((list[0]["active"].clone(), list[1]["active"].clone()), (json!(false), json!(true)));
        assert_eq!(std::fs::read(&file).unwrap(), on_disk, "relire les comptes ne doit pas réécrire le fichier");

        std::fs::write(&file, b"[{ tronque").unwrap();
        assert!(accounts::list().is_empty());
        assert_eq!(std::fs::read(&file).unwrap(), b"[{ tronque", "un fichier illisible ne doit pas être écrasé");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn missing_vault_tokens_ask_to_sign_in_again() {
        let dir = isolated();
        let id = test_id();
        crate::backend::store::write(&dir.join("accounts.json"), &json!([saved(&id, "Joueur")])).unwrap();
        crate::backend::store::write(&dir.join("active-account.json"), &json!({ "id": id })).unwrap();

        let err = usable_session(&id).await.unwrap_err();
        assert!(err.definitive, "{}", err.message);
        assert!(accounts::list().is_empty());
        assert_eq!(accounts::active_id(), None);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
