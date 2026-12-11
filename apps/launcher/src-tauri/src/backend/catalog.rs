//! Catalogue : configuration distante (versions Minecraft, types de profil, événement)
//! et manifeste d'installation d'un profil, lus depuis `examples/remote-config` embarqué au build.

use super::{now_iso, paranoia_mod, paths, store};
use crate::launch::net;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

const STABLE_CONFIG: &str = include_str!("../../../../../examples/remote-config/stable-config.json");
const INSTALL_CATALOG: &str = include_str!("../../../../../examples/remote-config/install-catalog.json");
const VERSION_MANIFEST: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
pub const PARANOIA_API: &str = "https://api.paranoiastudio.fr";

fn entries() -> &'static [Value] {
    static CATALOG: OnceLock<Value> = OnceLock::new();
    CATALOG.get_or_init(|| serde_json::from_str(INSTALL_CATALOG).expect("install-catalog.json invalide"))["entries"]
        .as_array()
        .map_or(&[], Vec::as_slice)
}

struct Versions {
    releases: Vec<String>,
    snapshot: Option<String>,
    types: HashMap<String, String>,
}

static VERSIONS: Mutex<Option<(Instant, std::sync::Arc<Versions>)>> = Mutex::new(None);

fn cache_file() -> std::path::PathBuf {
    paths::data_dir().join("minecraft-versions.json")
}

async fn versions() -> Result<std::sync::Arc<Versions>, String> {
    if let Some((at, v)) = VERSIONS.lock().unwrap().as_ref() {
        if at.elapsed() < Duration::from_secs(3600) {
            return Ok(v.clone());
        }
    }
    let data = net::get_json(VERSION_MANIFEST).await?;
    let all = data["versions"].as_array().cloned().unwrap_or_default();
    let types: HashMap<String, String> = all
        .iter()
        .filter_map(|v| Some((v["id"].as_str()?.to_string(), v["type"].as_str()?.to_string())))
        .collect();
    let mut releases: Vec<&Value> = all.iter().filter(|v| v["type"] == "release").collect();
    releases.sort_by(|a, b| b["releaseTime"].as_str().unwrap_or("").cmp(a["releaseTime"].as_str().unwrap_or("")));
    let releases: Vec<String> = releases.iter().filter_map(|v| v["id"].as_str().map(String::from)).collect();
    if releases.is_empty() {
        return Err("manifeste Mojang vide".into());
    }
    let snapshot = data["latest"]["snapshot"]
        .as_str()
        .filter(|s| Some(*s) != data["latest"]["release"].as_str() && types.get(*s).map(String::as_str) == Some("snapshot"))
        .map(String::from);
    let _ = store::write(&cache_file(), &json!({ "versions": releases, "snapshot": snapshot, "updatedAt": now_iso() }));
    let v = std::sync::Arc::new(Versions { releases, snapshot, types });
    *VERSIONS.lock().unwrap() = Some((Instant::now(), v.clone()));
    Ok(v)
}

fn disk_cache() -> Option<(Vec<String>, Option<String>)> {
    let v: Value = store::read(&cache_file())?;
    let releases: Vec<String> = serde_json::from_value(v["versions"].clone()).ok().filter(|r: &Vec<String>| !r.is_empty())?;
    Some((releases, v["snapshot"].as_str().map(String::from)))
}

pub async fn version_type(mc: &str) -> String {
    if let Some((_, v)) = VERSIONS.lock().unwrap().as_ref() {
        return v.types.get(mc).cloned().unwrap_or_else(|| "release".into());
    }
    if let Some((_, snapshot)) = disk_cache() {
        tauri::async_runtime::spawn(async { let _ = versions().await; });
        return if snapshot.as_deref() == Some(mc) { "snapshot".into() } else { "release".into() };
    }
    match versions().await {
        Ok(v) => v.types.get(mc).cloned().unwrap_or_else(|| "release".into()),
        Err(_) => "release".into(),
    }
}

async fn current_event() -> Option<Value> {
    let resp = net::http().get(format!("{PARANOIA_API}/v1/event")).timeout(Duration::from_secs(3)).send().await.ok()?;
    let body: Value = resp.error_for_status().ok()?.json().await.ok()?;
    let mut event = body["event"].as_object()?.clone();
    let version = event.get("version").and_then(Value::as_str).unwrap_or("").to_string();
    let v: String = url::form_urlencoded::byte_serialize(version.as_bytes()).collect();
    event.insert("mrpackUrl".into(), json!(format!("{PARANOIA_API}/event/pack.mrpack?v={v}")));
    if event.get("banner").is_some_and(|b| b.as_str().is_some_and(|s| !s.is_empty())) {
        event.insert("bannerUrl".into(), json!(format!("{PARANOIA_API}/event/banner?v={v}")));
    }
    Some(Value::Object(event))
}

pub async fn remote_config() -> Value {
    let mut config: Map<String, Value> = serde_json::from_str(STABLE_CONFIG).expect("stable-config.json invalide");
    let (supported, snapshot) = match versions().await {
        Ok(v) => (json!(v.releases), v.snapshot.clone()),
        Err(e) => {
            eprintln!("[catalog] liste des versions Mojang indisponible: {e}");
            match disk_cache() {
                Some((r, s)) => (json!(r), s),
                None => (config["supportedMinecraftVersions"].clone(), None),
            }
        }
    };
    let mut client_mod_versions = paranoia_mod::minecraft_versions().await;
    for e in entries().iter().filter(|e| e.get("clientMod").is_some()) {
        if let Some(mc) = e["minecraftVersion"].as_str() {
            if !client_mod_versions.iter().any(|v| v == mc) {
                client_mod_versions.push(mc.into());
            }
        }
    }
    config.insert("supportedMinecraftVersions".into(), supported);
    config.insert("clientModVersions".into(), json!(client_mod_versions));
    if let Some(s) = snapshot {
        config.insert("latestSnapshot".into(), json!(s));
    }
    if let Some(event) = current_event().await {
        config.insert("event".into(), event);
    }
    Value::Object(config)
}

/// Jar `paranoia-client-*+<mc>.jar` déjà présent dans `runtime/` : le lancement le reprend tel quel (empreinte calculée ici).
fn local_client_mod(mc: &str) -> Option<Value> {
    let dir = paths::data_dir().join("runtime");
    let suffix = format!("+{mc}.jar");
    let name = std::fs::read_dir(&dir).ok()?.flatten().map(|e| e.file_name().to_string_lossy().to_string()).find(|n| {
        let l = n.to_lowercase();
        l.starts_with("paranoia-client") && l.ends_with(".jar") && !l.ends_with("-sources.jar") && n.ends_with(&suffix)
    })?;
    let data = std::fs::read(dir.join(&name)).ok()?;
    use sha2::Digest;
    Some(json!({ "fileName": name, "downloadUrl": "", "sha256": hex::encode(sha2::Sha256::digest(&data)), "size": data.len() }))
}

pub fn manifest(mc: &str, profile_type: &str, graphics: &str) -> Value {
    let matched = entries()
        .iter()
        .find(|e| e["minecraftVersion"] == mc && e["profileTypeId"] == profile_type && e["graphicsModeId"] == graphics);
    let client_mod = matched
        .and_then(|e| e.get("clientMod"))
        .or_else(|| entries().iter().find(|e| e["minecraftVersion"] == mc && e.get("clientMod").is_some()).and_then(|e| e.get("clientMod")))
        .cloned()
        .or_else(|| local_client_mod(mc));
    let mut m = json!({
        "id": uuid::Uuid::new_v4().to_string(),
        "minecraftVersion": mc,
        "profileTypeId": profile_type,
        "graphicsModeId": graphics,
        "artifacts": matched.map(|e| e["artifacts"].clone()).unwrap_or(json!([])),
        "generatedAt": now_iso(),
    });
    if let Some(e) = matched {
        for key in ["fabricLoaderVersion", "requiredJavaMajor"] {
            if let Some(v) = e.get(key).filter(|v| !v.is_null()) {
                m[key] = v.clone();
            }
        }
    }
    if let Some(cm) = client_mod {
        m["clientMod"] = cm;
    }
    m
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_catalog_parses_and_matches() {
        assert!(!entries().is_empty());
        let e = &entries()[0];
        let m = manifest(e["minecraftVersion"].as_str().unwrap(), e["profileTypeId"].as_str().unwrap(), e["graphicsModeId"].as_str().unwrap());
        assert!(m["artifacts"].is_array());
        assert_eq!(m["requiredJavaMajor"], e["requiredJavaMajor"]);
        let unknown = manifest("0.0", "x", "y");
        assert_eq!(unknown["artifacts"], json!([]));
        assert!(unknown.get("requiredJavaMajor").is_none());
    }
}
