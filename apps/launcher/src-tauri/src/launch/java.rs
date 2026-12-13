//! Java du jeu : utilise le Java personnalisé ou télécharge un JRE
//! Temurin (Adoptium) pour la version majeure demandée, puis l'extrait.

use super::net::{backend_get, download};
use std::path::{Path, PathBuf};

fn exe() -> &'static str {
    if cfg!(windows) { "java.exe" } else { "java" }
}

fn java_bin(home: &Path) -> PathBuf {
    let base = if cfg!(target_os = "macos") { home.join("Contents").join("Home") } else { home.to_path_buf() };
    base.join("bin").join(exe())
}

fn adoptium(major: u32, x64: bool, kind: &str) -> String {
    let os = if cfg!(windows) { "windows" } else if cfg!(target_os = "macos") { "mac" } else { "linux" };
    let arch = if cfg!(target_arch = "aarch64") && !x64 { "aarch64" } else { "x64" };
    format!("https://api.adoptium.net/v3/binary/latest/{major}/ga/{os}/{arch}/{kind}/hotspot/normal/eclipse")
}

fn extract(archive: &Path, dest: &Path) -> Result<(), String> {
    let file = std::fs::File::open(archive).map_err(|e| e.to_string())?;
    if cfg!(windows) {
        zip::ZipArchive::new(file).map_err(|e| e.to_string())?.extract(dest).map_err(|e| e.to_string())
    } else {
        tar::Archive::new(flate2::read::GzDecoder::new(file)).unpack(dest).map_err(|e| e.to_string())
    }
}

/// Dossier à part pour le Java x64 d'un Mac Apple Silicon : `jre-N` y est arm64.
fn jre_name(major: u32, x64: bool) -> String {
    format!("jre-{major}{}", if x64 { "-x64" } else { "" })
}

async fn download_jre(major: u32, x64: bool, root: &Path) -> Result<PathBuf, String> {
    let name = jre_name(major, x64);
    let home = root.join(&name);
    let archive = root.join(format!("{name}.{}", if cfg!(windows) { "zip" } else { "tar.gz" }));
    let tmp = root.join(format!(".{name}-tmp"));

    if download(&adoptium(major, x64, "jre"), &archive, None).await.is_err() {
        download(&adoptium(major, x64, "jdk"), &archive, None).await?;
    }

    let _ = tokio::fs::remove_dir_all(&tmp).await;
    tokio::fs::create_dir_all(&tmp).await.map_err(|e| e.to_string())?;
    let (a, t) = (archive.clone(), tmp.clone());
    tokio::task::spawn_blocking(move || extract(&a, &t)).await.map_err(|e| e.to_string())??;
    let _ = tokio::fs::remove_file(&archive).await;

    let mut entries = tokio::fs::read_dir(&tmp).await.map_err(|e| e.to_string())?;
    let top = entries
        .next_entry()
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Impossible de trouver le dossier Java extrait")?
        .path();
    let _ = tokio::fs::remove_dir_all(&home).await;
    tokio::fs::rename(&top, &home).await.map_err(|e| e.to_string())?;
    let _ = tokio::fs::remove_dir_all(&tmp).await;

    let bin = java_bin(&home);
    if !bin.exists() {
        return Err(format!("L'executable Java {major} est introuvable apres l'installation ({})", bin.display()));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        for p in [bin.clone(), home.join("lib").join("jspawnhelper")] {
            let _ = std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755));
        }
    }
    Ok(bin)
}

/// Java choisi dans les paramètres > Java déjà téléchargé > téléchargement Adoptium > Java trouvé sur la machine.
pub async fn ensure(major: u32, x64: bool, root: &Path, custom: &str, log: &(dyn Fn(String) + Send + Sync)) -> Result<PathBuf, String> {
    if !custom.is_empty() {
        return Ok(PathBuf::from(custom));
    }
    let existing = java_bin(&root.join(jre_name(major, x64)));
    if existing.exists() {
        return Ok(existing);
    }
    match download_jre(major, x64, root).await {
        Ok(bin) => Ok(bin),
        Err(err) => {
            let found = backend_get("/java")
                .await
                .ok()
                .and_then(|list| list.as_array().cloned())
                .and_then(|list| list.into_iter().find(|j| j["major"].as_u64() == Some(major as u64) && (!x64 || j["arch"] == "x86_64")));
            match found.and_then(|j| j["chemin"].as_str().map(PathBuf::from)) {
                Some(path) => {
                    log(format!("[Launcher] Java {major} trouve sur la machine: {}", path.display()));
                    Ok(path)
                }
                None => Err(format!(
                    "Java {major} n'a pas pu etre telecharge et aucun Java {major} n'a ete trouve sur la machine. \
                     Installe-le, ou indique son chemin dans Parametres > Java. Detail: {err}"
                )),
            }
        }
    }
}
