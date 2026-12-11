//! Backend du launcher en Rust, qui remplace le sidecar Node route par route.
//! L'interface appelle `api` avec la méthode et le chemin `/v1/...` d'origine ;
//! une route pas encore portée répond 501 et `http.ts` la renvoie au sidecar.

mod auth;
pub mod ban;
mod catalog;
mod conflicts;
mod cosmetics;
mod fabric_version;
mod imports;
mod instance;
pub mod launch_plan;
pub mod local_server;
pub mod logs;
mod mods;
mod paranoia_mod;
pub mod paths;
pub mod presence;
mod site;
mod skins;
mod profiles;
mod settings;
mod store;

use serde::Serialize;
use crate::launch::java;
use serde_json::Value;
use std::collections::HashMap;

#[derive(Debug, Serialize)]
pub struct ApiError {
    pub status: u16,
    pub message: String,
}

impl ApiError {
    pub fn new(status: u16, message: impl Into<String>) -> Self {
        ApiError { status, message: message.into() }
    }

    pub fn bad_request(message: impl Into<String>) -> Self {
        Self::new(400, message)
    }

    pub fn internal(message: impl Into<String>) -> Self {
        Self::new(500, message)
    }

    pub fn message(&self) -> &str {
        &self.message
    }
}

pub type ApiResult = Result<Value, ApiError>;

pub fn json<T: Serialize>(value: &T) -> ApiResult {
    serde_json::to_value(value).map_err(|e| ApiError::internal(e.to_string()))
}

/// Même format que `new Date().toISOString()` côté Node.
pub fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

fn parse<T: serde::de::DeserializeOwned>(value: Value) -> Result<T, ApiError> {
    serde_json::from_value(value).map_err(|e| ApiError::bad_request(format!("requête invalide: {e}")))
}

#[tauri::command]
pub async fn api(method: String, path: String, body: Option<Value>) -> ApiResult {
    let (route, query) = path.split_once('?').unwrap_or((path.as_str(), ""));
    let Some(route) = route.strip_prefix("/v1/") else {
        return Err(ApiError::new(404, format!("route inconnue: {path}")));
    };
    let query: HashMap<String, String> = url::form_urlencoded::parse(query.as_bytes()).into_owned().collect();
    let q = |k: &str| query.get(k).map(String::as_str);
    let segs: Vec<&str> = route.split('/').filter(|s| !s.is_empty()).collect();
    let body = body.unwrap_or(Value::Null);
    let kind = || mods::ContentType::parse(body.get("type").and_then(Value::as_str).or(q("type")));

    match (method.as_str(), segs.as_slice()) {
        ("GET", ["settings"]) => json(&settings::read()),
        ("PUT", ["settings"]) => json(&settings::write(body)?),

        ("GET", ["auth", "microsoft", "url"]) => auth::authorize_url(q("redirectUri")),
        ("POST", ["auth", "microsoft", "callback"]) => auth::callback(parse(body)?).await,
        ("GET", ["auth", "accounts"]) => Ok(auth::accounts::list().iter().map(auth::accounts::Account::public).collect()),
        ("GET", ["auth", "accounts", "summary"]) => Ok(auth::summary()),
        ("GET", ["auth", "accounts", "active"]) => Ok(serde_json::json!({ "id": auth::accounts::active_id() })),
        ("PUT", ["auth", "accounts", id, "active"]) => auth::set_active(id),
        ("DELETE", ["auth", "accounts", id]) => auth::delete(id),
        ("POST", ["auth", "accounts", id, "refresh"]) => auth::refresh(id).await,

        ("GET", ["catalog", "remote-config"]) => Ok(catalog::remote_config().await),
        ("POST", ["catalog", "manifest"]) => {
            let field = |k: &str| body[k].as_str().filter(|s| !s.is_empty()).ok_or_else(|| ApiError::bad_request(format!("{k} requis")));
            Ok(catalog::manifest(field("minecraftVersion")?, field("profileTypeId")?, field("graphicsModeId")?))
        }

        ("GET", ["paranoia-mod"]) => Ok(serde_json::json!({ "version": null, "minecraftVersions": paranoia_mod::minecraft_versions().await })),
        ("GET", ["paranoia-mod", "instances", id, "modules"]) => paranoia_mod::instance_modules(id),
        ("PATCH", ["paranoia-mod", "instances", id, "modules"]) => {
            let changes = body["changes"].as_object().ok_or_else(|| ApiError::bad_request("changes requis"))?;
            paranoia_mod::set_modules(id, changes)
        }
        ("GET", ["paranoia-mod", "presets"]) => Ok(Value::Array(paranoia_mod::presets())),
        ("POST", ["paranoia-mod", "presets"]) => {
            let profile = body["profileId"].as_str().filter(|s| !s.is_empty()).ok_or_else(|| ApiError::bad_request("profileId requis"))?;
            paranoia_mod::save_preset(profile, body["name"].as_str().unwrap_or(""))
        }
        ("DELETE", ["paranoia-mod", "presets", id]) => paranoia_mod::delete_preset(id),
        ("POST", ["paranoia-mod", "instances", id, "presets", preset, "apply"]) => paranoia_mod::apply_preset(id, preset),

        ("POST", ["mods", "modpacks", "install"]) => imports::install_modpack(&body).await,
        ("POST", ["profiles", "import-paths"]) => imports::import_paths(&body).await,
        ("POST", ["profiles", "import-archive"]) => imports::import_archive_route(&body).await,
        ("POST", ["profiles", "import-url"]) => imports::import_url(&body).await,
        ("POST", ["profiles", "inspect-sources"]) => imports::inspect_sources(&body),
        ("POST", ["profiles", "migrate"]) => imports::migrate(body),
        ("POST", ["profiles", "import"]) => json(&profiles::create(body)?),
        ("POST", ["profiles", id, "import-keybinds"]) => imports::import_keybinds(id, &body),

        ("GET", ["mods", "conflicts", id]) => conflicts::analyze(id).await,
        ("POST", ["mods", "conflicts", id, "fix"]) => conflicts::apply_fixes(id, &body).await,

        ("GET", ["news"]) => Ok(site::news().await),
        ("POST", ["reports", "bug"]) => site::bug_report(&body).await,

        ("GET", ["cosmetics", "catalog"]) => cosmetics::catalog().await,
        ("GET", ["cosmetics", "me"]) => cosmetics::me(q("accountId")).await,
        ("POST", ["cosmetics", "purchase"]) => cosmetics::purchase(&body).await,
        ("PUT", ["cosmetics", "equipped"]) => cosmetics::set_equipped(&body).await,

        ("GET", ["skins", "current"]) => skins::current(q("accountId")).await,
        ("POST", ["skins"]) => skins::upload(&body).await,
        ("DELETE", ["skins"]) => skins::reset(q("accountId")).await,

        ("GET", ["launcher", "java"]) => json(&java::detect().await),
        ("POST", ["launcher", "java", "verifier"]) => {
            let path = body["chemin"].as_str().filter(|s| !s.is_empty() && s.len() <= 512).ok_or_else(|| ApiError::bad_request("chemin invalide"))?;
            json(&java::probe(path, "choisi a la main").await)
        }
        ("POST", ["launcher", "java", "install"]) => {
            let major = body["major"].as_u64().filter(|m| (7..=30).contains(m)).ok_or_else(|| ApiError::bad_request("major invalide"))?;
            let found = java::install(major as u32).await.map_err(ApiError::internal)?;
            Ok(serde_json::json!({ "success": true, "java": found }))
        }
        ("GET", ["launcher", "ban"]) => Ok(ban::status()),
        ("GET", ["launcher", "logs"]) => Ok(logs::get()),
        ("GET", ["launcher", "logs", "file"]) => logs::literal_file(q("profileId")),
        ("POST", ["launcher", "logs", "clear"]) => Ok(logs::clear()),

        ("GET", ["profiles"]) => json(&profiles::list()),
        ("POST", ["profiles"]) => json(&profiles::create(body)?),
        ("GET", ["profiles", id, "export"]) => json(&profiles::get(id).ok_or_else(|| ApiError::new(404, "profile not found"))?),
        ("GET", ["profiles", id, "folder"]) => Ok(serde_json::json!({ "path": profiles::folder(id)? })),
        ("PATCH", ["profiles", id]) => json(&profiles::update(id, body)?),
        ("DELETE", ["profiles", id]) => profiles::delete(id).map(|_| Value::Null),
        ("POST", ["profiles", id, "duplicate"]) => json(&profiles::duplicate(id)?),
        ("POST", ["profiles", id, "favorite"]) => json(&profiles::set_favorite(id)?),

        ("GET", ["mods", "search"]) => mods::search(parse(serde_json::to_value(&query).unwrap_or_default())?).await,
        ("GET", ["mods", "projects", id]) => mods::get_project(id).await,
        ("GET", ["mods", "projects", id, "versions"]) => json(&mods::list_project_versions(id, q("gameVersion"), q("loader")).await?),
        ("POST", ["mods", "install"]) => mods::install(parse(body)?).await,
        ("GET", ["mods", "installed", id]) => json(&mods::list_installed(id, kind()?)?),
        ("POST", ["mods", "installed", id, file, "toggle"]) => json(&mods::toggle(id, file, kind()?)?),
        ("DELETE", ["mods", "installed", id, file]) => mods::remove(id, file, kind()?).map(|_| Value::Null),

        _ => Err(ApiError::new(501, "route pas encore portée en Rust")),
    }
}
