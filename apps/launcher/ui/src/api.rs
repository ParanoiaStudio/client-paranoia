//! Accès au backend Rust : commande Tauri `api` (routes `/v1/...`) et commandes dédiées.

use crate::tauri::{invoke, CommandError};
use crate::types::*;
use serde::de::DeserializeOwned;
use serde_json::{json, Value};

pub type ApiResult<T> = Result<T, CommandError>;

pub fn enc(s: &str) -> String {
    js_sys::encode_uri_component(s).into()
}

/// Chaîne de requête à partir des paires non vides.
pub fn query(pairs: &[(&str, Option<String>)]) -> String {
    let parts: Vec<String> = pairs
        .iter()
        .filter_map(|(k, v)| v.as_ref().filter(|v| !v.is_empty()).map(|v| format!("{k}={}", enc(v))))
        .collect();
    if parts.is_empty() { String::new() } else { format!("?{}", parts.join("&")) }
}

pub async fn call<T: DeserializeOwned>(method: &str, path: &str, body: Option<Value>) -> ApiResult<T> {
    invoke("api", &json!({ "method": method, "path": path, "body": body })).await
}

pub async fn get<T: DeserializeOwned>(path: &str) -> ApiResult<T> {
    call("GET", path, None).await
}

pub async fn post<T: DeserializeOwned>(path: &str, body: Value) -> ApiResult<T> {
    call("POST", path, Some(body)).await
}

// Comptes

pub async fn authorize_url(redirect_uri: &str) -> ApiResult<String> {
    let v: Value = get(&format!("/v1/auth/microsoft/url{}", query(&[("redirectUri", Some(redirect_uri.into()))]))).await?;
    Ok(v["authorizeUrl"].as_str().unwrap_or_default().to_string())
}

pub async fn complete_callback(code: &str, state: &str, redirect_uri: &str) -> ApiResult<Account> {
    post("/v1/auth/microsoft/callback", json!({ "code": code, "state": state, "redirectUri": redirect_uri })).await
}

pub async fn accounts() -> ApiResult<Vec<Account>> {
    get("/v1/auth/accounts").await
}

pub enum Renewal {
    Ok(Account),
    Relogin,
    Banned(String),
    Retry(String),
}

pub async fn refresh_account(id: &str) -> Renewal {
    match post::<Account>(&format!("/v1/auth/accounts/{}/refresh", enc(id)), Value::Null).await {
        Ok(a) => Renewal::Ok(a),
        Err(e) if e.status == 403 => Renewal::Banned(e.message),
        Err(e) if e.status == 401 || e.status == 404 => Renewal::Relogin,
        Err(e) => Renewal::Retry(e.message),
    }
}

pub async fn forget_account(id: &str) -> ApiResult<()> {
    call("DELETE", &format!("/v1/auth/accounts/{}", enc(id)), None).await
}

const ACTIVE_KEY: &str = "paranoia_active_account_id";

pub async fn active_account() -> Option<String> {
    let local = crate::util::storage_get(ACTIVE_KEY);
    match get::<Value>("/v1/auth/accounts/active").await {
        Ok(v) => v["id"].as_str().map(str::to_string).or(local),
        Err(_) => local,
    }
}

pub fn set_active_account(id: Option<&str>) {
    match id {
        None => crate::util::storage_remove(ACTIVE_KEY),
        Some(id) => {
            crate::util::storage_set(ACTIVE_KEY, id);
            let path = format!("/v1/auth/accounts/{}/active", enc(id));
            leptos::task::spawn_local(async move {
                let _ = call::<Value>("PUT", &path, None).await;
            });
        }
    }
}

// Catalogue, réglages, actualités

pub async fn remote_config() -> ApiResult<RemoteConfig> {
    get("/v1/catalog/remote-config").await
}

pub async fn settings() -> ApiResult<Settings> {
    get("/v1/settings").await
}

pub async fn save_settings(s: &Settings) -> ApiResult<Settings> {
    call("PUT", "/v1/settings", Some(serde_json::to_value(s).unwrap_or_default())).await
}

pub async fn news() -> ApiResult<Vec<NewsItem>> {
    get("/v1/news").await
}

// Profils

pub async fn profiles() -> ApiResult<Vec<Profile>> {
    get("/v1/profiles").await
}

pub async fn create_profile(body: Value) -> ApiResult<Profile> {
    post("/v1/profiles", body).await
}

pub async fn delete_profile(id: &str) -> ApiResult<()> {
    call("DELETE", &format!("/v1/profiles/{}", enc(id)), None).await
}

pub async fn duplicate_profile(id: &str) -> ApiResult<Profile> {
    post(&format!("/v1/profiles/{}/duplicate", enc(id)), Value::Null).await
}

pub async fn favorite_profile(id: &str) -> ApiResult<Profile> {
    post(&format!("/v1/profiles/{}/favorite", enc(id)), Value::Null).await
}

pub async fn update_profile(id: &str, patch: Value) -> ApiResult<Profile> {
    call("PATCH", &format!("/v1/profiles/{}", enc(id)), Some(patch)).await
}

pub async fn export_profile(id: &str) -> ApiResult<Value> {
    get(&format!("/v1/profiles/{}/export", enc(id))).await
}

pub async fn import_profile(body: Value) -> ApiResult<Profile> {
    post("/v1/profiles/import", body).await
}

pub async fn migrate_profile(body: Value) -> ApiResult<Profile> {
    post("/v1/profiles/migrate", body).await
}

pub async fn import_archive(path: &str) -> ApiResult<Profile> {
    post("/v1/profiles/import-archive", json!({ "archivePath": path })).await
}

pub async fn import_url(url: &str) -> ApiResult<Profile> {
    post("/v1/profiles/import-url", json!({ "url": url })).await
}

pub async fn import_keybinds(profile_id: &str, source: Value) -> ApiResult<Value> {
    post(&format!("/v1/profiles/{}/import-keybinds", enc(profile_id)), source).await
}

pub async fn inspect_sources(paths: &[String]) -> ApiResult<Vec<SourceInfo>> {
    post("/v1/profiles/inspect-sources", json!({ "paths": paths })).await
}

pub async fn import_paths(paths: &[String]) -> ApiResult<Value> {
    post("/v1/profiles/import-paths", json!({ "paths": paths })).await
}

// Mods

pub async fn search_mods(q: &str, game_version: Option<String>, loader: Option<String>, kind: &str, limit: u32, offset: u32) -> ApiResult<SearchResult> {
    get(&format!(
        "/v1/mods/search{}",
        query(&[
            ("query", Some(q.to_string())),
            ("gameVersion", game_version),
            ("loader", loader),
            ("projectType", Some(kind.to_string())),
            ("limit", Some(limit.to_string())),
            ("offset", (offset > 0).then(|| offset.to_string())),
        ])
    ))
    .await
}

pub async fn project(id: &str) -> ApiResult<ModProject> {
    get(&format!("/v1/mods/projects/{}", enc(id))).await
}

pub async fn project_versions(id: &str, game_version: Option<String>, loader: Option<String>) -> ApiResult<Vec<ModVersion>> {
    get(&format!("/v1/mods/projects/{}/versions{}", enc(id), query(&[("gameVersion", game_version), ("loader", loader)]))).await
}

pub async fn install_mod(body: Value) -> ApiResult<Value> {
    post("/v1/mods/install", body).await
}

pub async fn installed_mods(profile_id: &str, kind: &str) -> ApiResult<Vec<InstalledMod>> {
    get(&format!("/v1/mods/installed/{}?type={}", enc(profile_id), enc(kind))).await
}

pub async fn toggle_mod(profile_id: &str, file: &str, kind: &str) -> ApiResult<InstalledMod> {
    post(&format!("/v1/mods/installed/{}/{}/toggle", enc(profile_id), enc(file)), json!({ "type": kind })).await
}

pub async fn remove_mod(profile_id: &str, file: &str, kind: &str) -> ApiResult<()> {
    call("DELETE", &format!("/v1/mods/installed/{}/{}?type={}", enc(profile_id), enc(file), enc(kind)), None).await
}

pub async fn install_modpack(project_id: &str, version_id: Option<String>, name: Option<String>) -> ApiResult<Profile> {
    post("/v1/mods/modpacks/install", json!({ "projectId": project_id, "versionId": version_id, "name": name })).await
}

pub async fn mod_conflicts(profile_id: &str) -> ApiResult<ConflictReport> {
    get(&format!("/v1/mods/conflicts/{}", enc(profile_id))).await
}

pub async fn fix_conflicts(profile_id: &str, groups: Value) -> ApiResult<FixResult> {
    post(&format!("/v1/mods/conflicts/{}/fix", enc(profile_id)), json!({ "groups": groups })).await
}

// Lancement, journaux, Java

pub async fn launch(profile_id: &str, minecraft_version: &str, ram_mb: u32, account_id: &str) -> ApiResult<()> {
    invoke("launch_profile", &json!({ "profileId": profile_id, "minecraftVersion": minecraft_version, "ramMb": ram_mb, "accountId": account_id })).await
}

pub async fn launch_status(profile_id: &str) -> ApiResult<LaunchStatus> {
    invoke("launch_status", &json!({ "profileId": profile_id })).await
}

pub async fn cancel_launch(profile_id: &str) -> ApiResult<()> {
    invoke("cancel_launch", &json!({ "profileId": profile_id })).await
}

pub async fn stop_all_games() -> ApiResult<()> {
    invoke("stop_all_games", &json!({})).await
}

pub async fn ban_status() -> ApiResult<Value> {
    get("/v1/launcher/ban").await
}

pub async fn game_logs() -> ApiResult<Vec<String>> {
    let v: Value = get("/v1/launcher/logs").await?;
    Ok(serde_json::from_value(v["logs"].clone()).unwrap_or_default())
}

pub async fn log_file(profile_id: Option<String>) -> ApiResult<LogFile> {
    get(&format!("/v1/launcher/logs/file{}", query(&[("profileId", profile_id)]))).await
}

pub async fn clear_logs() -> ApiResult<Value> {
    post("/v1/launcher/logs/clear", Value::Null).await
}

pub async fn detect_java() -> ApiResult<Vec<JavaFound>> {
    get("/v1/launcher/java").await
}

pub async fn install_java(major: u32) -> ApiResult<Value> {
    post("/v1/launcher/java/install", json!({ "major": major })).await
}

pub async fn bug_report(body: Value) -> ApiResult<Value> {
    post("/v1/reports/bug", body).await
}

pub async fn open_external(url: &str) -> ApiResult<()> {
    invoke("open_external_url", &json!({ "url": url })).await
}

pub async fn open_instance_folder(profile_id: &str) -> ApiResult<()> {
    invoke("open_instance_folder", &json!({ "profileId": profile_id })).await
}

pub async fn self_destruct() -> ApiResult<()> {
    invoke("self_destruct", &json!({})).await
}
