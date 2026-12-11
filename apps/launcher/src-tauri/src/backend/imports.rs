//! Imports de profils : archives Modrinth (.mrpack), CurseForge, Prism/MultiMC, Lunar (.lcpack), fichiers .paraconf,
//! dossiers, liens https, migration d'une instance d'un autre launcher, et copie des touches d'une instance à l'autre.

use super::launch_plan::set_option;
use super::mods::{self, ModVersion};
use super::profiles::{self, Profile};
use super::{instance, paths, ApiError};
use crate::launch::net::{self, Algo};
use futures_util::{stream, StreamExt};
use serde::Serialize;
use serde_json::{json, Value};
use std::fs;
use std::io::{Read, Seek};
use std::path::{Path, PathBuf};
use std::time::Duration;

const UNKNOWN_ARCHIVE: &str =
    "Archive non reconnue. Formats gere : Modrinth (.mrpack), CurseForge (.zip), Prism / MultiMC / PolyMC (.zip), Lunar (.lcpack).";
const MAX_URL_BYTES: u64 = 256 * 1024 * 1024;
const PARALLEL_DOWNLOADS: usize = 8;

fn unprocessable(msg: impl Into<String>) -> ApiError {
    ApiError::new(422, msg)
}

type Zip = zip::ZipArchive<fs::File>;

fn open_zip(path: &Path) -> Result<Zip, ApiError> {
    let file = fs::File::open(path).map_err(|_| unprocessable(format!("Archive introuvable: {}", path.display())))?;
    zip::ZipArchive::new(file).map_err(|_| unprocessable(UNKNOWN_ARCHIVE))
}

fn entry_text<R: Read + Seek>(zip: &mut zip::ZipArchive<R>, name: &str) -> Option<String> {
    let mut s = String::new();
    zip.by_name(name).ok()?.read_to_string(&mut s).ok()?;
    Some(s)
}

fn entry_json<R: Read + Seek>(zip: &mut zip::ZipArchive<R>, name: &str) -> Option<Value> {
    serde_json::from_str(&entry_text(zip, name)?).ok()
}

/// Extrait les fichiers sous `prefix` dans `dest` ; un chemin qui sortirait de `dest` est ignoré et signalé.
fn extract_prefix<R: Read + Seek>(zip: &mut zip::ZipArchive<R>, prefix: &str, dest: &Path, warnings: &mut Vec<String>) -> usize {
    let mut count = 0;
    for i in 0..zip.len() {
        let Ok(mut entry) = zip.by_index(i) else { continue };
        let name = entry.name().to_string();
        if entry.is_dir() || !name.starts_with(prefix) {
            continue;
        }
        let Ok(target) = net::safe_join(dest, &name[prefix.len()..]) else {
            warnings.push(format!("Fichier ignore (chemin suspect): {name}"));
            continue;
        };
        let mut data = Vec::new();
        let written = entry.read_to_end(&mut data).is_ok()
            && target.parent().is_some_and(|p| fs::create_dir_all(p).is_ok())
            && fs::write(&target, data).is_ok();
        if written {
            count += 1;
        }
    }
    count
}

fn new_profile(name: &str, mc: &str, kind: &str, graphics: &str, options_txt: Option<&Path>) -> Result<Profile, ApiError> {
    let name: String = name.trim().chars().take(64).collect();
    let mut body = json!({
        "name": if name.is_empty() { "Profil importé".to_string() } else { name },
        "minecraftVersion": mc, "profileTypeId": kind, "graphicsModeId": graphics,
        "ramMb": 4096, "resolution": "1920x1080",
    });
    if let Some(p) = options_txt {
        body["optionsTxtPath"] = json!(p.to_string_lossy());
    }
    profiles::create_raw(body)
}

/// Télécharge une liste de (url, cible, empreinte) en parallèle ; renvoie le nombre d'échecs.
async fn download_all(items: Vec<(String, PathBuf, Option<(Algo, String)>)>) -> usize {
    stream::iter(items)
        .map(|(url, target, digest)| async move {
            let d = digest.as_ref().map(|(a, h)| (*a, h.as_str()));
            match net::download(&url, &target, d).await {
                Ok(()) => 0,
                Err(e) => {
                    eprintln!("[import] {url} non téléchargé: {e}");
                    1
                }
            }
        })
        .buffer_unordered(PARALLEL_DOWNLOADS)
        .fold(0, |acc, n| async move { acc + n })
        .await
}

async fn import_mrpack(mut zip: Zip) -> Result<(Profile, Vec<String>), ApiError> {
    let index = entry_json(&mut zip, "modrinth.index.json").ok_or_else(|| unprocessable("modrinth.index.json illisible."))?;
    let mc = index["dependencies"]["minecraft"].as_str().ok_or_else(|| unprocessable("Version de Minecraft introuvable dans le .mrpack."))?;
    let kind = if index["dependencies"]["fabric-loader"].is_string() { "fabric" } else { "vanilla" };
    let profile = new_profile(index["name"].as_str().unwrap_or("Import Modrinth"), mc, kind, "fancy", None)?;
    let dir = instance::ensure_layout(&profile.id)?;
    let mut warnings = Vec::new();
    let mut items = Vec::new();
    for f in index["files"].as_array().into_iter().flatten() {
        if f["env"]["client"] == "unsupported" {
            continue;
        }
        let (Some(url), Some(rel)) = (f["downloads"][0].as_str(), f["path"].as_str()) else { continue };
        let Ok(target) = net::safe_join(&dir, rel) else {
            warnings.push(format!("Fichier ignore (chemin suspect): {rel}"));
            continue;
        };
        let digest = f["hashes"]["sha512"].as_str().map(|h| (Algo::Sha512, h.to_string())).or_else(|| f["hashes"]["sha1"].as_str().map(|h| (Algo::Sha1, h.to_string())));
        items.push((url.to_string(), target, digest));
    }
    let total = items.len();
    let failed = download_all(items).await;
    if failed > 0 {
        warnings.push(format!("{failed} fichier(s) sur {total} n'ont pas pu etre telecharges ou verifies."));
    }
    for prefix in ["overrides/", "client-overrides/"] {
        extract_prefix(&mut zip, prefix, &dir, &mut warnings);
    }
    instance::prepare_with(&profile, true, false)?;
    Ok((profile, warnings))
}

fn loader_of(id: &str) -> (&'static str, Option<String>) {
    let loader = id.split('-').next().unwrap_or("").to_lowercase();
    match loader.as_str() {
        "fabric" => ("fabric", None),
        "forge" | "neoforge" | "quilt" => ("vanilla", Some(loader)),
        _ => ("vanilla", None),
    }
}

fn unsupported(loader: &str) -> String {
    format!("Le loader {loader} n'est pas gere: l'instance sera lancee en vanilla et ses mods ne chargeront pas.")
}

/// Mod CurseForge par son lien public (sans empreinte comparable disponible) ; le nom vient de l'URL finale.
async fn curseforge_file(mods_dir: &Path, project: u64, file: u64) -> Result<(), String> {
    let url = format!("https://www.curseforge.com/api/v1/mods/{project}/files/{file}/download");
    let resp = net::http().get(&url).timeout(Duration::from_secs(60)).send().await.map_err(|e| e.to_string())?;
    let resp = resp.error_for_status().map_err(|e| e.to_string())?;
    let last = resp.url().path_segments().and_then(|mut s| s.next_back()).unwrap_or("").to_string();
    let decoded = percent_encoding::percent_decode_str(&last).decode_utf8_lossy().into_owned();
    let name = if decoded.is_empty() { format!("{project}-{file}.jar") } else { decoded };
    let target = net::safe_join(mods_dir, &name).map_err(|_| "nom suspect".to_string())?;
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    fs::write(target, bytes).map_err(|e| e.to_string())
}

async fn import_curseforge(mut zip: Zip, manifest: Value) -> Result<(Profile, Vec<String>), ApiError> {
    let mut warnings = Vec::new();
    let mc = manifest["minecraft"]["version"].as_str().ok_or_else(|| unprocessable("Version de Minecraft introuvable dans le manifest CurseForge."))?;
    let loaders = manifest["minecraft"]["modLoaders"].as_array().cloned().unwrap_or_default();
    let primary = loaders.iter().find(|l| l["primary"] == true).or(loaders.first());
    let (kind, bad) = loader_of(primary.and_then(|l| l["id"].as_str()).unwrap_or(""));
    if let Some(l) = bad {
        warnings.push(unsupported(&l));
    }
    let name = manifest["name"].as_str().filter(|s| !s.is_empty()).unwrap_or("Import CurseForge");
    let profile = new_profile(name, mc, kind, "fancy", None)?;
    let dir = instance::ensure_layout(&profile.id)?;
    let overrides = format!("{}/", manifest["overrides"].as_str().filter(|s| !s.is_empty()).unwrap_or("overrides"));
    extract_prefix(&mut zip, &overrides, &dir, &mut warnings);
    let files: Vec<(u64, u64)> = manifest["files"].as_array().into_iter().flatten().filter_map(|f| Some((f["projectID"].as_u64()?, f["fileID"].as_u64()?))).collect();
    let total = files.len();
    let mods_dir = dir.join("mods");
    let missing = stream::iter(files)
        .map(|(p, f)| {
            let mods_dir = mods_dir.clone();
            async move {
                match curseforge_file(&mods_dir, p, f).await {
                    Ok(()) => 0,
                    Err(e) => {
                        eprintln!("[import] mod CurseForge {p}/{f} non telecharge: {e}");
                        1
                    }
                }
            }
        })
        .buffer_unordered(PARALLEL_DOWNLOADS)
        .fold(0usize, |a, n| async move { a + n })
        .await;
    if missing > 0 {
        warnings.push(format!("{missing} mod(s) sur {total} n'ont pas pu etre telecharges: ajoute-les a la main dans le dossier mods."));
    }
    Ok((profile, warnings))
}

fn cfg_name(text: &str) -> Option<String> {
    text.lines().find_map(|l| l.strip_prefix("name=")).map(str::trim).filter(|s| !s.is_empty()).map(String::from)
}

fn import_mmc(mut zip: Zip, pack: Value, prefix: &str) -> Result<(Profile, Vec<String>), ApiError> {
    let mut warnings = Vec::new();
    let components = pack["components"].as_array().cloned().unwrap_or_default();
    let has = |uid: &str| components.iter().any(|c| c["uid"] == uid);
    let mc = components
        .iter()
        .find(|c| c["uid"] == "net.minecraft")
        .and_then(|c| c["version"].as_str())
        .ok_or_else(|| unprocessable("Version de Minecraft introuvable dans mmc-pack.json."))?;
    for (uid, label) in [("org.quiltmc.quilt-loader", "quilt"), ("net.minecraftforge", "forge"), ("net.neoforged", "neoforge")] {
        if has(uid) {
            warnings.push(unsupported(label));
        }
    }
    let name = entry_text(&mut zip, &format!("{prefix}instance.cfg")).and_then(|t| cfg_name(&t)).unwrap_or_else(|| "Import Prism".into());
    let kind = if has("net.fabricmc.fabric-loader") { "fabric" } else { "vanilla" };
    let profile = new_profile(&name, mc, kind, "fancy", None)?;
    let dir = instance::ensure_layout(&profile.id)?;
    for sub in [".minecraft/", "minecraft/"] {
        if extract_prefix(&mut zip, &format!("{prefix}{sub}"), &dir, &mut warnings) > 0 {
            break;
        }
    }
    Ok((profile, warnings))
}

pub async fn import_archive(path: &Path) -> Result<(Profile, Vec<String>), ApiError> {
    let mut zip = open_zip(path)?;
    if zip.by_name("modrinth.index.json").is_ok() {
        return import_mrpack(zip).await;
    }
    if let Some(manifest) = entry_json(&mut zip, "manifest.json").filter(|m| m.get("minecraft").is_some_and(|v| !v.is_null())) {
        return import_curseforge(zip, manifest).await;
    }
    let mmc = zip.file_names().find(|n| *n == "mmc-pack.json" || n.ends_with("/mmc-pack.json")).map(String::from);
    if let Some(entry) = mmc {
        let prefix = entry[..entry.len() - "mmc-pack.json".len()].to_string();
        let pack = entry_json(&mut zip, &entry).ok_or_else(|| unprocessable("mmc-pack.json illisible."))?;
        return import_mmc(zip, pack, &prefix);
    }
    Err(unprocessable(UNKNOWN_ARCHIVE))
}

fn with_warnings(profile: Profile, warnings: Vec<String>) -> Value {
    let mut v = serde_json::to_value(profile).unwrap_or_default();
    v["warnings"] = json!(warnings);
    v
}

/// Lien Modrinth du fichier dont le SHA-1 est `hash`, et l'empreinte à vérifier.
async fn modrinth_by_sha1(hash: &str) -> Option<(String, String, Option<(Algo, String)>)> {
    let v = mods::get(&format!("/version_file/{hash}"), &[("algorithm", "sha1".into())]).await.ok()?;
    let files = v["files"].as_array()?;
    let (file, digest) = match files.iter().find(|f| f["hashes"]["sha1"] == hash) {
        Some(f) => (f, Some((Algo::Sha1, hash.to_string()))),
        None => {
            let f = files.first()?;
            (f, f["hashes"]["sha512"].as_str().map(|h| (Algo::Sha512, h.to_string())))
        }
    };
    Some((file["url"].as_str()?.into(), file["filename"].as_str()?.into(), digest))
}

async fn import_lunar(path: &Path) -> Result<Profile, ApiError> {
    let mut zip = open_zip(path)?;
    let meta = entry_json(&mut zip, "metadata.json").ok_or_else(|| unprocessable("metadata.json introuvable dans le .lcpack"))?;
    let stem = path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let mc = meta["gameVersion"].as_str().or(meta["majorGameVersion"].as_str()).unwrap_or("1.21.1");
    let fabric = meta["loaders"].as_array().is_some_and(|l| l.iter().any(|x| x == "fabric"));
    let profile = new_profile(&format!("Lunar - {stem}"), mc, if fabric { "fabric" } else { "vanilla" }, "fast", None)?;
    let dir = instance::ensure_layout(&profile.id)?;
    let mut warnings = Vec::new();
    extract_prefix(&mut zip, "overrides/", &dir, &mut warnings);
    let mut items = Vec::new();
    for (list, sub) in [("mods", "mods"), ("shaders", "shaderpacks")] {
        for item in meta[list].as_array().into_iter().flatten() {
            let Some(hash) = item["hash"].as_str().filter(|h| h.len() == 40 && h.chars().all(|c| c.is_ascii_hexdigit())) else { continue };
            let Some((url, name, digest)) = modrinth_by_sha1(hash).await else { continue };
            if let Ok(target) = net::safe_join(&dir.join(sub), &name) {
                items.push((url, target, digest));
            }
        }
    }
    download_all(items).await;
    Ok(profile)
}

fn str_or<'a>(v: &'a Value, key: &str, default: &'a str) -> &'a str {
    v[key].as_str().filter(|s| !s.is_empty()).unwrap_or(default)
}

/// Fichiers ou dossiers déposés sur le launcher ; s'arrête à la première erreur, comme avant.
pub async fn import_paths(body: &Value) -> Result<Value, ApiError> {
    let paths = body["paths"].as_array().ok_or_else(|| ApiError::bad_request("paths array required"))?;
    for p in paths.iter().filter_map(Value::as_str) {
        let path = Path::new(p);
        if !path.exists() {
            eprintln!("[import] le fichier n'existe pas: {p}");
            continue;
        }
        let ext = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
        match ext.as_str() {
            "paraconf" => {
                let c: Value = fs::read(path).ok().and_then(|b| serde_json::from_slice(&b).ok()).ok_or_else(|| ApiError::internal("fichier .paraconf illisible"))?;
                let mut body = json!({
                    "name": str_or(&c, "name", "Profil importé"),
                    "minecraftVersion": str_or(&c, "minecraftVersion", "1.20.4"),
                    "profileTypeId": str_or(&c, "profileTypeId", "vanilla"),
                    "graphicsModeId": str_or(&c, "graphicsModeId", "fast"),
                    "ramMb": c["ramMb"].as_u64().filter(|r| *r > 0).unwrap_or(4096),
                    "resolution": str_or(&c, "resolution", "1920x1080"),
                });
                if let Some(o) = c["optionsTxtPath"].as_str() {
                    body["optionsTxtPath"] = json!(o);
                }
                profiles::create_raw(body)?;
            }
            "lcpack" => {
                import_lunar(path).await?;
            }
            "mrpack" | "zip" => {
                let (_, warnings) = import_archive(path).await?;
                for w in warnings {
                    eprintln!("[import] {p}: {w}");
                }
            }
            _ if path.is_dir() => {
                let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
                new_profile(&name, "1.20.4", "vanilla", "fast", Some(&path.join("options.txt")))?;
            }
            _ => {}
        }
    }
    Ok(json!({ "success": true }))
}

pub async fn import_archive_route(body: &Value) -> Result<Value, ApiError> {
    let path = body["archivePath"].as_str().filter(|s| !s.is_empty()).ok_or_else(|| ApiError::bad_request("archivePath is required"))?;
    let (profile, warnings) = import_archive(Path::new(path)).await?;
    Ok(with_warnings(profile, warnings))
}

/// Télécharge dans un fichier temporaire (256 Mo max) puis importe.
pub async fn import_url(body: &Value) -> Result<Value, ApiError> {
    let url = body["url"].as_str().and_then(|u| url::Url::parse(u).ok()).ok_or_else(|| ApiError::bad_request("Lien invalide"))?;
    if url.scheme() != "https" {
        return Err(ApiError::bad_request("Seuls les liens https sont acceptes"));
    }
    let file = std::env::temp_dir().join(format!("paranoia-{}.mrpack", uuid::Uuid::new_v4()));
    let result = async {
        let resp = net::http().get(url.as_str()).timeout(Duration::from_secs(60)).send().await.map_err(|e| ApiError::new(502, e.to_string()))?;
        let mut resp = resp.error_for_status().map_err(|e| ApiError::new(502, e.to_string()))?;
        if resp.content_length().is_some_and(|l| l > MAX_URL_BYTES) {
            return Err(ApiError::new(413, "Archive trop lourde (256 Mo maximum)."));
        }
        let mut data = Vec::new();
        while let Some(chunk) = resp.chunk().await.map_err(|e| ApiError::new(502, e.to_string()))? {
            data.extend_from_slice(&chunk);
            if data.len() as u64 > MAX_URL_BYTES {
                return Err(ApiError::new(413, "Archive trop lourde (256 Mo maximum)."));
            }
        }
        fs::write(&file, data).map_err(|e| ApiError::internal(e.to_string()))?;
        let (profile, warnings) = import_archive(&file).await?;
        Ok(with_warnings(profile, warnings))
    }
    .await;
    let _ = fs::remove_file(&file);
    result
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
struct SourceInfo {
    #[serde(skip_serializing_if = "Option::is_none")]
    name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    minecraft_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    profile_type_id: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    unsupported_loader: Option<&'static str>,
}

fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

/// Ce qu'on sait d'une instance d'un autre launcher (Prism/MultiMC ou CurseForge) à partir de son options.txt.
fn inspect_source(options: &Path) -> SourceInfo {
    let game_dir = options.parent().unwrap_or(Path::new(""));
    for dir in [Some(game_dir), game_dir.parent()].into_iter().flatten() {
        if let Some(pack) = read_json(&dir.join("mmc-pack.json")) {
            let mut info = SourceInfo::default();
            for c in pack["components"].as_array().into_iter().flatten() {
                match c["uid"].as_str().unwrap_or("") {
                    "net.minecraft" => {
                        if let Some(v) = c["version"].as_str() {
                            info.minecraft_version = Some(v.into());
                        }
                    }
                    "net.fabricmc.fabric-loader" => info.profile_type_id = Some("fabric"),
                    "org.quiltmc.quilt-loader" => info.unsupported_loader = Some("quilt"),
                    "net.minecraftforge" => info.unsupported_loader = Some("forge"),
                    "net.neoforged" => info.unsupported_loader = Some("neoforge"),
                    _ => {}
                }
            }
            if let Some(name) = fs::read_to_string(dir.join("instance.cfg")).ok().and_then(|t| cfg_name(&t)) {
                info.name = Some(name);
            }
            return info;
        }
        if let Some(curse) = read_json(&dir.join("minecraftinstance.json")) {
            let loader = curse["baseModLoader"]["name"].as_str().unwrap_or("").to_lowercase();
            let (kind, bad) = match () {
                _ if loader.starts_with("fabric") => (Some("fabric"), None),
                _ if loader.starts_with("forge") => (None, Some("forge")),
                _ if loader.starts_with("neoforge") => (None, Some("neoforge")),
                _ if loader.starts_with("quilt") => (None, Some("quilt")),
                _ => (None, None),
            };
            return SourceInfo {
                name: curse["name"].as_str().map(String::from),
                minecraft_version: curse["baseModLoader"]["minecraftVersion"].as_str().or(curse["gameVersion"].as_str()).map(String::from),
                profile_type_id: kind,
                unsupported_loader: bad,
            };
        }
    }
    SourceInfo::default()
}

pub fn inspect_sources(body: &Value) -> Result<Value, ApiError> {
    let paths: Vec<String> = serde_json::from_value(body["paths"].clone()).map_err(|_| ApiError::bad_request("paths invalide"))?;
    if paths.len() > 300 || paths.iter().any(|p| p.len() > 1024) {
        return Err(ApiError::bad_request("paths invalide"));
    }
    let out: Vec<Value> = paths
        .iter()
        .map(Path::new)
        .filter(|p| p.file_name().is_some_and(|n| n == "options.txt") && p.exists())
        .map(|p| {
            let mod_count = fs::read_dir(p.parent().unwrap_or(Path::new("")).join("mods"))
                .into_iter()
                .flatten()
                .flatten()
                .filter(|e| e.file_name().to_string_lossy().to_lowercase().ends_with(".jar"))
                .count();
            let mut v = serde_json::to_value(inspect_source(p)).unwrap_or_default();
            v["optionsPath"] = json!(p.to_string_lossy());
            v["modCount"] = json!(mod_count);
            v
        })
        .collect();
    Ok(Value::Array(out))
}

/// Nouvelle instance à partir d'une instance d'un autre launcher : profil détecté, fichiers copiés sans rien écraser.
pub fn migrate(body: Value) -> Result<Value, ApiError> {
    let options = body["optionsTxtPath"].as_str().filter(|s| !s.is_empty()).map(PathBuf::from).ok_or_else(|| ApiError::bad_request("optionsTxtPath is required for migration"))?;
    let detected = inspect_source(&options);
    let mut input = body.clone();
    if let Some(n) = &detected.name {
        input["name"] = json!(n.chars().take(64).collect::<String>());
    }
    if let Some(v) = &detected.minecraft_version {
        input["minecraftVersion"] = json!(v);
    }
    if let Some(k) = detected.profile_type_id {
        input["profileTypeId"] = json!(k);
    }
    let profile = profiles::create_raw(input)?;
    let dir = instance::ensure_layout(&profile.id)?;
    if let Some(source) = options.parent() {
        if let Err(e) = instance::copy_tree(source, &dir, false) {
            eprintln!("[import] copie de l'instance incomplète: {e}");
        }
    }
    instance::prepare_with(&profile, profile.profile_type_id == "fabric", false)?;
    let warnings: Vec<String> = detected
        .unsupported_loader
        .map(|l| format!("Le loader {l} n'est pas gere: les mods de cette instance ne chargeront pas."))
        .into_iter()
        .collect();
    Ok(with_warnings(profile, warnings))
}

const MAX_OPTIONS_BYTES: u64 = 1024 * 1024;

fn keybind_lines(text: &str) -> Vec<(String, String)> {
    let mut keys: Vec<(String, String)> = Vec::new();
    for line in text.split('\n').map(|l| l.strip_suffix('\r').unwrap_or(l)) {
        let Some(sep) = line.find(':').filter(|&i| i > 0) else { continue };
        let (key, value) = (&line[..sep], line[sep + 1..].trim());
        if !key.starts_with("key_") {
            continue;
        }
        match keys.iter_mut().find(|(k, _)| k == key) {
            Some(slot) => slot.1 = value.into(),
            None => keys.push((key.into(), value.into())),
        }
    }
    keys
}

/// « legacy » (codes numériques, avant 1.13) ou « modern » (`key.keyboard.x`).
fn style_of(keys: &[(String, String)]) -> Option<&'static str> {
    keys.iter().find_map(|(_, v)| {
        let digits = v.strip_prefix('-').unwrap_or(v);
        if !digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit()) {
            Some("legacy")
        } else if v.starts_with("key.") {
            Some("modern")
        } else {
            None
        }
    })
}

pub fn import_keybinds(profile_id: &str, body: &Value) -> Result<Value, ApiError> {
    let profile = profiles::get(profile_id).ok_or_else(|| ApiError::new(404, "Profil introuvable"))?;
    let source = match (body["sourceProfileId"].as_str().filter(|s| !s.is_empty()), body["sourceOptionsPath"].as_str().filter(|s| !s.is_empty())) {
        (Some(id), _) => paths::instance_dir(id)?.join("options.txt"),
        (None, Some(p)) => PathBuf::from(p),
        (None, None) => return Err(ApiError::bad_request("sourceProfileId ou sourceOptionsPath requis")),
    };
    if source.file_name().is_none_or(|n| n != "options.txt") || !source.exists() {
        return Err(unprocessable("options.txt introuvable pour l'instance source."));
    }
    let meta = fs::metadata(&source).map_err(|e| ApiError::internal(e.to_string()))?;
    if !meta.is_file() || meta.len() > MAX_OPTIONS_BYTES {
        return Err(unprocessable("Ce fichier n'est pas un options.txt valide."));
    }
    let source_text = fs::read_to_string(&source).map_err(|_| unprocessable("Ce fichier n'est pas un options.txt valide."))?;
    let keys = keybind_lines(&source_text);
    if keys.is_empty() {
        return Err(unprocessable("Aucune touche personnalisee dans cette instance: lance-la une fois pour que le jeu les ecrive."));
    }
    let game_dir = paths::instance_dir(&profile.id)?;
    let target = game_dir.join("options.txt");
    let version_line = source_text.split('\n').map(|l| l.strip_suffix('\r').unwrap_or(l)).find(|l| l.starts_with("version:"));
    let existing = match fs::read_to_string(&target) {
        Ok(t) => t,
        Err(_) => version_line.map(|v| format!("{v}\n")).unwrap_or_default(),
    };
    let target_style = if existing.is_empty() { None } else { style_of(&keybind_lines(&existing)) };
    if let (Some(s), Some(t)) = (style_of(&keys), target_style) {
        if s != t {
            return Err(unprocessable(
                "Les deux instances ne sont pas de la meme epoque: les touches d'avant la 1.13 ne se lisent pas dans les versions recentes, et inversement.",
            ));
        }
    }
    let (mut content, mut applied, mut unchanged) = (existing, 0, 0);
    for (key, value) in &keys {
        let wanted = format!("{key}:{value}");
        if content.split('\n').any(|l| l.trim_end() == wanted) {
            unchanged += 1;
            continue;
        }
        content = set_option(&content, key, value);
        applied += 1;
    }
    fs::create_dir_all(&game_dir).and_then(|_| fs::write(&target, content)).map_err(|e| ApiError::internal(e.to_string()))?;
    Ok(json!({ "applied": applied, "unchanged": unchanged }))
}

/// Modpack Modrinth : dernière version (ou celle demandée) au format .mrpack, vérifiée en SHA-512 puis importée.
pub async fn install_modpack(body: &Value) -> Result<Value, ApiError> {
    let project = body["projectId"].as_str().filter(|s| !s.is_empty()).ok_or_else(|| ApiError::bad_request("projectId requis"))?;
    let game_version = body["gameVersion"].as_str().filter(|s| s.len() <= 32);
    let wanted = body["versionId"].as_str();
    let mut versions = mods::list_project_versions(project, game_version, None).await?;
    if versions.is_empty() && game_version.is_some() {
        versions = mods::list_project_versions(project, None, None).await?;
    }
    let version: ModVersion = match wanted {
        Some(id) => versions.into_iter().find(|v| v.version_id == id),
        None => versions.into_iter().next(),
    }
    .ok_or_else(|| unprocessable("Aucune version telechargeable pour ce modpack."))?;
    if !version.file_name.to_lowercase().ends_with(".mrpack") {
        return Err(unprocessable("Ce modpack n'est pas distribue au format .mrpack."));
    }
    let dir = std::env::temp_dir().join(format!("paranoia-modpack-{}", uuid::Uuid::new_v4()));
    let result = async {
        fs::create_dir_all(&dir).map_err(|e| ApiError::internal(e.to_string()))?;
        let name = mods::download_version_to(&dir, &version).await?;
        let (mut profile, warnings) = import_archive(&dir.join(name)).await?;
        if let Some(n) = body["name"].as_str().filter(|n| !n.is_empty() && n.chars().count() <= 80) {
            let short: String = n.chars().take(64).collect();
            profile = profiles::update(&profile.id, json!({ "name": short }))?;
        }
        Ok(with_warnings(profile, warnings))
    }
    .await;
    let _ = fs::remove_dir_all(&dir);
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keybind_parsing_and_style() {
        let k = keybind_lines("version:3700\r\nkey_key.jump:key.keyboard.space\r\nkey_key.jump:key.keyboard.j\nfov:0.5\n");
        assert_eq!(k, vec![("key_key.jump".to_string(), "key.keyboard.j".to_string())]);
        assert_eq!(style_of(&k), Some("modern"));
        assert_eq!(style_of(&keybind_lines("key_key.jump:57\n")), Some("legacy"));
    }

    #[test]
    fn suspicious_zip_paths_are_skipped() {
        use std::io::Write;
        let mut w = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        let o = zip::write::SimpleFileOptions::default();
        for name in ["overrides/config/a.txt", "overrides/../evil.txt", "overrides/C:evil.txt"] {
            w.start_file(name, o).unwrap();
            w.write_all(b"x").unwrap();
        }
        let mut zip = zip::ZipArchive::new(std::io::Cursor::new(w.finish().unwrap().into_inner())).unwrap();
        let dest = std::env::temp_dir().join(format!("paranoia-zip-{}", uuid::Uuid::new_v4()));
        let mut warnings = Vec::new();
        // « C:evil.txt » ne désigne un lecteur que sous Windows : ailleurs c'est un nom de fichier sans danger.
        let skipped = if cfg!(windows) { 2 } else { 1 };
        assert_eq!(extract_prefix(&mut zip, "overrides/", &dest, &mut warnings), 3 - skipped);
        assert_eq!(warnings.len(), skipped, "{warnings:?}");
        assert!(!dest.parent().unwrap().join("evil.txt").exists());
        assert!(dest.join("config/a.txt").exists());
        let _ = fs::remove_dir_all(&dest);
    }

    #[test]
    fn instance_cfg_name() {
        assert_eq!(cfg_name("InstanceType=OneSix\nname= Mon pack \n").as_deref(), Some("Mon pack"));
    }

    /// Réseau + dossier jetable : `APPDATA=<vide> PARANOIA_MODPACK=<projet> cargo test -- --ignored real_modpack --nocapture`
    #[test]
    #[ignore]
    fn real_modpack_install() {
        assert!(!paths::data_dir().to_string_lossy().contains("Roaming"), "APPDATA doit pointer vers un dossier jetable");
        let project = std::env::var("PARANOIA_MODPACK").unwrap();
        let out = tauri::async_runtime::block_on(install_modpack(&json!({ "projectId": project, "gameVersion": "1.21.1", "name": "Test pack" })))
            .map_err(|e| e.message)
            .unwrap();
        let mods = fs::read_dir(paths::instance_dir(out["id"].as_str().unwrap()).unwrap().join("mods")).unwrap().count();
        println!("profil {} « {} » mc {} : {mods} mods, avertissements {}", out["id"], out["name"], out["minecraftVersion"], out["warnings"]);
        assert!(mods > 0 && out["warnings"].as_array().unwrap().is_empty());
    }
}
