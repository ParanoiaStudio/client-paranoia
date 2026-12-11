//! ParanoiaMod : jar publié par version de Minecraft (serveur Cloudflare), copie locale dans `runtime/`,
//! modules de l'instance (`config/aurora*.json`) et préréglages de modules.

use super::{now_iso, paths, store, ApiError};
use crate::launch::net;
use serde_json::{json, Map, Value};
use sha2::Digest;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const API: &str = "https://paranoia-nametags.paranoiaclient-fr.workers.dev";
const LEGACY_MINECRAFT: &str = "1.21.11";
const TTL: Duration = Duration::from_secs(300);

#[derive(Clone)]
struct UpdateManifest {
    version: String,
    sha256: String,
    size: u64,
}

enum Lookup {
    Found(Option<UpdateManifest>),
    Offline,
}

static MANIFESTS: Mutex<Option<HashMap<String, (Instant, Option<UpdateManifest>)>>> = Mutex::new(None);
static VERSIONS: Mutex<Option<(Instant, Vec<String>)>> = Mutex::new(None);

async fn get_json(url: &str) -> Result<Option<Value>, String> {
    let resp = net::http().get(url).timeout(Duration::from_secs(8)).send().await.map_err(|e| e.to_string())?;
    if resp.status().as_u16() == 404 {
        return Ok(None);
    }
    let resp = resp.error_for_status().map_err(|e| e.to_string())?;
    resp.json().await.map(Some).map_err(|e| e.to_string())
}

fn mc_param(mc: &str) -> String {
    url::form_urlencoded::byte_serialize(mc.as_bytes()).collect()
}

async fn manifest(mc: &str, fresh: bool) -> Lookup {
    let hit = MANIFESTS.lock().unwrap().get_or_insert_with(HashMap::new).get(mc).cloned();
    if let (false, Some((at, m))) = (fresh, &hit) {
        if at.elapsed() < TTL {
            return Lookup::Found(m.clone());
        }
    }
    let raw = match get_json(&format!("{API}/v1/update?mc={}", mc_param(mc))).await {
        Ok(raw) => raw,
        Err(_) => return hit.map_or(Lookup::Offline, |(_, m)| Lookup::Found(m)),
    };
    let found = raw.and_then(|r| {
        let v = r["version"].as_str()?;
        let for_mc = v.ends_with(&format!("+{mc}")) || (!v.contains('+') && mc == LEGACY_MINECRAFT);
        let sha = r["sha256"].as_str().filter(|s| s.len() == 64 && s.chars().all(|c| c.is_ascii_hexdigit()))?;
        let size = r["size"].as_u64()?;
        for_mc.then(|| UpdateManifest { version: v.into(), sha256: sha.to_lowercase(), size })
    });
    MANIFESTS.lock().unwrap().get_or_insert_with(HashMap::new).insert(mc.into(), (Instant::now(), found.clone()));
    Lookup::Found(found)
}

fn version_numbers(name: &str) -> Vec<u64> {
    name.split(|c: char| !c.is_ascii_digit()).filter(|s| !s.is_empty()).map(|s| s.parse().unwrap_or(0)).collect()
}

fn newer(a: &str, b: &str) -> std::cmp::Ordering {
    let (x, y) = (version_numbers(a), version_numbers(b));
    (0..x.len().max(y.len()))
        .map(|i| x.get(i).unwrap_or(&0).cmp(y.get(i).unwrap_or(&0)))
        .find(|o| o.is_ne())
        .unwrap_or(std::cmp::Ordering::Equal)
}

fn runtime_dir() -> PathBuf {
    paths::data_dir().join("runtime")
}

fn is_paranoia_mod(name: &str) -> bool {
    let n = name.to_lowercase();
    n.starts_with("paranoiamod-") && n.ends_with(".jar")
}

fn jar_url(mc: &str) -> String {
    format!("{API}/v1/update/jar?mc={}", mc_param(mc))
}

fn local(mc: &str) -> Option<Value> {
    let suffix = format!("+{mc}.jar").to_lowercase();
    let best = fs::read_dir(runtime_dir())
        .ok()?
        .flatten()
        .map(|e| e.file_name().to_string_lossy().to_string())
        .filter(|n| is_paranoia_mod(n) && n.to_lowercase().ends_with(&suffix))
        .max_by(|a, b| newer(a, b))?;
    let data = fs::read(runtime_dir().join(&best)).ok()?;
    Some(json!({ "fileName": best, "downloadUrl": jar_url(mc), "sha256": hex::encode(sha2::Sha256::digest(&data)), "size": data.len() }))
}

/// Jar à utiliser pour `mc` : le publié, sauf si un jar local plus récent est déjà dans `runtime/` ; hors ligne, le local.
pub async fn artifact(mc: &str, fresh: bool) -> Option<Value> {
    let m = match manifest(mc, fresh).await {
        Lookup::Offline => return local(mc),
        Lookup::Found(m) => m?,
    };
    let version = if m.version.contains('+') { m.version.clone() } else { format!("{}+{mc}", m.version) };
    let clean: String = version.chars().filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '+' | '-')).collect();
    let file_name = format!("ParanoiaMod-{clean}.jar");
    if let Some(l) = local(mc) {
        if newer(l["fileName"].as_str().unwrap_or(""), &file_name).is_gt() {
            return Some(l);
        }
    }
    Some(json!({ "fileName": file_name, "downloadUrl": jar_url(mc), "sha256": m.sha256, "size": m.size }))
}

pub async fn minecraft_versions() -> Vec<String> {
    if let Some((at, list)) = VERSIONS.lock().unwrap().as_ref() {
        if at.elapsed() < TTL {
            return list.clone();
        }
    }
    let list = match get_json(&format!("{API}/v1/update/versions")).await {
        Ok(raw) => raw
            .and_then(|r| r["minecraft"].as_array().cloned())
            .unwrap_or_default()
            .into_iter()
            .filter_map(|v| v.as_str().map(String::from))
            .collect::<Vec<_>>(),
        Err(_) => return VERSIONS.lock().unwrap().as_ref().map(|(_, l)| l.clone()).unwrap_or_default(),
    };
    let list = if list.is_empty() && Box::pin(artifact(LEGACY_MINECRAFT, false)).await.is_some() { vec![LEGACY_MINECRAFT.into()] } else { list };
    *VERSIONS.lock().unwrap() = Some((Instant::now(), list.clone()));
    list
}

/// Retire de `runtime/` les autres ParanoiaMod de cette version et ceux sans version de Minecraft dans leur nom.
pub fn prune_old_jars(keep: &str, mc: &str) {
    let suffix = format!("+{mc}.jar").to_lowercase();
    for e in fs::read_dir(runtime_dir()).into_iter().flatten().flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        let n = name.to_lowercase();
        if name != keep && is_paranoia_mod(&n) && (n.ends_with(&suffix) || !n.contains('+')) {
            let _ = fs::remove_file(e.path());
        }
    }
}

/// Désactive dans l'instance les copies manuelles de ParanoiaMod (fourni par le launcher) et Krypton (incompatible avec e4mc).
pub fn disable_instance_copies(game_dir: &Path, log: &dyn Fn(String)) {
    for e in fs::read_dir(game_dir.join("mods")).into_iter().flatten().flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        let n = name.to_lowercase();
        let reason = if is_paranoia_mod(&n) {
            "ParanoiaMod est fourni par le launcher"
        } else if (n.starts_with("krypton-") || n.starts_with("krypton_")) && n.ends_with(".jar") {
            "incompatible avec e4mc, embarque dans ParanoiaMod"
        } else {
            continue;
        };
        if fs::rename(e.path(), e.path().with_file_name(format!("{name}.disabled"))).is_ok() {
            log(format!("[Launcher] {name} desactive dans l'instance : {reason}"));
        }
    }
}

fn config_paths(profile_id: &str) -> Result<(PathBuf, PathBuf), ApiError> {
    let dir = paths::instance_dir(profile_id)?.join("config");
    Ok((dir.join("aurora-modules.json"), dir.join("aurora.json")))
}

fn read_object(path: &Path) -> Option<Map<String, Value>> {
    store::read::<Value>(path)?.as_object().cloned()
}

const NEVER_LAUNCHED: &str = "Lance l'instance une fois pour que ParanoiaMod publie la liste de ses modules.";

pub fn instance_modules(profile_id: &str) -> Result<Value, ApiError> {
    let (catalog, state) = config_paths(profile_id)?;
    let cat = read_object(&catalog).unwrap_or_default();
    let modules = cat.get("modules").and_then(Value::as_array).filter(|m| !m.is_empty());
    let (Some(modules), Some(categories)) = (modules, cat.get("categories")) else {
        return Ok(json!({ "available": false, "reason": "never_launched" }));
    };
    let st = read_object(&state).unwrap_or_default();
    let modules: Vec<Value> = modules
        .iter()
        .map(|m| {
            let mut m = m.clone();
            let saved = m["id"].as_str().and_then(|id| st.get(id)).and_then(|s| s["enabled"].as_bool());
            m["enabled"] = json!(saved.unwrap_or(m["enabledByDefault"].as_bool().unwrap_or(false)));
            m
        })
        .collect();
    Ok(json!({ "available": true, "modVersion": cat.get("modVersion").cloned().unwrap_or(json!("?")), "categories": categories, "modules": modules }))
}

fn conflict(msg: &str) -> ApiError {
    ApiError::new(409, msg)
}

pub fn set_modules(profile_id: &str, changes: &Map<String, Value>) -> Result<Value, ApiError> {
    let current = instance_modules(profile_id)?;
    if current["available"] != true {
        return Err(conflict(NEVER_LAUNCHED));
    }
    let known: HashSet<&str> = current["modules"].as_array().into_iter().flatten().filter_map(|m| m["id"].as_str()).collect();
    let (_, state) = config_paths(profile_id)?;
    let mut st = read_object(&state).unwrap_or_default();
    for (id, enabled) in changes {
        let (Some(enabled), true) = (enabled.as_bool(), known.contains(id.as_str())) else { continue };
        let mut entry = st.get(id).and_then(Value::as_object).cloned().unwrap_or_default();
        entry.insert("enabled".into(), json!(enabled));
        st.insert(id.clone(), Value::Object(entry));
    }
    store::write(&state, &st).map_err(|e| ApiError::internal(e.to_string()))?;
    instance_modules(profile_id)
}

fn presets_file() -> PathBuf {
    paths::data_dir().join("module-presets.json")
}

pub fn presets() -> Vec<Value> {
    store::read(&presets_file()).unwrap_or_default()
}

fn save_presets(list: &[Value]) -> Result<(), ApiError> {
    store::write(&presets_file(), &list).map_err(|e| ApiError::internal(e.to_string()))
}

pub fn save_preset(profile_id: &str, name: &str) -> Result<Value, ApiError> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 40 {
        return Err(ApiError::bad_request("le nom doit faire entre 1 et 40 caractères"));
    }
    let current = instance_modules(profile_id)?;
    if current["available"] != true {
        return Err(conflict("Aucun module à enregistrer pour cette instance."));
    }
    let enabled: Vec<&Value> = current["modules"].as_array().into_iter().flatten().filter(|m| m["enabled"] == true).map(|m| &m["id"]).collect();
    let preset = json!({ "id": uuid::Uuid::new_v4().to_string(), "name": name, "enabled": enabled, "createdAt": now_iso() });
    let mut list = presets();
    list.push(preset.clone());
    save_presets(&list)?;
    Ok(preset)
}

pub fn delete_preset(id: &str) -> Result<Value, ApiError> {
    let mut list = presets();
    list.retain(|p| p["id"] != id);
    save_presets(&list)?;
    Ok(json!({ "status": "deleted" }))
}

pub fn apply_preset(profile_id: &str, preset_id: &str) -> Result<Value, ApiError> {
    let current = instance_modules(profile_id)?;
    if current["available"] != true {
        return Err(conflict(NEVER_LAUNCHED));
    }
    let chosen: Option<HashSet<String>> = if preset_id == "default" {
        None
    } else {
        let preset = presets().into_iter().find(|p| p["id"] == preset_id).ok_or_else(|| conflict("Préréglage introuvable."))?;
        Some(serde_json::from_value(preset["enabled"].clone()).unwrap_or_default())
    };
    let changes: Map<String, Value> = current["modules"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|m| {
            let id = m["id"].as_str()?;
            let on = chosen.as_ref().map_or(m["enabledByDefault"] == true, |set| set.contains(id));
            Some((id.to_string(), json!(on)))
        })
        .collect();
    set_modules(profile_id, &changes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_order_is_numeric() {
        assert!(newer("ParanoiaMod-1.9.33+1.21.11.jar", "ParanoiaMod-1.9.4+1.21.11.jar").is_gt());
        assert!(newer("a-1.2", "a-1.2.0").is_eq());
        let best = ["ParanoiaMod-1.9.9+26.3.jar", "ParanoiaMod-1.9.33+26.3.jar"].into_iter().max_by(|a, b| newer(a, b));
        assert_eq!(best, Some("ParanoiaMod-1.9.33+26.3.jar"));
    }
}
