//! Modrinth : recherche, versions, installation vérifiée (SHA-512) avec dépendances requises,
//! et gestion des contenus installés d'une instance (activer, désactiver, supprimer).

use super::{now_iso, paths, profiles, store, ApiError};
use crate::launch::net::{self, Algo};
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::SystemTime;

const API: &str = "https://api.modrinth.com/v2";
const USER_AGENT: &str = "paranoiaSMP/paranoia-client (contact@paranoia.gg)";

fn unavailable(msg: impl Into<String>) -> ApiError {
    ApiError::new(502, msg)
}

pub async fn get(path: &str, params: &[(&str, String)]) -> Result<Value, ApiError> {
    send(net::http().get(format!("{API}{path}")).query(params)).await
}

pub async fn post(path: &str, body: &Value) -> Result<Value, ApiError> {
    send(net::http().post(format!("{API}{path}")).json(body)).await
}

async fn send(req: reqwest::RequestBuilder) -> Result<Value, ApiError> {
    let resp = req
        .header("User-Agent", USER_AGENT)
        .header("Accept", "application/json")
        .timeout(std::time::Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| unavailable(format!("Modrinth est injoignable. Verifie ta connexion internet. ({e})")))?;
    match resp.status().as_u16() {
        200..=299 => resp.json().await.map_err(|e| unavailable(format!("Réponse Modrinth illisible ({e})"))),
        429 => Err(unavailable("Trop de requetes vers Modrinth, reessaie dans une minute.")),
        s => Err(unavailable(format!("Modrinth a repondu {s}."))),
    }
}

fn segment(s: &str) -> String {
    url::form_urlencoded::byte_serialize(s.as_bytes()).collect()
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Dependency {
    project_id: Option<String>,
    version_id: Option<String>,
    required: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ModVersion {
    pub version_id: String,
    name: Value,
    pub version_number: Value,
    game_versions: Value,
    loaders: Value,
    pub file_name: String,
    download_url: String,
    size: u64,
    sha512: String,
    date_published: Value,
    dependencies: Vec<Dependency>,
}

/// Version Modrinth brute vers ModVersion (fichier principal) ; None sans fichier vérifiable.
pub fn to_version(raw: &Value) -> Option<ModVersion> {
    let files = raw["files"].as_array()?;
    let file = files.iter().find(|f| f["primary"] == true).or(files.first())?;
    Some(ModVersion {
        version_id: raw["id"].as_str()?.into(),
        name: raw["name"].clone(),
        version_number: raw["version_number"].clone(),
        game_versions: if raw["game_versions"].is_array() { raw["game_versions"].clone() } else { json!([]) },
        loaders: if raw["loaders"].is_array() { raw["loaders"].clone() } else { json!([]) },
        file_name: file["filename"].as_str()?.into(),
        download_url: file["url"].as_str()?.into(),
        size: file["size"].as_u64().unwrap_or(0),
        sha512: file["hashes"]["sha512"].as_str()?.into(),
        date_published: raw["date_published"].clone(),
        dependencies: raw["dependencies"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|d| Dependency {
                project_id: d["project_id"].as_str().map(String::from),
                version_id: d["version_id"].as_str().map(String::from),
                required: d["dependency_type"] == "required",
            })
            .collect(),
    })
}

pub async fn list_project_versions(project: &str, game_version: Option<&str>, loader: Option<&str>) -> Result<Vec<ModVersion>, ApiError> {
    let mut params = Vec::new();
    if let Some(l) = loader {
        params.push(("loaders", json!([l]).to_string()));
    }
    if let Some(v) = game_version {
        params.push(("game_versions", json!([v]).to_string()));
    }
    let data = get(&format!("/project/{}/version", segment(project)), &params).await?;
    let mut raw: Vec<&Value> = data.as_array().into_iter().flatten().collect();
    // Les dates ISO de Modrinth ont toutes le même format : l'ordre des chaînes est l'ordre chronologique.
    raw.sort_by(|a, b| b["date_published"].as_str().unwrap_or("").cmp(a["date_published"].as_str().unwrap_or("")));
    Ok(raw.into_iter().filter_map(to_version).collect())
}

async fn get_version(id: &str) -> Option<ModVersion> {
    to_version(&get(&format!("/version/{}", segment(id)), &[]).await.ok()?)
}

pub async fn get_project(id: &str) -> Result<Value, ApiError> {
    get(&format!("/project/{}", segment(id)), &[]).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchQuery {
    #[serde(default)]
    query: String,
    game_version: Option<String>,
    loader: Option<String>,
    project_type: Option<String>,
    limit: Option<String>,
    offset: Option<String>,
}

pub async fn search(q: SearchQuery) -> Result<Value, ApiError> {
    let num = |v: &Option<String>, default: u32, min: u32, max: u32, name: &str| match v {
        None => Ok(default),
        Some(s) => s.trim().parse::<u32>().ok().filter(|n| (min..=max).contains(n))
            .ok_or_else(|| ApiError::bad_request(format!("{name} doit être un entier entre {min} et {max}"))),
    };
    let limit = num(&q.limit, 20, 1, 50, "limit")?;
    let offset = num(&q.offset, 0, 0, 1000, "offset")?;
    if q.query.chars().count() > 120 {
        return Err(ApiError::bad_request("query dépasse 120 caractères"));
    }
    let kind = q.project_type.as_deref().unwrap_or("mod");
    if !["mod", "shader", "resourcepack", "datapack", "modpack"].contains(&kind) {
        return Err(ApiError::bad_request(format!("projectType inconnu: {kind}")));
    }
    let mut facets = vec![vec![format!("project_type:{kind}")]];
    if let (true, Some(l)) = (kind == "mod", &q.loader) {
        facets.push(vec![format!("categories:{l}")]);
    }
    if let Some(v) = &q.game_version {
        facets.push(vec![format!("versions:{v}")]);
    }
    let data = get(
        "/search",
        &[
            ("query", q.query),
            ("facets", json!(facets).to_string()),
            ("limit", limit.to_string()),
            ("offset", offset.to_string()),
            ("index", "relevance".into()),
        ],
    )
    .await?;
    let hits: Vec<Value> = data["hits"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|h| {
            json!({
                "projectId": h["project_id"], "slug": h["slug"], "title": h["title"],
                "description": h["description"], "author": h["author"],
                "downloads": h["downloads"].as_u64().unwrap_or(0),
                "iconUrl": h["icon_url"], "categories": if h["categories"].is_array() { h["categories"].clone() } else { json!([]) },
            })
        })
        .collect();
    Ok(json!({ "total": data["total_hits"].as_u64().unwrap_or(0), "hits": hits }))
}

#[derive(Deserialize, Clone, Copy, PartialEq, Debug, Default)]
#[serde(rename_all = "lowercase")]
pub enum ContentType {
    #[default]
    Mod,
    Shader,
    Resourcepack,
    Datapack,
}

impl ContentType {
    pub fn parse(s: Option<&str>) -> Result<Self, ApiError> {
        match s.unwrap_or("mod") {
            "" | "mod" => Ok(Self::Mod),
            "shader" => Ok(Self::Shader),
            "resourcepack" => Ok(Self::Resourcepack),
            "datapack" => Ok(Self::Datapack),
            other => Err(ApiError::bad_request(format!("type inconnu: {other}"))),
        }
    }

    fn dir(self) -> &'static str {
        match self {
            Self::Mod => "mods",
            Self::Shader => "shaderpacks",
            Self::Resourcepack => "resourcepacks",
            Self::Datapack => "datapacks",
        }
    }

    /// Même nom de fichier que le backend Node (`mods-metadata.json`, `shader-metadata.json`…).
    fn metadata_file(self) -> &'static str {
        match self {
            Self::Mod => "mods-metadata.json",
            Self::Shader => "shader-metadata.json",
            Self::Resourcepack => "resourcepack-metadata.json",
            Self::Datapack => "datapack-metadata.json",
        }
    }

    fn accepts(self, name: &str) -> bool {
        let base = name.strip_suffix(".disabled").unwrap_or(name);
        base.ends_with(".jar") || (self != Self::Mod && base.ends_with(".zip"))
    }
}

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase")]
struct Meta {
    #[serde(skip_serializing_if = "Option::is_none")]
    name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    icon_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    project_id: Option<String>,
}

type MetaFile = BTreeMap<String, Meta>;

fn content_dir(profile_id: &str, kind: ContentType) -> Result<PathBuf, ApiError> {
    Ok(paths::instance_dir(profile_id)?.join(kind.dir()))
}

fn load_meta(profile_id: &str, kind: ContentType) -> MetaFile {
    paths::instance_dir(profile_id).ok().and_then(|d| store::read(&d.join(kind.metadata_file()))).unwrap_or_default()
}

fn save_meta(profile_id: &str, kind: ContentType, meta: &MetaFile) {
    if let Ok(dir) = paths::instance_dir(profile_id) {
        let _ = store::write(&dir.join(kind.metadata_file()), meta);
    }
}

/// Nom et icône lus dans le jar (fabric.mod.json / quilt.mod.json, ou pack.png), mis en cache par date de modification.
fn jar_meta(path: &Path, mtime: SystemTime) -> Meta {
    static CACHE: Mutex<Option<HashMap<PathBuf, (SystemTime, Meta)>>> = Mutex::new(None);
    if let Some((t, m)) = CACHE.lock().unwrap().get_or_insert_with(HashMap::new).get(path) {
        if *t == mtime {
            return m.clone();
        }
    }
    let meta = read_jar_meta(path).unwrap_or_default();
    CACHE.lock().unwrap().get_or_insert_with(HashMap::new).insert(path.into(), (mtime, meta.clone()));
    meta
}

fn read_jar_meta(path: &Path) -> Option<Meta> {
    let mut zip = zip::ZipArchive::new(fs::File::open(path).ok()?).ok()?;
    let mut entry_bytes = |name: &str| -> Option<Vec<u8>> {
        let mut e = zip.by_name(name.trim_start_matches('/')).ok()?;
        let mut buf = Vec::new();
        e.read_to_end(&mut buf).ok()?;
        Some(buf)
    };
    let png = |bytes: Vec<u8>| format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes));
    let manifest = entry_bytes("fabric.mod.json").or_else(|| entry_bytes("quilt.mod.json"));
    let Some(manifest) = manifest else {
        return Some(Meta { icon_url: entry_bytes("pack.png").map(png), ..Meta::default() });
    };
    let m: Value = serde_json::from_slice(&manifest).ok()?;
    let name = m["name"].as_str().map(String::from);
    let icon = match &m["icon"] {
        Value::String(s) => Some(s.clone()),
        Value::Object(o) => ["128", "64", "32"].iter().find_map(|k| o.get(*k)).or(o.values().next()).and_then(|v| v.as_str()).map(String::from),
        _ => None,
    };
    Some(Meta { name, icon_url: icon.and_then(|i| entry_bytes(&i)).map(png), project_id: None })
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Installed {
    file_name: String,
    name: Option<String>,
    icon_url: Option<String>,
    size: u64,
    installed_at: String,
    enabled: bool,
    project_id: Option<String>,
}

/// Télécharge (ou garde, si l'empreinte correspond déjà) le fichier d'une version dans `dir`, renvoie son nom.
pub async fn download_version_to(dir: &Path, v: &ModVersion) -> Result<String, ApiError> {
    let name = Path::new(&v.file_name)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .ok_or_else(|| ApiError::bad_request("nom de fichier Modrinth invalide"))?;
    let target = net::safe_join(dir, &name).map_err(ApiError::bad_request)?;
    if !net::file_ok(&target, v.size, Some((Algo::Sha512, &v.sha512))).await {
        net::download(&v.download_url, &target, Some((Algo::Sha512, &v.sha512))).await.map_err(ApiError::internal)?;
    }
    Ok(name)
}

async fn download_installed(profile_id: &str, v: &ModVersion, kind: ContentType) -> Result<Installed, ApiError> {
    let dir = content_dir(profile_id, kind)?;
    let name = download_version_to(&dir, v).await?;
    let size = fs::metadata(dir.join(&name)).map(|m| m.len()).unwrap_or(v.size);
    Ok(Installed { file_name: name, name: None, icon_url: None, size, installed_at: now_iso(), enabled: true, project_id: None })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallRequest {
    pub profile_id: String,
    pub project_id: String,
    pub version_id: String,
    pub game_version: Option<String>,
    pub loader: Option<String>,
    #[serde(default)]
    pub project_type: ContentType,
}

async fn resolve_dependency(dep: &Dependency, game_version: Option<&str>, loader: Option<&str>) -> Option<ModVersion> {
    let project = dep.project_id.as_deref()?;
    if let Some(v) = dep.version_id.as_deref() {
        if let Some(v) = get_version(v).await {
            return Some(v);
        }
    }
    // Repli de plus en plus large : version exacte, puis chargeur seul, puis n'importe quelle version.
    let mut tries = vec![(game_version, loader), (None, loader), (None, None)];
    tries.dedup();
    for (gv, l) in tries {
        if let Ok(v) = list_project_versions(project, gv, l).await {
            if let Some(first) = v.into_iter().next() {
                return Some(first);
            }
        }
    }
    None
}

async fn describe(meta: &mut MetaFile, item: &mut Installed, project_id: &str) {
    if let Ok(p) = get_project(project_id).await {
        let entry = Meta {
            name: p["title"].as_str().map(String::from),
            icon_url: p["icon_url"].as_str().map(String::from),
            project_id: Some(project_id.into()),
        };
        item.name = entry.name.clone();
        item.icon_url = entry.icon_url.clone();
        item.project_id = entry.project_id.clone();
        meta.insert(item.file_name.clone(), entry);
    }
}

pub async fn install(req: InstallRequest) -> Result<Value, ApiError> {
    if profiles::get(&req.profile_id).is_none() {
        return Err(ApiError::new(404, "profile not found"));
    }
    let version = match get_version(&req.version_id).await {
        Some(v) => v,
        None => list_project_versions(&req.project_id, None, None)
            .await?
            .into_iter()
            .find(|v| v.version_id == req.version_id)
            .ok_or_else(|| ApiError::internal("Version introuvable sur Modrinth"))?,
    };
    let kind = req.project_type;
    let mut item = download_installed(&req.profile_id, &version, kind).await?;
    let mut meta = load_meta(&req.profile_id, kind);
    describe(&mut meta, &mut item, &req.project_id).await;

    let mut deps = Vec::new();
    if kind == ContentType::Mod {
        let mut seen = HashSet::from([req.project_id.clone()]);
        let mut queue: VecDeque<Dependency> = version.dependencies.iter().filter(|d| d.required).cloned().collect();
        while let Some(dep) = queue.pop_front() {
            let Some(project) = dep.project_id.clone() else { continue };
            if !seen.insert(project.clone()) {
                continue;
            }
            let Some(resolved) = resolve_dependency(&dep, req.game_version.as_deref(), req.loader.as_deref()).await else { continue };
            match download_installed(&req.profile_id, &resolved, ContentType::Mod).await {
                Ok(mut d) => {
                    describe(&mut meta, &mut d, &project).await;
                    deps.push(d);
                    queue.extend(resolved.dependencies.iter().filter(|d| d.required).cloned());
                }
                Err(e) => eprintln!("[mods] dépendance {project} non installée: {}", e.message()),
            }
        }
    }
    save_meta(&req.profile_id, kind, &meta);
    Ok(json!({ "mod": item, "dependencies": deps }))
}

/// Installe exactement cette version Modrinth dans les mods du profil (sans dépendances), renvoie le nom du fichier.
pub async fn install_exact(profile_id: &str, version_id: &str) -> Result<String, ApiError> {
    let raw = get(&format!("/version/{}", segment(version_id)), &[]).await?;
    let v = to_version(&raw).ok_or_else(|| ApiError::internal("version introuvable sur Modrinth"))?;
    let mut item = download_installed(profile_id, &v, ContentType::Mod).await?;
    let mut meta = load_meta(profile_id, ContentType::Mod);
    if let Some(project) = raw["project_id"].as_str() {
        describe(&mut meta, &mut item, project).await;
    }
    save_meta(profile_id, ContentType::Mod, &meta);
    Ok(item.file_name)
}

fn describe_file(path: &Path, meta: &MetaFile) -> Option<Installed> {
    let name = path.file_name()?.to_string_lossy().to_string();
    let stat = fs::metadata(path).ok()?;
    let mtime = stat.modified().ok()?;
    let base = name.strip_suffix(".disabled").unwrap_or(&name);
    let m = meta.get(&name).or(meta.get(base)).cloned().unwrap_or_else(|| jar_meta(path, mtime));
    Some(Installed {
        installed_at: chrono::DateTime::<chrono::Utc>::from(mtime).to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
        enabled: !name.ends_with(".disabled"),
        file_name: name,
        name: m.name,
        icon_url: m.icon_url,
        size: stat.len(),
        project_id: m.project_id,
    })
}

pub fn list_installed(profile_id: &str, kind: ContentType) -> Result<Vec<Installed>, ApiError> {
    if profiles::get(profile_id).is_none() {
        return Err(ApiError::new(404, "profile not found"));
    }
    let dir = content_dir(profile_id, kind)?;
    let meta = load_meta(profile_id, kind);
    let mut items: Vec<Installed> = fs::read_dir(&dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file()) && kind.accepts(&e.file_name().to_string_lossy()))
        .filter_map(|e| describe_file(&e.path(), &meta))
        .collect();
    let key = |i: &Installed| i.name.clone().unwrap_or_else(|| i.file_name.clone()).to_lowercase();
    items.sort_by_key(key);
    Ok(items)
}

fn file_in(profile_id: &str, kind: ContentType, file_name: &str) -> Result<(PathBuf, String), ApiError> {
    let name = Path::new(file_name).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let path = net::safe_join(&content_dir(profile_id, kind)?, &name).map_err(ApiError::bad_request)?;
    if name.is_empty() || !path.is_file() {
        return Err(ApiError::new(404, "mod not found"));
    }
    Ok((path, name))
}

pub fn toggle(profile_id: &str, file_name: &str, kind: ContentType) -> Result<Installed, ApiError> {
    let (source, name) = file_in(profile_id, kind, file_name)?;
    let new_name = match name.strip_suffix(".disabled") {
        Some(base) => base.to_string(),
        None => format!("{name}.disabled"),
    };
    let target = source.with_file_name(&new_name);
    fs::rename(&source, &target).map_err(|e| ApiError::internal(e.to_string()))?;
    let mut meta = load_meta(profile_id, kind);
    if let Some(m) = meta.remove(&name) {
        meta.insert(new_name.clone(), m);
        save_meta(profile_id, kind, &meta);
    }
    describe_file(&target, &meta).ok_or_else(|| ApiError::internal("fichier introuvable après renommage"))
}

pub fn remove(profile_id: &str, file_name: &str, kind: ContentType) -> Result<(), ApiError> {
    let (path, name) = file_in(profile_id, kind, file_name)?;
    fs::remove_file(path).map_err(|e| ApiError::internal(e.to_string()))?;
    let mut meta = load_meta(profile_id, kind);
    if meta.remove(&name).is_some() {
        save_meta(profile_id, kind, &meta);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_from_raw() {
        let raw = json!({"id": "v1", "name": "N", "version_number": "1.0", "date_published": "2026-01-01T00:00:00Z",
            "files": [{"filename": "a.jar", "url": "https://x/a.jar", "size": 3, "primary": false, "hashes": {"sha512": "s1"}},
                      {"filename": "b.jar", "url": "https://x/b.jar", "size": 4, "primary": true, "hashes": {"sha512": "s2"}}],
            "dependencies": [{"project_id": "p", "dependency_type": "required"}, {"project_id": "q", "dependency_type": "optional"}]});
        let v = to_version(&raw).unwrap();
        assert_eq!((v.file_name.as_str(), v.sha512.as_str(), v.size), ("b.jar", "s2", 4));
        assert!(v.dependencies[0].required && !v.dependencies[1].required);
        assert!(to_version(&json!({"id": "v", "files": [{"filename": "x", "url": "u"}]})).is_none());
    }

    #[test]
    fn content_types() {
        assert!(ContentType::Mod.accepts("a.jar.disabled"));
        assert!(!ContentType::Mod.accepts("a.zip"));
        assert!(ContentType::Shader.accepts("a.zip"));
        assert!(ContentType::parse(Some("plugin")).is_err());
    }
}
