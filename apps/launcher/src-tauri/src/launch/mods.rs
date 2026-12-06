//! Mods injectés au lancement : Fabric, Fabric API et mod client Paranoia,
//! téléchargés et vérifiés dans l'instance.

use super::net::{download, file_ok, get_json, safe_join, Algo};
use serde::Deserialize;
use std::path::{Path, PathBuf};

const FABRIC_META: &str = "https://meta.fabricmc.net/v2";

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Artifact {
    file_name: String,
    download_url: String,
    sha256: String,
    target_path: String,
    optional: Option<bool>,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ClientMod {
    file_name: String,
    download_url: String,
    sha256: String,
}

fn json_exists(root: &Path, name: &str) -> bool {
    root.join("versions").join(name).join(format!("{name}.json")).exists()
}

/// Nom du profil Fabric à lancer. Un loader déjà installé est réutilisé sans réseau ;
/// sinon le profil JSON est récupéré chez Fabric (plus d'installateur Java).
pub async fn prepare_fabric(root: &Path, mc: &str, wanted: Option<&str>, progress: &(dyn Fn(String) + Send + Sync)) -> Option<String> {
    let suffix = format!("-{mc}");
    let local = || -> Option<String> {
        std::fs::read_dir(root.join("versions")).ok()?.flatten().find_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            (name.starts_with("fabric-loader-") && name.ends_with(&suffix) && json_exists(root, &name)).then_some(name)
        })
    };
    let loader = match wanted {
        Some(l) => l.to_string(),
        None => {
            if let Some(name) = local() {
                return Some(name);
            }
            progress("Recherche du loader Fabric...".into());
            let list = get_json(&format!("{FABRIC_META}/versions/loader/{mc}")).await.ok()?;
            let list = list.as_array()?;
            let pick = list.iter().find(|e| e["loader"]["stable"] == true).or(list.first())?;
            pick["loader"]["version"].as_str()?.to_string()
        }
    };
    let name = format!("fabric-loader-{loader}-{mc}");
    if json_exists(root, &name) {
        return Some(name);
    }
    progress(format!("Installation de Fabric {loader}..."));
    let profile = get_json(&format!("{FABRIC_META}/versions/loader/{mc}/{loader}/profile/json")).await.ok()?;
    let dir = root.join("versions").join(&name);
    std::fs::create_dir_all(&dir).ok()?;
    std::fs::write(dir.join(format!("{name}.json")), serde_json::to_vec(&profile).ok()?).ok()?;
    Some(name)
}

/// Un artefact en échec n'empêche pas de jouer (mode hors-ligne), sauf s'il est absent : il est signalé.
pub async fn download_artifacts(game_dir: &Path, artifacts: &[Artifact], progress: &(dyn Fn(String, u32) + Send + Sync)) {
    for (i, a) in artifacts.iter().enumerate() {
        let result = async {
            let dest = safe_join(game_dir, &a.target_path)?;
            if file_ok(&dest, 0, Some((Algo::Sha256, &a.sha256))).await {
                return Ok(());
            }
            let _ = tokio::fs::remove_file(&dest).await;
            progress(format!("Telechargement de {} ({}/{})...", a.file_name, i + 1, artifacts.len()), 0);
            download(&a.download_url, &dest, Some((Algo::Sha256, &a.sha256))).await
        }
        .await;
        if let Err(err) = result {
            if a.optional != Some(true) {
                super::log(format!("[Launcher] Artefact ignore ({}): {err}", a.file_name));
            }
        }
    }
}

fn installed_fabric_api(game_dir: &Path) -> Option<PathBuf> {
    std::fs::read_dir(game_dir.join("mods")).ok()?.flatten().map(|e| e.path()).find(|p| {
        let n = p.file_name().unwrap().to_string_lossy().to_lowercase();
        n.starts_with("fabric-api-") && n.ends_with(".jar")
    })
}

/// Fabric API déjà présent => aucun appel réseau.
pub async fn ensure_fabric_api(game_dir: &Path, mc: &str, progress: &(dyn Fn(String) + Send + Sync)) -> Option<PathBuf> {
    if let Some(p) = installed_fabric_api(game_dir) {
        return Some(p);
    }
    progress("Recherche de Fabric API...".into());
    let url = format!("https://api.modrinth.com/v2/project/fabric-api/version?game_versions=%5B%22{mc}%22%5D&loaders=%5B%22fabric%22%5D");
    let versions = get_json(&url).await.ok()?;
    let file = versions.as_array()?.first()?["files"].as_array()?.iter().find(|f| f["primary"] == true).or(versions[0]["files"].get(0))?.clone();
    let dest = safe_join(&game_dir.join("mods"), file["filename"].as_str()?).ok()?;
    progress("Telechargement de Fabric API...".into());
    download(file["url"].as_str()?, &dest, Some((Algo::Sha512, file["hashes"]["sha512"].as_str()?))).await.ok()?;
    Some(dest)
}

pub async fn ensure_client_mod(root: &Path, cm: Option<&ClientMod>, mc: &str, progress: &(dyn Fn(String, u32) + Send + Sync)) -> Option<PathBuf> {
    let dir = root.join("runtime");
    tokio::fs::create_dir_all(&dir).await.ok()?;
    if let Some(cm) = cm {
        let target = safe_join(&dir, &cm.file_name).ok()?;
        let digest = Some((Algo::Sha256, cm.sha256.as_str()));
        if file_ok(&target, 0, digest).await {
            return Some(target);
        }
        let _ = tokio::fs::remove_file(&target).await;
        progress("Telechargement du client Paranoia...".into(), 0);
        match download(&cm.download_url, &target, digest).await {
            Ok(()) => return Some(target),
            Err(err) => super::log(format!("[Launcher] Echec du telechargement du client Paranoia: {err}")),
        }
        return None;
    }
    // Pas de jar au catalogue : jar local déjà présent pour cette version (dev).
    std::fs::read_dir(&dir).ok()?.flatten().map(|e| e.path()).find(|p| {
        let n = p.file_name().unwrap().to_string_lossy().to_lowercase();
        n.starts_with("paranoia-client") && n.ends_with(".jar") && !n.ends_with("-sources.jar") && n.ends_with(&format!("+{}.jar", mc.to_lowercase()))
    })
}
