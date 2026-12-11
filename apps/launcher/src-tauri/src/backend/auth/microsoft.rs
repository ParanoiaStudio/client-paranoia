//! Chaîne Microsoft → Xbox Live → XSTS → Minecraft avec le client ID du launcher officiel
//! et la redirection `oauth20_desktop.srf` interceptée par la fenêtre de connexion.

use crate::launch::net;
use serde_json::{json, Value};
use std::time::Duration;

const CLIENT_ID: &str = "00000000402b5328";
const LIVE: &str = "https://login.live.com";
const TIMEOUT: Duration = Duration::from_secs(20);

/// `definitive` : le jeton de renouvellement est refusé, il faut se reconnecter ;
/// sinon c'est un problème réseau ou de service, on peut réessayer.
#[derive(Debug)]
pub struct AuthFailure {
    pub message: String,
    pub definitive: bool,
}

fn transient(message: String) -> AuthFailure {
    AuthFailure { message, definitive: false }
}

pub struct Tokens {
    pub uuid: String,
    pub username: String,
    pub skin_url: Option<String>,
    pub access_token: String,
    pub refresh_token: String,
    pub expires_at: String,
}

pub fn authorize_url(redirect_uri: &str, state: &str) -> String {
    let mut url = url::Url::parse(&format!("{LIVE}/oauth20_authorize.srf")).unwrap();
    url.query_pairs_mut()
        .append_pair("client_id", CLIENT_ID)
        .append_pair("response_type", "code")
        .append_pair("redirect_uri", redirect_uri)
        .append_pair("scope", "XboxLive.signin offline_access openid profile email")
        .append_pair("state", state)
        .append_pair("prompt", "select_account");
    url.into()
}

async fn oauth_tokens(params: &[(&str, &str)]) -> Result<(String, Option<String>), AuthFailure> {
    let resp = net::http()
        .post(format!("{LIVE}/oauth20_token.srf"))
        .form(params)
        .timeout(TIMEOUT)
        .send()
        .await
        .map_err(|e| transient(format!("Microsoft injoignable: {e}")))?;
    let status = resp.status();
    let body: Value = resp.json().await.unwrap_or(Value::Null);
    if !status.is_success() {
        let code = body["error"].as_str().unwrap_or("");
        let detail = if code.is_empty() { String::new() } else { format!(" {code}") };
        return Err(AuthFailure {
            message: format!("Microsoft a refuse le renouvellement ({}{detail})", status.as_u16()),
            definitive: code == "invalid_grant",
        });
    }
    let access = body["access_token"].as_str().ok_or_else(|| transient("réponse Microsoft sans access_token".into()))?;
    Ok((access.into(), body["refresh_token"].as_str().map(String::from)))
}

async fn step(name: &str, req: reqwest::RequestBuilder) -> Result<Value, AuthFailure> {
    let resp = req.timeout(TIMEOUT).send().await.map_err(|e| transient(format!("{name} injoignable: {e}")))?;
    if !resp.status().is_success() {
        return Err(transient(format!("{name} a repondu {}", resp.status().as_u16())));
    }
    resp.json().await.map_err(|e| transient(format!("{name}: réponse illisible ({e})")))
}

async fn minecraft_account(ms_token: &str, refresh_token: String) -> Result<Tokens, AuthFailure> {
    let http = net::http();
    let xbl = step(
        "Xbox Live",
        http.post("https://user.auth.xboxlive.com/user/authenticate").header("Accept", "application/json").json(&json!({
            "Properties": { "AuthMethod": "RPS", "SiteName": "user.auth.xboxlive.com", "RpsTicket": format!("d={ms_token}") },
            "RelyingParty": "http://auth.xboxlive.com",
            "TokenType": "JWT",
        })),
    )
    .await?;
    let xsts = step(
        "XSTS",
        http.post("https://xsts.auth.xboxlive.com/xsts/authorize").header("Accept", "application/json").json(&json!({
            "Properties": { "SandboxId": "RETAIL", "UserTokens": [xbl["Token"]] },
            "RelyingParty": "rp://api.minecraftservices.com/",
            "TokenType": "JWT",
        })),
    )
    .await?;
    let uhs = xsts["DisplayClaims"]["xui"][0]["uhs"].as_str().or(xbl["DisplayClaims"]["xui"][0]["uhs"].as_str()).unwrap_or("");
    let xsts_token = xsts["Token"].as_str().unwrap_or("");
    let mc = step(
        "Minecraft",
        http.post("https://api.minecraftservices.com/authentication/login_with_xbox")
            .header("Accept", "application/json")
            .header("User-Agent", "MinecraftLauncher/2.2.10675")
            .json(&json!({ "identityToken": format!("XBL3.0 x={uhs};{xsts_token}"), "ensureLegacyEnabled": true })),
    )
    .await?;
    let access = mc["access_token"].as_str().ok_or_else(|| transient("Minecraft: réponse sans access_token".into()))?;
    let expires_in = mc["expires_in"].as_i64().unwrap_or(0);
    let profile = step("profil Minecraft", http.get("https://api.minecraftservices.com/minecraft/profile").bearer_auth(access)).await?;
    let (Some(uuid), Some(name)) = (profile["id"].as_str(), profile["name"].as_str()) else {
        return Err(transient("profil Minecraft incomplet".into()));
    };
    eprintln!("[auth] connecté en tant que {name}");
    Ok(Tokens {
        uuid: uuid.into(),
        username: name.into(),
        skin_url: profile["skins"][0]["url"].as_str().map(String::from),
        access_token: access.into(),
        refresh_token,
        expires_at: (chrono::Utc::now() + chrono::Duration::seconds(expires_in)).to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
    })
}

pub async fn complete_callback(code: &str, redirect_uri: &str) -> Result<Tokens, AuthFailure> {
    let (ms, refresh) = oauth_tokens(&[
        ("client_id", CLIENT_ID),
        ("code", code),
        ("grant_type", "authorization_code"),
        ("redirect_uri", redirect_uri),
    ])
    .await?;
    minecraft_account(&ms, refresh.unwrap_or_default()).await
}

/// Trois essais espacés : un refus définitif (`invalid_grant`) arrête tout de suite.
pub async fn refresh(refresh_token: &str) -> Result<Tokens, AuthFailure> {
    let mut last = transient("renouvellement impossible".into());
    for attempt in 1..=3u64 {
        let result = async {
            let (ms, new_refresh) =
                oauth_tokens(&[("client_id", CLIENT_ID), ("refresh_token", refresh_token), ("grant_type", "refresh_token")]).await?;
            minecraft_account(&ms, new_refresh.unwrap_or_else(|| refresh_token.into())).await
        }
        .await;
        match result {
            Ok(t) => return Ok(t),
            Err(e) if e.definitive => return Err(e),
            Err(e) => {
                eprintln!("[auth] renouvellement en echec (essai {attempt}/3): {}", e.message);
                last = e;
                if attempt < 3 {
                    tokio::time::sleep(Duration::from_millis(attempt * 1500)).await;
                }
            }
        }
    }
    Err(last)
}
