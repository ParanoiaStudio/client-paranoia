//! Java du jeu : Java personnalisé, JRE Temurin (Adoptium) téléchargé et vérifié par SHA-256,
//! ou Java déjà installé sur la machine (détection et sonde `-XshowSettings:properties`).

use super::net::{download, get_json, Algo};
use serde::Serialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::Duration;

fn exe() -> &'static str {
    if cfg!(windows) { "java.exe" } else { "java" }
}

fn java_bin(home: &Path) -> PathBuf {
    let base = if cfg!(target_os = "macos") { home.join("Contents").join("Home") } else { home.to_path_buf() };
    base.join("bin").join(exe())
}

/// Lien et SHA-256 officiels du dernier JRE (ou JDK à défaut) Temurin pour ce système.
async fn adoptium(major: u32) -> Result<(String, String), String> {
    let os = if cfg!(windows) { "windows" } else if cfg!(target_os = "macos") { "mac" } else { "linux" };
    let arch = if cfg!(target_arch = "aarch64") { "aarch64" } else { "x64" };
    let mut last = String::new();
    for kind in ["jre", "jdk"] {
        let url = format!("https://api.adoptium.net/v3/assets/latest/{major}/hotspot?architecture={arch}&image_type={kind}&os={os}&vendor=eclipse");
        match get_json(&url).await {
            Ok(list) => {
                let pkg = &list[0]["binary"]["package"];
                if let (Some(link), Some(sum)) = (pkg["link"].as_str(), pkg["checksum"].as_str()) {
                    return Ok((link.into(), sum.to_lowercase()));
                }
                last = format!("aucun {kind} Temurin {major} pour {os}/{arch}");
            }
            Err(e) => last = e,
        }
    }
    Err(last)
}

fn extract(archive: &Path, dest: &Path) -> Result<(), String> {
    let file = std::fs::File::open(archive).map_err(|e| e.to_string())?;
    if cfg!(windows) {
        zip::ZipArchive::new(file).map_err(|e| e.to_string())?.extract(dest).map_err(|e| e.to_string())
    } else {
        tar::Archive::new(flate2::read::GzDecoder::new(file)).unpack(dest).map_err(|e| e.to_string())
    }
}

async fn download_jre(major: u32, root: &Path) -> Result<PathBuf, String> {
    let home = root.join(format!("jre-{major}"));
    let archive = root.join(format!("jre-{major}.{}", if cfg!(windows) { "zip" } else { "tar.gz" }));
    let tmp = root.join(format!(".jre-{major}-tmp"));

    let (link, sha256) = adoptium(major).await?;
    download(&link, &archive, Some((Algo::Sha256, sha256.as_str()))).await?;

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
pub async fn ensure(major: u32, root: &Path, custom: &str, log: &(dyn Fn(String) + Send + Sync)) -> Result<PathBuf, String> {
    if !custom.is_empty() {
        return Ok(PathBuf::from(custom));
    }
    let existing = java_bin(&root.join(format!("jre-{major}")));
    if existing.exists() {
        return Ok(existing);
    }
    match download_jre(major, root).await {
        Ok(bin) => Ok(bin),
        Err(err) => {
            let found = detect().await.into_iter().find(|j| j.major == major);
            match found.map(|j| PathBuf::from(j.chemin)) {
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

/// Java trouvé sur la machine, au format attendu par l'interface (`JavaTrouve`).
#[derive(Serialize, Clone)]
pub struct Found {
    pub chemin: String,
    pub major: u32,
    pub version: String,
    pub vendeur: String,
    pub arch: String,
    pub origine: String,
}

fn major_of(version: &str) -> u32 {
    let v = version.trim();
    let digits = |s: &str| s.chars().take_while(char::is_ascii_digit).collect::<String>().parse().unwrap_or(0);
    v.strip_prefix("1.").map_or_else(|| digits(v), digits)
}

/// Lance `java -XshowSettings:properties -version` (sans shell, 5 s max) et lit ses propriétés.
pub async fn probe(bin: &str, origin: &str) -> Option<Found> {
    let mut cmd = tokio::process::Command::new(bin);
    cmd.args(["-XshowSettings:properties", "-version"]).stdin(std::process::Stdio::null()).kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    let out = tokio::time::timeout(Duration::from_secs(5), cmd.output()).await.ok()?.ok()?;
    let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
    let prop = |name: &str| {
        text.lines()
            .find_map(|l| l.trim().strip_prefix(name)?.trim_start().strip_prefix('=').map(|v| v.trim().to_string()))
            .unwrap_or_default()
    };
    let version = prop("java.version");
    let major = major_of(&version);
    if major == 0 {
        return None;
    }
    let or_unknown = |s: String| if s.is_empty() { "inconnu".to_string() } else { s };
    Some(Found {
        chemin: bin.into(),
        major,
        version,
        vendeur: or_unknown(prop("java.vendor")),
        arch: or_unknown(prop("os.arch")),
        origine: origin.into(),
    })
}

fn subdirs(root: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(root).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect()
}

/// Runtimes du launcher Minecraft officiel : premier `bin/java` trouvé dans chaque branche, 5 niveaux max.
fn mojang_runtimes(dir: &Path, depth: u32, out: &mut Vec<(PathBuf, String)>) {
    if depth > 5 {
        return;
    }
    let bin = dir.join("bin").join(exe());
    if bin.exists() {
        out.push((bin, "launcher Minecraft".into()));
        return;
    }
    for child in subdirs(dir) {
        mojang_runtimes(&child, depth + 1, out);
    }
}

fn candidates() -> Vec<(PathBuf, String)> {
    let mut list = Vec::new();
    let data = crate::backend::paths::data_dir();
    let home = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from).unwrap_or_default();
    let bin_of = |dir: &Path| dir.join("bin").join(exe());
    for dir in subdirs(&data) {
        let name = dir.file_name().unwrap_or_default().to_string_lossy().to_string();
        if name.strip_prefix("jre-").is_some_and(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit())) {
            list.push((bin_of(&dir), "telecharge par Paranoia".into()));
        }
    }
    if let Some(jh) = std::env::var_os("JAVA_HOME").filter(|v| !v.is_empty()) {
        list.push((bin_of(Path::new(&jh)), "JAVA_HOME".into()));
    }
    for dir in std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()) {
        list.push((dir.join(exe()), "PATH".into()));
    }
    let env_dir = |k: &str, default: PathBuf| std::env::var_os(k).map(PathBuf::from).unwrap_or(default);
    if cfg!(windows) {
        let pf = env_dir("ProgramFiles", "C:\\Program Files".into());
        let roots = [pf.clone(), env_dir("ProgramFiles(x86)", "C:\\Program Files (x86)".into()), env_dir("LOCALAPPDATA", home.join("AppData").join("Local")).join("Programs")];
        let vendors = ["Java", "Eclipse Adoptium", "Eclipse Foundation", "AdoptOpenJDK", "Microsoft", "Amazon Corretto", "Zulu", "BellSoft", "RedHat"];
        for root in &roots {
            for vendor in vendors {
                for dir in subdirs(&root.join(vendor)) {
                    list.push((bin_of(&dir), format!("{} / {vendor}", root.file_name().unwrap_or_default().to_string_lossy())));
                }
            }
        }
        mojang_runtimes(&env_dir("APPDATA", home.join("AppData").join("Roaming")).join(".minecraft").join("runtime"), 0, &mut list);
        mojang_runtimes(&pf.join("Minecraft Launcher").join("runtime"), 0, &mut list);
    } else if cfg!(target_os = "macos") {
        for (root, origin) in [(PathBuf::from("/Library/Java/JavaVirtualMachines"), "systeme"), (home.join("Library/Java/JavaVirtualMachines"), "utilisateur")] {
            for dir in subdirs(&root) {
                list.push((bin_of(&dir.join("Contents").join("Home")), origin.into()));
            }
        }
        mojang_runtimes(&home.join("Library/Application Support/minecraft/runtime"), 0, &mut list);
    } else {
        for root in ["/usr/lib/jvm", "/usr/java", "/opt/java", "/opt"] {
            for dir in subdirs(Path::new(root)) {
                list.push((bin_of(&dir), root.into()));
            }
        }
        for dir in subdirs(&home.join(".sdkman/candidates/java")) {
            list.push((bin_of(&dir), "SDKMAN".into()));
        }
        mojang_runtimes(&home.join(".minecraft/runtime"), 0, &mut list);
    }
    list
}

/// Tous les Java utilisables de la machine, dédoublonnés par chemin réel, du plus récent au plus ancien.
pub async fn detect() -> Vec<Found> {
    let mut seen = HashSet::new();
    let unique: Vec<(PathBuf, String)> = tokio::task::spawn_blocking(candidates)
        .await
        .unwrap_or_default()
        .into_iter()
        .filter(|(p, _)| {
            std::fs::canonicalize(p).is_ok_and(|real| {
                let key = real.to_string_lossy().to_string();
                seen.insert(if cfg!(windows) { key.to_lowercase() } else { key })
            })
        })
        .collect();
    let probes = unique.iter().map(|(p, o)| probe(p.to_str().unwrap_or_default(), o));
    let mut found: Vec<Found> = futures_util::future::join_all(probes).await.into_iter().flatten().collect();
    found.sort_by(|a, b| b.major.cmp(&a.major).then_with(|| a.chemin.cmp(&b.chemin)));
    found
}

/// Installe le JRE Temurin `major` dans le dossier de données et renvoie sa sonde.
pub async fn install(major: u32) -> Result<Found, String> {
    let root = crate::backend::paths::data_dir();
    let existing = java_bin(&root.join(format!("jre-{major}")));
    let bin = if existing.exists() { existing } else { download_jre(major, &root).await? };
    let chemin = bin.to_string_lossy().to_string();
    Ok(probe(&chemin, "telecharge par Paranoia").await.unwrap_or(Found {
        chemin,
        major,
        version: major.to_string(),
        vendeur: "Eclipse Adoptium".into(),
        arch: std::env::consts::ARCH.into(),
        origine: "telecharge par Paranoia".into(),
    }))
}

#[cfg(test)]
mod tests {
    #[test]
    fn major_from_version() {
        assert_eq!(super::major_of("1.8.0_402"), 8);
        assert_eq!(super::major_of("21.0.3"), 21);
        assert_eq!(super::major_of("25"), 25);
        assert_eq!(super::major_of(""), 0);
    }

    /// Machine réelle : `cargo test -- --ignored detects_installed_java --nocapture`
    #[test]
    #[ignore]
    fn detects_installed_java() {
        let found = tauri::async_runtime::block_on(super::detect());
        for j in &found {
            println!("{} {} {} ({})", j.major, j.vendeur, j.chemin, j.origine);
        }
        assert!(found.iter().any(|j| j.origine == "telecharge par Paranoia"));
    }
}
