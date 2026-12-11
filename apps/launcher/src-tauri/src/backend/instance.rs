//! Dossier d'une instance : arborescence, copie, et installation en tâche de fond
//! de Fabric API et des mods d'optimisation après création ou changement de version.

use super::mods::{self, ContentType};
use super::profiles::Profile;
use super::{paths, ApiError};
use std::collections::BTreeSet;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

const SUBFOLDERS: [&str; 6] = ["mods", "resourcepacks", "shaderpacks", "config", "saves", "screenshots"];

pub fn ensure_layout(profile_id: &str) -> Result<PathBuf, ApiError> {
    let dir = paths::instance_dir(profile_id)?;
    for sub in SUBFOLDERS {
        fs::create_dir_all(dir.join(sub)).map_err(|e| ApiError::internal(format!("création de {}: {e}", dir.display())))?;
    }
    Ok(dir)
}

pub fn copy_dir(from: &Path, to: &Path) -> io::Result<()> {
    copy_tree(from, to, true)
}

/// Copie récursive ; sans `overwrite`, les fichiers déjà présents dans `to` sont gardés.
pub fn copy_tree(from: &Path, to: &Path, overwrite: bool) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_tree(&entry.path(), &target, overwrite)?;
        } else if overwrite || !target.exists() {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

pub fn prepare(profile: &Profile) -> Result<(), ApiError> {
    prepare_with(profile, true, true)
}

pub fn prepare_with(profile: &Profile, fabric_api: bool, performance_mods: bool) -> Result<(), ApiError> {
    let dir = ensure_layout(&profile.id)?;
    let (id, mc) = (profile.id.clone(), profile.minecraft_version.clone());
    tauri::async_runtime::spawn(async move {
        if fabric_api {
            match ensure_fabric_api(&dir, &mc).await {
                Ok(true) => eprintln!("[profils] Fabric API prêt pour {id}"),
                Ok(false) => eprintln!("[profils] pas de Fabric API pour Minecraft {mc}"),
                Err(e) => eprintln!("[profils] Fabric API non installé pour {id}: {}", e.message()),
            }
        }
        if performance_mods {
            ensure_performance_mods(&id, &dir, &mc).await;
        }
    });
    Ok(())
}

fn is_fabric_api(name: &str) -> bool {
    let n = name.to_lowercase();
    n.starts_with("fabric-api-") && n.ends_with(".jar")
}

/// Pose la dernière Fabric API de la version et retire les autres : après un changement de version, l'ancienne ne convient plus.
async fn ensure_fabric_api(game_dir: &Path, mc: &str) -> Result<bool, ApiError> {
    let mods_dir = game_dir.join("mods");
    let installed = || fs::read_dir(&mods_dir).ok().into_iter().flatten().flatten().any(|e| is_fabric_api(&e.file_name().to_string_lossy()));
    let versions = match mods::list_project_versions("fabric-api", Some(mc), Some("fabric")).await {
        Ok(v) => v,
        Err(_) if installed() => return Ok(true),
        Err(e) => return Err(e),
    };
    let Some(latest) = versions.into_iter().next() else { return Ok(installed()) };
    let keep = match mods::download_version_to(&mods_dir, &latest).await {
        Ok(name) => name,
        Err(_) if installed() => return Ok(true),
        Err(e) => return Err(e),
    };
    for entry in fs::read_dir(&mods_dir).into_iter().flatten().flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if name != keep && is_fabric_api(&name) {
            let _ = fs::remove_file(entry.path());
        }
    }
    Ok(true)
}

struct PerfMod {
    project: &'static str,
    label: &'static str,
    prefixes: &'static [&'static str],
}

const PERFORMANCE_MODS: [PerfMod; 5] = [
    PerfMod { project: "sodium", label: "Sodium", prefixes: &["sodium-", "sodium_"] },
    PerfMod { project: "lithium", label: "Lithium", prefixes: &["lithium-", "lithium_"] },
    PerfMod {
        project: "ferrite-core",
        label: "FerriteCore",
        prefixes: &["ferritecore-", "ferritecore_", "ferrite-core-", "ferrite-core_", "ferrite_core-", "ferrite_core_"],
    },
    PerfMod { project: "modernfix", label: "ModernFix", prefixes: &["modernfix-", "modernfix_"] },
    PerfMod { project: "immediatelyfast", label: "ImmediatelyFast", prefixes: &["immediatelyfast-", "immediatelyfast_"] },
];

const MARKER: &str = ".paranoia-performance-mods.json";

/// Un mod déjà posé une fois n'est jamais réinstallé : le joueur peut l'avoir retiré exprès.
async fn ensure_performance_mods(profile_id: &str, game_dir: &Path, mc: &str) {
    let marker = game_dir.join(MARKER);
    let mut done: BTreeSet<String> = super::store::read::<serde_json::Value>(&marker)
        .and_then(|v| serde_json::from_value(v["installed"].clone()).ok())
        .unwrap_or_default();
    let present: Vec<String> = fs::read_dir(game_dir.join("mods"))
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.file_name().to_string_lossy().to_lowercase())
        .filter(|n| n.ends_with(".jar"))
        .collect();
    let mut changed = false;
    for m in &PERFORMANCE_MODS {
        if done.contains(m.project) {
            continue;
        }
        if present.iter().any(|n| m.prefixes.iter().any(|p| n.starts_with(p))) {
            done.insert(m.project.into());
            changed = true;
            continue;
        }
        let latest = match mods::list_project_versions(m.project, Some(mc), Some("fabric")).await {
            Ok(v) => v.into_iter().next(),
            Err(e) => {
                eprintln!("[perf] {} non installé: {}", m.label, e.message());
                continue;
            }
        };
        let Some(latest) = latest else {
            eprintln!("[perf] {} n'a pas encore de version pour Minecraft {mc}", m.label);
            continue;
        };
        let req = mods::InstallRequest {
            profile_id: profile_id.into(),
            project_id: m.project.into(),
            version_id: latest.version_id,
            game_version: Some(mc.into()),
            loader: Some("fabric".into()),
            project_type: ContentType::Mod,
        };
        match mods::install(req).await {
            Ok(_) => {
                done.insert(m.project.into());
                changed = true;
            }
            Err(e) => eprintln!("[perf] {} non installé: {}", m.label, e.message()),
        }
    }
    if changed {
        let _ = super::store::write(&marker, &serde_json::json!({ "installed": done }));
    }
}
