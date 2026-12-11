//! Plan de lancement construit côté Rust (remplace `POST /v1/launcher/plan`) : session du compte,
//! profil, manifeste, ParanoiaMod, réglages et `options.txt`. Le jeton Minecraft ne passe plus par l'interface.

use super::auth::{self, accounts};
use super::{catalog, logs, paranoia_mod, paths, profiles, settings, ApiError};
use crate::launch::{self, LaunchState, Plan};
use serde_json::{json, Value};
use std::fs;
use std::path::Path;
use std::sync::Arc;

const TUNING_FLAGS: [&str; 10] = [
    "-XX:+UseG1GC",
    "-XX:+ParallelRefProcEnabled",
    "-XX:+DisableExplicitGC",
    "-XX:+PerfDisableSharedMem",
    "-XX:MaxGCPauseMillis=50",
    "-XX:G1HeapRegionSize=8M",
    "-XX:G1ReservePercent=20",
    "-XX:G1RSetUpdatingPauseTimePercent=5",
    "-XX:InitiatingHeapOccupancyPercent=15",
    "-XX:+AlwaysPreTouch",
];

fn vanilla_minecraft_dir() -> std::path::PathBuf {
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(std::path::PathBuf::from).unwrap_or_default();
    if cfg!(target_os = "windows") {
        std::env::var_os("APPDATA").map(std::path::PathBuf::from).unwrap_or_else(|| home.join("AppData").join("Roaming")).join(".minecraft")
    } else if cfg!(target_os = "macos") {
        home.join("Library").join("Application Support").join("minecraft")
    } else {
        home.join(".minecraft")
    }
}

/// Remplace la ligne `key:` d'un options.txt, ou l'ajoute à la fin.
pub(super) fn set_option(content: &str, key: &str, value: &str) -> String {
    let prefix = format!("{key}:");
    let line = format!("{key}:{value}");
    let mut replaced = false;
    let mut out: Vec<String> = content
        .split('\n')
        .map(|l| {
            if !replaced && l.starts_with(&prefix) {
                replaced = true;
                // garde la fin de ligne Windows du fichier d'origine
                if l.ends_with('\r') { format!("{line}\r") } else { line.clone() }
            } else {
                l.to_string()
            }
        })
        .collect();
    if replaced {
        return out.join("\n");
    }
    if out.last().is_some_and(|l| l.is_empty()) {
        out.pop();
    }
    out.push(line);
    let joined = out.join("\n");
    format!("{}\n", joined.trim_start_matches('\n'))
}

fn option_value<'a>(content: &'a str, key: &str) -> Option<&'a str> {
    content.lines().find_map(|l| l.strip_prefix(key)?.strip_prefix(':')).map(str::trim)
}

/// Préréglage graphique appliqué une seule fois par instance (marqueur `.paranoia-graphics.json`).
fn apply_graphics_preset(game_dir: &Path, graphics: &str) {
    let marker = game_dir.join(".paranoia-graphics.json");
    if marker.exists() {
        return;
    }
    let mut preset: Vec<(&str, &str)> = vec![("rawMouseInput", "true"), ("maxFps", "240")];
    match graphics {
        "performance" => preset.extend([
            ("enableVsync", "false"),
            ("graphicsMode", "@fast"),
            ("biomeBlendRadius", "0"),
            ("entityShadows", "false"),
            ("renderClouds", "\"false\""),
        ]),
        "balanced" => preset.extend([("enableVsync", "false"), ("biomeBlendRadius", "1")]),
        _ => {}
    }
    let path = game_dir.join("options.txt");
    let mut content = fs::read_to_string(&path).unwrap_or_default();
    for (key, value) in preset {
        // graphicsMode est une chaîne avant 1.21.2 et un nombre depuis : on garde la forme déjà présente.
        let value = if value == "@fast" {
            if option_value(&content, key).is_some_and(|v| v.starts_with('"')) { "\"fast\"" } else { "0" }
        } else {
            value
        };
        content = set_option(&content, key, value);
    }
    if fs::create_dir_all(game_dir).and_then(|_| fs::write(&path, content)).is_ok() {
        let _ = fs::write(marker, serde_json::to_string_pretty(&json!({ "graphicsModeId": graphics, "appliedAt": super::now_iso() })).unwrap());
    }
}

/// Réglages Sodium (latence, vignette), une fois que Sodium a écrit son fichier ; marqueur `.paranoia-sodium.json`.
fn apply_sodium_preset(game_dir: &Path) {
    let marker = game_dir.join(".paranoia-sodium.json");
    if marker.exists() {
        return;
    }
    let Some(file) = [game_dir.join("config").join("sodium-options.json"), game_dir.join("sodium-options.json")].into_iter().find(|p| p.exists())
    else {
        return;
    };
    let Some(mut options) = fs::read(&file).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()) else { return };
    let mut changed = Vec::new();
    for (section, key, value) in [("advanced", "cpuRenderAheadLimit", json!(1)), ("quality", "enableVignette", json!(false))] {
        let Some(current) = options.get_mut(section).and_then(Value::as_object_mut).and_then(|s| s.get_mut(key)) else { continue };
        let same_type = (current.is_number() && value.is_number()) || (current.is_boolean() && value.is_boolean());
        if same_type && *current != value {
            changed.push(format!("{key}: {current} -> {value}"));
            *current = value;
        }
    }
    if !changed.is_empty() {
        let mut pretty = Vec::new();
        let mut ser = serde_json::Serializer::with_formatter(&mut pretty, serde_json::ser::PrettyFormatter::with_indent(b"    "));
        if serde::Serialize::serialize(&options, &mut ser).is_err() || fs::write(&file, [pretty, b"\n".to_vec()].concat()).is_err() {
            return;
        }
    }
    let _ = fs::write(marker, serde_json::to_string_pretty(&json!({ "appliedAt": super::now_iso(), "changed": changed })).unwrap());
}

fn prepare_options(game_dir: &Path, profile: &profiles::Profile, fullscreen: bool) {
    let target = game_dir.join("options.txt");
    if !target.exists() {
        let custom = profile.options_txt_path.as_deref().map(Path::new).filter(|p| p.exists());
        let source = custom.map(Path::to_path_buf).unwrap_or_else(|| vanilla_minecraft_dir().join("options.txt"));
        if source.exists() {
            let _ = fs::create_dir_all(game_dir);
            match fs::copy(&source, &target) {
                Ok(_) => logs::push(&format!("[Launcher] Copie de options.txt depuis : {}", source.display())),
                Err(e) => logs::push(&format!("[Launcher] Impossible de copier options.txt : {e}")),
            }
        }
    }
    apply_graphics_preset(game_dir, &profile.graphics_mode_id);
    apply_sodium_preset(game_dir);
    let content = fs::read_to_string(&target).unwrap_or_default();
    let _ = fs::write(&target, set_option(&content, "fullscreen", &fullscreen.to_string()));
}

/// Compte à utiliser : renouvelé s'il expire. Microsoft injoignable : on lance quand même avec le jeton enregistré.
async fn launch_account(account_id: &str) -> Result<accounts::Account, ApiError> {
    let stored = accounts::get(account_id).ok_or_else(|| ApiError::new(404, "Compte introuvable: reconnecte-toi."))?;
    if !stored.is_expired() {
        return Ok(stored);
    }
    match auth::usable_session(account_id).await {
        Ok(Some(a)) => Ok(a),
        Ok(None) => Err(ApiError::new(401, "Session Microsoft expiree: reconnecte-toi pour jouer.")),
        Err(e) if e.definitive => Err(ApiError::new(401, "Session Microsoft expiree: reconnecte-toi pour jouer.")),
        Err(e) => {
            eprintln!("[auth] Microsoft injoignable ({}), lancement avec le jeton enregistré de {}", e.message, stored.minecraft_username);
            Ok(stored)
        }
    }
}

fn valid_version(v: &str) -> bool {
    (1..=64).contains(&v.len()) && v.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

async fn build(profile_id: &str, minecraft_version: &str, ram_mb: u32, account_id: &str) -> Result<Plan, ApiError> {
    if !paths::valid_id(profile_id) || !valid_version(minecraft_version) || !(512..=131072).contains(&ram_mb) {
        return Err(ApiError::bad_request("paramètres de lancement invalides"));
    }
    let account = launch_account(account_id).await?;
    let profile = profiles::get(profile_id).ok_or_else(|| ApiError::new(404, format!("Profile {profile_id} not found")))?;
    profiles::mark_played(profile_id)?;
    let mc = &profile.minecraft_version;
    let manifest = catalog::manifest(mc, &profile.profile_type_id, &profile.graphics_mode_id);
    // toujours redemandé : une version publiée il y a une minute doit être prise
    let paranoia = paranoia_mod::artifact(mc, true).await;
    if let Some(p) = &paranoia {
        paranoia_mod::prune_old_jars(p["fileName"].as_str().unwrap_or(""), mc);
    }
    let client_mod = paranoia.clone().or_else(|| manifest.get("clientMod").cloned());
    let settings = settings::read();
    let game_dir = paths::instance_dir(profile_id)?;
    if paranoia.is_some() {
        paranoia_mod::disable_instance_copies(&game_dir, &|l| logs::push(&l));
    }
    prepare_options(&game_dir, &profile, settings.fullscreen);

    let mut tuning: Vec<String> = TUNING_FLAGS.iter().map(|s| s.to_string()).collect();
    if paranoia.is_some() {
        // le launcher installe et met à jour ParanoiaMod : son auto-update reste coupé
        tuning.push("-Daurora.managed=true".into());
    }
    let plan = json!({
        "profileId": profile_id,
        "minecraftVersion": minecraft_version,
        "versionType": catalog::version_type(minecraft_version).await,
        "account": {
            "minecraftUuid": account.minecraft_uuid,
            "minecraftUsername": account.minecraft_username,
            "accessToken": account.access_token,
        },
        "rootPath": paths::data_dir(),
        "gameDir": game_dir,
        "javaPath": settings.java_path.trim(),
        "javaMajorHint": manifest.get("requiredJavaMajor").and_then(Value::as_u64).unwrap_or(0),
        "fabricLoaderVersion": manifest.get("fabricLoaderVersion").cloned().unwrap_or(Value::Null),
        "artifacts": manifest["artifacts"],
        "clientMod": client_mod,
        "ramMaxMb": ram_mb,
        "ramMinMb": settings.ram_min_mb.min(ram_mb),
        "width": settings.width,
        "height": settings.height,
        "fullscreen": settings.fullscreen,
        "tuningFlags": tuning,
        "userJvmArgs": settings.jvm_args.split_whitespace().collect::<Vec<_>>(),
        "banCheck": true,
    });
    serde_json::from_value(plan).map_err(|e| ApiError::internal(format!("plan de lancement invalide: {e}")))
}

#[tauri::command]
pub async fn launch_profile(
    state: tauri::State<'_, Arc<LaunchState>>,
    profile_id: String,
    minecraft_version: String,
    ram_mb: u32,
    account_id: String,
) -> Result<(), ApiError> {
    let plan = build(&profile_id, &minecraft_version, ram_mb, &account_id).await?;
    launch::start(state.inner().clone(), plan).map_err(|e| ApiError::new(409, e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn options_lines_are_replaced_or_appended() {
        assert_eq!(set_option("a:1\nb:2\n", "b", "3"), "a:1\nb:3\n");
        assert_eq!(set_option("a:1", "c", "x"), "a:1\nc:x\n");
        assert_eq!(set_option("", "c", "x"), "c:x\n");
        assert_eq!(set_option("ab:1\n", "a", "2"), "ab:1\na:2\n");
        assert_eq!(option_value("graphicsMode:\"fancy\"\n", "graphicsMode"), Some("\"fancy\""));
    }

    #[test]
    fn graphics_preset_keeps_value_type_and_runs_once() {
        let dir = std::env::temp_dir().join(format!("paranoia-gfx-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("options.txt"), "graphicsMode:\"fancy\"\nmaxFps:60\n").unwrap();
        apply_graphics_preset(&dir, "performance");
        let out = fs::read_to_string(dir.join("options.txt")).unwrap();
        assert!(out.contains("graphicsMode:\"fast\"") && out.contains("maxFps:240") && out.contains("renderClouds:\"false\""));
        fs::write(dir.join("options.txt"), "maxFps:60\n").unwrap();
        apply_graphics_preset(&dir, "performance");
        assert_eq!(fs::read_to_string(dir.join("options.txt")).unwrap(), "maxFps:60\n");
    }
}
