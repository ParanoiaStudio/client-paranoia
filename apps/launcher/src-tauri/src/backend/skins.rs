//! Skin Minecraft du compte : lecture, envoi (PNG ou copie du skin d'un autre joueur) et réinitialisation via l'API Mojang.

use super::auth::{self, accounts};
use super::ApiError;
use crate::launch::net;
use base64::Engine;
use serde_json::{json, Value};
use std::time::Duration;

const PROFILE_URL: &str = "https://api.minecraftservices.com/minecraft/profile";
const SKINS_URL: &str = "https://api.minecraftservices.com/minecraft/profile/skins";
const MAX_SKIN_BYTES: usize = 24 * 1024;
const PNG_MAGIC: [u8; 8] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

fn validate_png(png: &[u8]) -> Result<(), ApiError> {
    if png.len() > MAX_SKIN_BYTES {
        return Err(ApiError::new(413, "Image trop lourde: un skin pese moins de 24 Ko."));
    }
    if png.len() < 24 || png[..8] != PNG_MAGIC {
        return Err(ApiError::new(422, "Ce fichier n'est pas une image PNG."));
    }
    let width = u32::from_be_bytes(png[16..20].try_into().unwrap());
    let height = u32::from_be_bytes(png[20..24].try_into().unwrap());
    if width != 64 || (height != 64 && height != 32) {
        return Err(ApiError::new(422, format!("Dimensions invalides ({width}x{height}): un skin fait 64x64 ou 64x32.")));
    }
    Ok(())
}

async fn account_for(account_id: Option<&str>) -> Result<accounts::Account, ApiError> {
    let id = match account_id.filter(|s| !s.is_empty()) {
        Some(id) => id.to_string(),
        None => accounts::list().into_iter().next().map(|a| a.id).ok_or_else(|| ApiError::new(409, "Aucun compte Minecraft connecte"))?,
    };
    match auth::usable_session(&id).await {
        Ok(Some(a)) => Ok(a),
        Ok(None) => Err(ApiError::new(404, "Compte introuvable")),
        Err(_) => Err(ApiError::new(401, "Session expiree. Reconnecte ton compte dans le launcher.")),
    }
}

async fn mojang(req: reqwest::RequestBuilder, token: &str) -> Result<Value, ApiError> {
    let resp = req
        .bearer_auth(token)
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| ApiError::new(502, format!("Mojang injoignable: {e}")))?;
    let status = resp.status().as_u16();
    let data: Value = resp.json().await.unwrap_or(Value::Null);
    if !(200..300).contains(&status) {
        let detail = data["errorMessage"].as_str().map(String::from).unwrap_or_else(|| format!("Mojang a refuse la demande ({status})."));
        return Err(ApiError::new(if status == 401 { 401 } else { 502 }, detail));
    }
    Ok(data)
}

fn active_skin(profile: &Value) -> Value {
    profile["skins"]
        .as_array()
        .and_then(|s| s.iter().find(|s| s["state"] == "ACTIVE"))
        .map_or(Value::Null, |s| json!({ "url": s["url"], "variant": s["variant"].as_str().unwrap_or("").to_lowercase() }))
}

pub async fn current(account_id: Option<&str>) -> Result<Value, ApiError> {
    let account = account_for(account_id).await?;
    let profile = mojang(net::http().get(PROFILE_URL), &account.access_token).await?;
    Ok(json!({ "skin": active_skin(&profile) }))
}

pub async fn upload(body: &Value) -> Result<Value, ApiError> {
    let variant = match body["variant"].as_str() {
        None => "classic",
        Some(v @ ("classic" | "slim")) => v,
        Some(_) => return Err(ApiError::bad_request("variant invalide")),
    };
    let png_b64 = body["png"].as_str().filter(|s| !s.is_empty());
    let username = body["username"].as_str().filter(|s| !s.is_empty());
    if png_b64.is_some_and(|p| p.len() > 40_000)
        || username.is_some_and(|u| u.len() > 16 || !u.chars().all(|c| c.is_ascii_alphanumeric() || c == '_'))
    {
        return Err(ApiError::bad_request("png ou pseudo invalide"));
    }
    let account = account_for(body["accountId"].as_str()).await?;
    let png = match (png_b64, username) {
        (Some(b64), _) => base64::engine::general_purpose::STANDARD.decode(b64).map_err(|_| ApiError::new(422, "Ce fichier n'est pas une image PNG."))?,
        (None, Some(name)) => {
            let resp = net::http()
                .get(format!("https://minotar.net/skin/{name}"))
                .timeout(Duration::from_secs(15))
                .send()
                .await
                .ok()
                .filter(|r| r.status().is_success())
                .ok_or_else(|| ApiError::new(404, format!("Skin introuvable pour « {name} »."))) ?;
            resp.bytes().await.map_err(|e| ApiError::new(502, e.to_string()))?.to_vec()
        }
        (None, None) => return Err(ApiError::bad_request("Envoie une image PNG ou un pseudo.")),
    };
    validate_png(&png)?;
    let part = reqwest::multipart::Part::bytes(png).file_name("skin.png").mime_str("image/png").map_err(|e| ApiError::internal(e.to_string()))?;
    let form = reqwest::multipart::Form::new().text("variant", variant.to_string()).part("file", part);
    let profile = mojang(net::http().post(SKINS_URL).multipart(form), &account.access_token).await?;
    let skin = active_skin(&profile);
    if let Some(url) = skin["url"].as_str() {
        accounts::set_skin(&account.id, url)?;
    }
    Ok(json!({ "skin": skin }))
}

pub async fn reset(account_id: Option<&str>) -> Result<Value, ApiError> {
    let account = account_for(account_id).await?;
    mojang(net::http().delete(format!("{SKINS_URL}/active")), &account.access_token).await?;
    accounts::set_skin(&account.id, "")?;
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png(w: u32, h: u32) -> Vec<u8> {
        let mut v = PNG_MAGIC.to_vec();
        v.extend([0, 0, 0, 13, b'I', b'H', b'D', b'R']);
        v.extend(w.to_be_bytes());
        v.extend(h.to_be_bytes());
        v
    }

    #[test]
    fn skin_png_rules() {
        assert!(validate_png(&png(64, 64)).is_ok());
        assert!(validate_png(&png(64, 32)).is_ok());
        assert_eq!(validate_png(&png(128, 128)).unwrap_err().status, 422);
        assert_eq!(validate_png(b"not a png at all, really!").unwrap_err().status, 422);
        assert_eq!(validate_png(&vec![0; MAX_SKIN_BYTES + 1]).unwrap_err().status, 413);
    }
}
