//! Résolution d'une version Minecraft : JSON Mojang/Fabric fusionné, règles
//! par OS, bibliothèques, natives, assets, téléchargement et construction des arguments du jeu.

use super::net::{download, file_ok, get_json, safe_join, Algo};
use futures_util::{stream, StreamExt};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

const MANIFEST_URL: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const ASSETS_URL: &str = "https://resources.download.minecraft.net";
const PARALLEL: usize = 32;

pub fn os_name() -> &'static str {
    if cfg!(windows) { "windows" } else if cfg!(target_os = "macos") { "osx" } else { "linux" }
}

fn rules_ok(rules: Option<&Value>) -> bool {
    let Some(rules) = rules.and_then(|r| r.as_array()) else { return true };
    let mut allowed = false;
    for rule in rules {
        let os_ok = rule.get("os").map_or(true, |os| {
            let name_ok = os["name"].as_str().map_or(true, |n| n == os_name());
            let arch_ok = os["arch"].as_str().map_or(true, |a| match a {
                "arm64" => cfg!(target_arch = "aarch64"),
                "x86" => cfg!(target_arch = "x86"),
                _ => false,
            });
            name_ok && arch_ok
        });
        // Seule fonctionnalité activée : résolution personnalisée.
        let features_ok = rule.get("features").and_then(|f| f.as_object()).map_or(true, |f| {
            f.iter().all(|(k, v)| v.as_bool().unwrap_or(false) == (k == "has_custom_resolution"))
        });
        if os_ok && features_ok {
            allowed = rule["action"].as_str() == Some("allow");
        }
    }
    allowed
}

pub struct Resolved {
    pub id: String,
    pub name: String,
    pub main_class: String,
    pub libraries: Vec<Value>,
    pub jvm_args: Vec<Value>,
    pub game_args: Vec<Value>,
    pub legacy_args: Option<String>,
    pub asset_index: Value,
    pub client: Value,
}

async fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_slice(&tokio::fs::read(path).await.ok()?).ok()
}

pub async fn load_vanilla(root: &Path, mc: &str) -> Result<Value, String> {
    let path = root.join("versions").join(mc).join(format!("{mc}.json"));
    if let Some(v) = read_json(&path).await {
        return Ok(v);
    }
    let manifest = get_json(MANIFEST_URL).await?;
    let url = manifest["versions"]
        .as_array()
        .and_then(|vs| vs.iter().find(|v| v["id"] == mc))
        .and_then(|v| v["url"].as_str())
        .ok_or_else(|| format!("version {mc} absente du manifeste"))?
        .to_string();
    let json = get_json(&url).await?;
    tokio::fs::create_dir_all(path.parent().unwrap()).await.map_err(|e| e.to_string())?;
    tokio::fs::write(&path, serde_json::to_vec(&json).unwrap()).await.map_err(|e| e.to_string())?;
    Ok(json)
}

/// log4j < 2.17 (Log4Shell) : la parade est la configuration Mojang, que le jeu ne charge pas tout seul.
fn vulnerable_log4j(libraries: &Value) -> bool {
    libraries.as_array().into_iter().flatten().any(|l| {
        let version = l["name"].as_str().and_then(|n| n.strip_prefix("org.apache.logging.log4j:log4j-core:"));
        version.and_then(|v| v.split(['.', '-']).nth(1)?.parse::<u32>().ok()).is_some_and(|minor| minor < 17)
    })
}

/// La console de Mojang sort en XML ; on lui donne le format texte de son fichier, que le launcher sait lire.
fn text_console(xml: &str) -> Result<String, String> {
    let layout = xml
        .lines()
        .map(str::trim)
        .find(|l| l.starts_with("<PatternLayout "))
        .ok_or("configuration log4j inattendue")?;
    Ok(xml.replace("<XMLLayout />", layout).replace("<LegacyXMLLayout />", layout))
}

/// Argument JVM de la configuration de journalisation, pour les versions vulnérables seulement.
pub async fn log_config(root: &Path, vanilla: &Value) -> Result<Option<String>, String> {
    if !vulnerable_log4j(&vanilla["libraries"]) {
        return Ok(None);
    }
    let client = &vanilla["logging"]["client"];
    let (file, argument) = (&client["file"], client["argument"].as_str());
    let (Some(id), Some(url), Some(argument)) = (file["id"].as_str(), file["url"].as_str(), argument) else {
        return Err("configuration de securite log4j absente du manifeste".into());
    };
    let dir = root.join("assets").join("log_configs");
    let original = safe_join(&dir, id)?;
    let digest = file["sha1"].as_str().map(|h| (Algo::Sha1, h));
    if !file_ok(&original, 0, digest).await {
        download(url, &original, digest).await?;
    }
    let xml = tokio::fs::read_to_string(&original).await.map_err(|e| e.to_string())?;
    let patched = safe_join(&dir, &format!("paranoia-{id}"))?;
    tokio::fs::write(&patched, text_console(&xml)?).await.map_err(|e| e.to_string())?;
    Ok(Some(argument.replace("${path}", &patched.to_string_lossy())))
}

pub async fn resolve(root: &Path, mc: &str, custom: Option<&str>) -> Result<Resolved, String> {
    let vanilla = load_vanilla(root, mc).await?;
    let child = match custom {
        Some(name) => Some(
            read_json(&root.join("versions").join(name).join(format!("{name}.json")))
                .await
                .ok_or_else(|| format!("profil {name} illisible"))?,
        ),
        None => None,
    };
    let arr = |v: &Value| v.as_array().cloned().unwrap_or_default();
    let mut libraries = child.as_ref().map(|c| arr(&c["libraries"])).unwrap_or_default();
    libraries.extend(arr(&vanilla["libraries"]));
    let mut jvm_args = arr(&vanilla["arguments"]["jvm"]);
    let mut game_args = arr(&vanilla["arguments"]["game"]);
    if let Some(c) = &child {
        jvm_args.extend(arr(&c["arguments"]["jvm"]));
        game_args.extend(arr(&c["arguments"]["game"]));
    }
    Ok(Resolved {
        id: mc.to_string(),
        name: custom.unwrap_or(mc).to_string(),
        main_class: child
            .as_ref()
            .and_then(|c| c["mainClass"].as_str())
            .or(vanilla["mainClass"].as_str())
            .ok_or("mainClass absent")?
            .to_string(),
        libraries,
        jvm_args,
        game_args,
        legacy_args: vanilla["minecraftArguments"].as_str().map(String::from),
        asset_index: vanilla["assetIndex"].clone(),
        client: vanilla["downloads"]["client"].clone(),
    })
}

struct Item {
    url: String,
    dest: PathBuf,
    sha1: Option<String>,
    size: u64,
}

fn maven_path(name: &str) -> Option<String> {
    let (coords, ext) = name.split_once('@').unwrap_or((name, "jar"));
    let mut p = coords.split(':');
    let (group, artifact, version) = (p.next()?, p.next()?, p.next()?);
    let classifier = p.next().map(|c| format!("-{c}")).unwrap_or_default();
    Some(format!("{}/{artifact}/{version}/{artifact}-{version}{classifier}.{ext}", group.replace('.', "/")))
}

fn lib_key(name: &str) -> String {
    // groupe:artefact:classifieur (sans la version : le profil Fabric remplace celle de Mojang)
    let mut p = name.split(':');
    let (g, a) = (p.next().unwrap_or(""), p.next().unwrap_or(""));
    format!("{g}:{a}:{}", p.nth(1).unwrap_or(""))
}

/// Fichiers (hors classpath) à extraire : ancien format de natives (<= 1.18).
pub struct Libs {
    pub classpath: Vec<PathBuf>,
    pub natives: Vec<(PathBuf, Vec<String>)>,
    items: Vec<Item>,
}

pub fn plan_libraries(root: &Path, libs: &[Value]) -> Libs {
    let mut out = Libs { classpath: vec![], natives: vec![], items: vec![] };
    let mut seen = HashSet::new();
    let lib_dir = root.join("libraries");
    for lib in libs {
        if !rules_ok(lib.get("rules")) {
            continue;
        }
        let name = lib["name"].as_str().unwrap_or("");
        if !seen.insert(format!("{}/{}", lib_key(name), lib["natives"][os_name()].as_str().unwrap_or(""))) {
            continue;
        }
        let artifact = if let Some(class) = lib["natives"][os_name()].as_str() {
            let class = class.replace("${arch}", if cfg!(target_pointer_width = "64") { "64" } else { "32" });
            let a = lib["downloads"]["classifiers"][&class].clone();
            let exclude = lib["extract"]["exclude"].as_array().map(|e| e.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default();
            if let Some(path) = a["path"].as_str() {
                out.natives.push((lib_dir.join(path), exclude));
            }
            a
        } else if lib["downloads"]["artifact"].is_object() {
            lib["downloads"]["artifact"].clone()
        } else if let Some(path) = maven_path(name) {
            let base = lib["url"].as_str().unwrap_or("https://repo1.maven.org/maven2/");
            serde_json::json!({
                "path": path,
                "url": format!("{}{path}", if base.ends_with('/') { base.to_string() } else { format!("{base}/") }),
                "sha1": lib["sha1"], "size": lib["size"],
            })
        } else {
            continue;
        };
        let Some(path) = artifact["path"].as_str() else { continue };
        let dest = lib_dir.join(path);
        if lib["natives"].is_null() {
            out.classpath.push(dest.clone());
        }
        out.items.push(Item {
            url: artifact["url"].as_str().unwrap_or("").to_string(),
            dest,
            sha1: artifact["sha1"].as_str().map(String::from),
            size: artifact["size"].as_u64().unwrap_or(0),
        });
    }
    out
}

/// Télécharge en parallèle ce qui manque. Un fichier déjà présent à la bonne taille n'est jamais retouché.
async fn fetch_all(items: Vec<Item>, label: &str, progress: &(dyn Fn(String, u32) + Send + Sync)) -> Result<(), String> {
    let mut missing = vec![];
    // Deux objets d'assets peuvent partager une empreinte : un seul téléchargement par fichier.
    let mut seen = HashSet::new();
    for it in items {
        if seen.insert(it.dest.clone()) && !file_ok(&it.dest, it.size, None).await {
            missing.push(it);
        }
    }
    let total = missing.len();
    if total == 0 {
        return Ok(());
    }
    let done = Arc::new(AtomicUsize::new(0));
    let results: Vec<Result<(), String>> = stream::iter(missing.into_iter().map(|it| {
        let done = done.clone();
        async move {
            let digest = it.sha1.as_deref().map(|h| (Algo::Sha1, h));
            let r = download(&it.url, &it.dest, digest).await;
            done.fetch_add(1, Ordering::Relaxed);
            r
        }
    }))
    .buffer_unordered(PARALLEL)
    .inspect(|_| {
        let n = done.load(Ordering::Relaxed);
        progress(format!("Telechargement des {label} ({n}/{total})..."), (n * 100 / total) as u32);
    })
    .collect()
    .await;
    results.into_iter().collect()
}

pub async fn download_game(
    root: &Path,
    resolved: &Resolved,
    libs: Libs,
    progress: &(dyn Fn(String, u32) + Send + Sync),
) -> Result<PathBuf, String> {
    let jar = root.join("versions").join(&resolved.id).join(format!("{}.jar", resolved.id));
    let mut items = libs.items;
    items.push(Item {
        url: resolved.client["url"].as_str().ok_or("client.jar absent du manifeste")?.to_string(),
        dest: jar.clone(),
        sha1: resolved.client["sha1"].as_str().map(String::from),
        size: resolved.client["size"].as_u64().unwrap_or(0),
    });
    fetch_all(items, "bibliotheques", progress).await?;

    let index = &resolved.asset_index;
    let index_path = root.join("assets").join("indexes").join(format!("{}.json", index["id"].as_str().unwrap_or("")));
    if !file_ok(&index_path, index["size"].as_u64().unwrap_or(0), None).await {
        download(index["url"].as_str().ok_or("assetIndex.url absent")?, &index_path, index["sha1"].as_str().map(|h| (Algo::Sha1, h))).await?;
    }
    let parsed: Value = serde_json::from_slice(&tokio::fs::read(&index_path).await.map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let objects = parsed["objects"].as_object().ok_or("index d'assets invalide")?;
    let assets: Vec<Item> = objects
        .values()
        .filter_map(|o| {
            let hash = o["hash"].as_str()?;
            Some(Item {
                url: format!("{ASSETS_URL}/{}/{hash}", &hash[..2]),
                dest: root.join("assets").join("objects").join(&hash[..2]).join(hash),
                sha1: Some(hash.to_string()),
                size: o["size"].as_u64().unwrap_or(0),
            })
        })
        .collect();
    fetch_all(assets, "ressources", progress).await?;
    Ok(jar)
}

pub async fn extract_natives(natives: &[(PathBuf, Vec<String>)], dir: &Path) -> Result<(), String> {
    let marker = dir.join(".ok");
    if natives.is_empty() || marker.exists() {
        return Ok(());
    }
    let (natives, dir) = (natives.to_vec(), dir.to_path_buf());
    tokio::task::spawn_blocking(move || -> Result<(), String> {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        for (jar, exclude) in &natives {
            let mut zip = zip::ZipArchive::new(std::fs::File::open(jar).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
            for i in 0..zip.len() {
                let mut entry = zip.by_index(i).map_err(|e| e.to_string())?;
                let Some(rel) = entry.enclosed_name() else { continue };
                let rel_str = rel.to_string_lossy().replace('\\', "/");
                if entry.is_dir() || exclude.iter().any(|e| rel_str.starts_with(e.as_str())) {
                    continue;
                }
                let out = dir.join(rel.file_name().unwrap());
                std::io::copy(&mut entry, &mut std::fs::File::create(out).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
            }
        }
        std::fs::write(dir.join(".ok"), b"").map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn expand(args: &[Value], vars: &HashMap<&str, String>) -> Vec<String> {
    let sub = |s: &str| {
        let mut out = s.to_string();
        for (k, v) in vars {
            out = out.replace(&format!("${{{k}}}"), v);
        }
        out
    };
    let mut res = vec![];
    for a in args {
        match a {
            Value::String(s) => res.push(sub(s)),
            Value::Object(_) if rules_ok(a.get("rules")) => match &a["value"] {
                Value::String(s) => res.push(sub(s)),
                Value::Array(v) => res.extend(v.iter().filter_map(|x| x.as_str().map(&sub))),
                _ => {}
            },
            _ => {}
        }
    }
    res
}

pub struct ArgsInput<'a> {
    pub resolved: &'a Resolved,
    pub vars: HashMap<&'static str, String>,
    pub memory: (u32, u32),
    pub extra_jvm: Vec<String>,
    pub fullscreen: bool,
    pub size: (u32, u32),
}

pub fn build_args(i: ArgsInput) -> Vec<String> {
    let r = i.resolved;
    let mut args = vec![format!("-Xmx{}M", i.memory.0), format!("-Xms{}M", i.memory.1)];
    if r.jvm_args.is_empty() {
        args.push(format!("-Djava.library.path={}", i.vars["natives_directory"]));
        args.push("-cp".into());
        args.push(i.vars["classpath"].clone());
    } else {
        args.extend(expand(&r.jvm_args, &i.vars));
    }
    args.extend(i.extra_jvm);
    args.push(r.main_class.clone());
    if let Some(legacy) = &r.legacy_args {
        let line: Vec<Value> = legacy.split_whitespace().map(|s| Value::String(s.into())).collect();
        args.extend(expand(&line, &i.vars));
        if !i.fullscreen {
            args.extend(["--width".into(), i.size.0.to_string(), "--height".into(), i.size.1.to_string()]);
        }
    } else {
        args.extend(expand(&r.game_args, &i.vars));
    }
    if i.fullscreen {
        args.push("--fullscreen".into());
    }
    args
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn secures_old_log4j_only() {
        let libs = |v: &str| serde_json::json!([{ "name": format!("org.apache.logging.log4j:log4j-core:{v}") }]);
        for v in ["2.0-beta9", "2.8.1", "2.14.1"] {
            assert!(vulnerable_log4j(&libs(v)), "{v}");
        }
        assert!(!vulnerable_log4j(&libs("2.17.0")));
        assert!(!vulnerable_log4j(&libs("2.25.2")));
        let xml = "<Console>\n  <LegacyXMLLayout />\n</Console>\n  <PatternLayout pattern=\"%msg{nolookups}%n\" />\n";
        let out = text_console(xml).unwrap();
        assert!(!out.contains("XMLLayout"));
        assert_eq!(out.matches("%msg{nolookups}").count(), 2);
    }
}
