//! Analyse des mods d'une instance (doublons, mauvaise version de Minecraft/Fabric, dépendances manquantes ou
//! incompatibles) avec des corrections proposées, et application de ces corrections.

use super::fabric_version::{compare, describe, satisfies};
use super::mods::{self, ContentType, ModVersion};
use super::{catalog, paths, profiles, ApiError};
use crate::launch::net::{self, Algo};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::io::{Cursor, Read, Seek};
use std::path::Path;

struct ModJson {
    id: String,
    version: String,
    name: String,
    provides: Vec<String>,
    depends: Vec<(String, Value)>,
    breaks: Vec<(String, Value)>,
    conflicts: Vec<(String, Value)>,
}

struct LoadedMod {
    m: ModJson,
    file: String,
    nested: bool,
}

struct TopJar {
    file: String,
    mtime: std::time::SystemTime,
    all: Vec<LoadedMod>,
}

impl TopJar {
    fn m(&self) -> &ModJson {
        &self.all[0].m
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Action {
    Delete { file: String },
    Install {
        #[serde(rename = "versionId")]
        version_id: String,
    },
}

#[derive(Serialize, Clone)]
struct Choice {
    id: String,
    label: String,
    actions: Vec<Action>,
}

#[derive(Serialize)]
struct Issue {
    id: String,
    kind: &'static str,
    blocking: bool,
    title: String,
    explanation: String,
    files: Vec<String>,
    options: Vec<Choice>,
    recommended: Option<String>,
}

fn predicates(v: &Value) -> Vec<(String, Value)> {
    v.as_object()
        .into_iter()
        .flatten()
        .filter(|(_, p)| p.is_string() || p.as_array().is_some_and(|a| a.iter().all(Value::is_string)))
        .map(|(k, p)| (k.clone(), p.clone()))
        .collect()
}

fn parse_mod_json(text: &str) -> Option<(ModJson, Value)> {
    let meta: Value = serde_json::from_str(text)
        .or_else(|_| serde_json::from_str(&text.chars().map(|c| if (c as u32) < 0x20 { ' ' } else { c }).collect::<String>()))
        .ok()?;
    let id = meta["id"].as_str()?.to_string();
    let name = meta["name"].as_str().map(str::trim).filter(|s| !s.is_empty()).map_or_else(|| id.clone(), String::from);
    let m = ModJson {
        version: meta["version"].as_str().unwrap_or("0").into(),
        provides: meta["provides"].as_array().into_iter().flatten().filter_map(|p| p.as_str().map(String::from)).collect(),
        depends: predicates(&meta["depends"]),
        breaks: predicates(&meta["breaks"]),
        conflicts: predicates(&meta["conflicts"]),
        id,
        name,
    };
    Some((m, meta))
}

/// Mod du jar et mods embarqués (jar-in-jar, 3 niveaux au plus).
fn read_jar<R: Read + Seek>(zip: &mut zip::ZipArchive<R>, file: &str, nested: bool, depth: u32) -> Vec<LoadedMod> {
    let mut raw = String::new();
    let Ok(mut entry) = zip.by_name("fabric.mod.json") else { return vec![] };
    if entry.read_to_string(&mut raw).is_err() {
        return vec![];
    }
    drop(entry);
    let Some((m, meta)) = parse_mod_json(&raw) else { return vec![] };
    let mut out = vec![LoadedMod { m, file: file.into(), nested }];
    if depth > 3 {
        return out;
    }
    for j in meta["jars"].as_array().into_iter().flatten() {
        let Some(path) = j["file"].as_str() else { continue };
        let mut bytes = Vec::new();
        let Ok(mut inner) = zip.by_name(path) else { continue };
        if inner.read_to_end(&mut bytes).is_err() {
            continue;
        }
        drop(inner);
        if let Ok(mut z) = zip::ZipArchive::new(Cursor::new(bytes)) {
            out.extend(read_jar(&mut z, file, true, depth + 1));
        }
    }
    out
}

fn scan_jars(mods_dir: &Path) -> Vec<TopJar> {
    let mut jars = Vec::new();
    for e in std::fs::read_dir(mods_dir).into_iter().flatten().flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        if !e.file_type().is_ok_and(|t| t.is_file()) || !name.to_lowercase().ends_with(".jar") {
            continue;
        }
        let Ok(mut zip) = std::fs::File::open(e.path()).map_err(|_| ()).and_then(|f| zip::ZipArchive::new(f).map_err(|_| ())) else { continue };
        let all = read_jar(&mut zip, &name, false, 0);
        if !all.is_empty() {
            let mtime = e.metadata().and_then(|m| m.modified()).unwrap_or(std::time::UNIX_EPOCH);
            jars.push(TopJar { file: name, mtime, all });
        }
    }
    jars
}

/// Version de Fabric Loader de l'instance : celle du catalogue, sinon la plus récente déjà installée pour ce Minecraft.
fn loader_version(mc: &str, wanted: Option<&str>) -> Option<String> {
    if let Some(w) = wanted {
        return Some(w.into());
    }
    let suffix = format!("-{mc}");
    std::fs::read_dir(paths::data_dir().join("versions"))
        .ok()?
        .flatten()
        .filter_map(|e| {
            let n = e.file_name().to_string_lossy().to_string();
            n.strip_prefix("fabric-loader-")?.strip_suffix(&suffix).map(String::from)
        })
        .max_by(|a, b| compare(a, b))
}

fn provided_by_launcher(id: &str, has_fabric_api: bool) -> bool {
    !has_fabric_api && (id == "fabric" || id == "fabric-api" || id.starts_with("fabric-"))
}

struct Modrinth {
    updates: HashMap<String, ModVersion>,
    current: HashMap<String, Value>,
    offline: bool,
}

async fn lookup_modrinth(hashes: Vec<String>, mc: &str) -> Modrinth {
    let mut r = Modrinth { updates: HashMap::new(), current: HashMap::new(), offline: false };
    if hashes.is_empty() {
        return r;
    }
    let update_query = json!({ "hashes": hashes, "algorithm": "sha1", "loaders": ["fabric"], "game_versions": [mc] });
    let current_query = json!({ "hashes": hashes, "algorithm": "sha1" });
    let (updates, current) = tokio::join!(mods::post("/version_files/update", &update_query), mods::post("/version_files", &current_query));
    let (Ok(updates), Ok(current)) = (updates, current) else {
        r.offline = true;
        return r;
    };
    for (hash, raw) in updates.as_object().into_iter().flatten() {
        if let Some(v) = mods::to_version(raw) {
            if current[hash]["id"].as_str() != Some(v.version_id.as_str()) {
                r.updates.insert(hash.clone(), v);
            }
        }
    }
    r.current = current.as_object().cloned().unwrap_or_default().into_iter().collect();
    r
}

fn norm(s: &str) -> String {
    s.to_lowercase().chars().filter(char::is_ascii_alphanumeric).collect()
}

async fn try_project(project_id: &str, wanted: &str, must_match: bool, mc: &str) -> Option<(String, ModVersion)> {
    let project = mods::get_project(project_id).await.ok()?;
    let pid = project["id"].as_str()?;
    if must_match {
        let w = norm(wanted);
        let ok = ["slug", "title", "id"].iter().any(|k| {
            let n = norm(project[*k].as_str().unwrap_or(""));
            n == w || n.contains(&w)
        });
        if !ok {
            return None;
        }
    }
    let params = [("loaders", json!(["fabric"]).to_string()), ("game_versions", json!([mc]).to_string())];
    let versions = mods::get(&format!("/project/{pid}/version"), &params).await.ok()?;
    let v = versions.as_array()?.iter().find_map(mods::to_version)?;
    Some((project["title"].as_str().unwrap_or(wanted).to_string(), v))
}

/// Projet Modrinth qui fournit l'identifiant de mod `id` : par son identifiant, sinon via les dépendances déclarées sur Modrinth.
async fn find_dependency(id: &str, mc: &str, hints: &[String]) -> Option<(String, ModVersion)> {
    if let Some(found) = try_project(id, id, false, mc).await {
        return Some(found);
    }
    for hint in hints {
        if let Some(found) = try_project(hint, id, true, mc).await {
            return Some(found);
        }
    }
    match hints {
        [only] => try_project(only, id, false, mc).await,
        _ => None,
    }
}

fn remove(file: &str) -> Action {
    Action::Delete { file: file.into() }
}

pub async fn analyze(profile_id: &str) -> Result<Value, ApiError> {
    let profile = profiles::get(profile_id).ok_or_else(|| ApiError::new(404, "profile not found"))?;
    let mc = profile.minecraft_version.clone();
    let manifest = catalog::manifest(&mc, &profile.profile_type_id, &profile.graphics_mode_id);
    let loader = loader_version(&mc, manifest["fabricLoaderVersion"].as_str());
    let mods_dir = paths::instance_dir(profile_id)?.join("mods");
    let jars = tokio::task::spawn_blocking({
        let d = mods_dir.clone();
        move || scan_jars(&d)
    })
    .await
    .unwrap_or_default();

    let mut issues: Vec<Issue> = Vec::new();
    let mut groups: Vec<(String, Vec<usize>)> = Vec::new();
    for (i, j) in jars.iter().enumerate() {
        match groups.iter_mut().find(|(id, _)| *id == j.m().id) {
            Some((_, g)) => g.push(i),
            None => groups.push((j.m().id.clone(), vec![i])),
        }
    }
    let mut dropped = HashSet::new();
    for (id, group) in &groups {
        if group.len() < 2 {
            continue;
        }
        let mut sorted: Vec<&TopJar> = group.iter().map(|&i| &jars[i]).collect();
        sorted.sort_by(|a, b| compare(&b.m().version, &a.m().version).then(b.mtime.cmp(&a.mtime)));
        let keep = sorted[0];
        for j in &sorted[1..] {
            dropped.insert(j.file.clone());
        }
        let versions: Vec<&str> = sorted.iter().map(|j| j.m().version.as_str()).collect();
        issues.push(Issue {
            id: format!("duplicate:{id}"),
            kind: "duplicate",
            blocking: false,
            title: format!("{} est installé {} fois", keep.m().name, group.len()),
            explanation: format!(
                "Le dossier mods contient plusieurs versions de {} ({}). Une seule est chargée : les autres ne servent à rien et peuvent prêter à confusion.",
                keep.m().name,
                versions.join(", ")
            ),
            files: sorted.iter().map(|j| j.file.clone()).collect(),
            options: sorted
                .iter()
                .enumerate()
                .map(|(i, j)| Choice {
                    id: format!("keep:{}", j.file),
                    label: format!("Garder la version {}{}", j.m().version, if i == 0 { " (la plus récente)" } else { "" }),
                    actions: sorted.iter().filter(|o| o.file != j.file).map(|o| remove(&o.file)).collect(),
                })
                .collect(),
            recommended: Some(format!("keep:{}", keep.file)),
        });
    }

    let active: Vec<&TopJar> = jars.iter().filter(|j| !dropped.contains(&j.file)).collect();
    let loaded: Vec<&LoadedMod> = active.iter().flat_map(|j| j.all.iter()).collect();
    let mut providers: HashMap<&str, Vec<&LoadedMod>> = HashMap::new();
    for m in &loaded {
        for id in std::iter::once(&m.m.id).chain(&m.m.provides) {
            providers.entry(id.as_str()).or_default().push(m);
        }
    }
    let has_fabric_api = providers.contains_key("fabric-api");
    let mut builtins: HashMap<&str, String> = HashMap::from([("minecraft", mc.clone())]);
    if let Some(l) = &loader {
        builtins.insert("fabricloader", l.clone());
    }

    let mut hashes: HashMap<String, String> = HashMap::new();
    for j in &active {
        if let Ok(h) = net::hash_file(&mods_dir.join(&j.file), Algo::Sha1).await {
            hashes.insert(j.file.clone(), h);
        }
    }
    let modrinth = lookup_modrinth(hashes.values().cloned().collect(), &mc).await;
    let update_of = |file: &str| hashes.get(file).and_then(|h| modrinth.updates.get(h));
    let update_option = |j: &TopJar, why: &str| -> Option<Choice> {
        update_of(&j.file).map(|v| Choice {
            id: format!("update:{}", j.file),
            label: format!("Télécharger {} {} {why}", j.m().name, v.version_number.as_str().unwrap_or("")),
            actions: vec![Action::Install { version_id: v.version_id.clone() }, remove(&j.file)],
        })
    };
    let remove_option = |j: &TopJar| Choice { id: format!("remove:{}", j.file), label: format!("Supprimer {}", j.m().name), actions: vec![remove(&j.file)] };
    let top_of = |m: &LoadedMod| -> &TopJar { active.iter().find(|j| j.file == m.file).copied().expect("mod chargé sans jar") };

    let mut seen = HashSet::new();
    for j in &active {
        let m = j.m();
        for (dep, predicate) in &m.depends {
            if dep == "java" {
                continue;
            }
            let wanted = describe(predicate);
            if let Some(builtin) = builtins.get(dep.as_str()) {
                if satisfies(builtin, predicate) {
                    continue;
                }
                let is_mc = dep == "minecraft";
                let update = update_option(j, &if is_mc { format!("(pour Minecraft {mc})") } else { "(compatible)".into() });
                let alternative = loaded
                    .iter()
                    .find(|o| o.m.id == m.id && o.file != j.file && satisfies(builtin, o.m.depends.iter().find(|(k, _)| k == dep).map_or(&json!("*"), |(_, p)| p)));
                let alt_note = alternative.map_or(String::new(), |a| {
                    let inside = if a.nested { format!(", incluse dans {}", top_of(a).m().name) } else { String::new() };
                    format!(" Une version compatible ({}{inside}) sera utilisée à la place : ce fichier ne sert à rien.", a.m.version)
                });
                let options = if alternative.is_some() { vec![remove_option(j)] } else { update.iter().cloned().chain([remove_option(j)]).collect() };
                issues.push(Issue {
                    id: format!("{}:{}", if is_mc { "mc" } else { "loader" }, j.file),
                    kind: if is_mc { "wrong_minecraft" } else { "wrong_loader" },
                    blocking: alternative.is_none(),
                    title: if is_mc { format!("{} n'est pas fait pour Minecraft {mc}", m.name) } else { format!("{} demande une autre version de Fabric", m.name) },
                    explanation: if is_mc {
                        format!("Ce fichier de {} (version {}) est prévu pour Minecraft {wanted}, alors que cette instance est en {mc}.{alt_note}", m.name, m.version)
                    } else {
                        format!("{} demande Fabric Loader {wanted}, l'instance utilise {builtin}.{alt_note}", m.name)
                    },
                    files: vec![j.file.clone()],
                    options,
                    recommended: Some(match (alternative, &update) {
                        (None, Some(u)) => u.id.clone(),
                        _ => format!("remove:{}", j.file),
                    }),
                });
                continue;
            }

            let found = providers.get(dep.as_str()).filter(|f| !f.is_empty());
            let Some(found) = found else {
                if provided_by_launcher(dep, has_fabric_api) {
                    continue;
                }
                let key = format!("missing:{dep}");
                if let Some(existing) = issues.iter_mut().find(|i| i.id == key) {
                    existing.files.push(j.file.clone());
                    existing.options.push(remove_option(j));
                    existing.explanation = existing.explanation.replacen(" a besoin ", &format!(" et {} ont besoin ", m.name), 1);
                    continue;
                }
                let hints: Vec<String> = hashes
                    .get(&j.file)
                    .and_then(|h| modrinth.current.get(h))
                    .and_then(|c| c["dependencies"].as_array().cloned())
                    .unwrap_or_default()
                    .iter()
                    .filter(|d| d["dependency_type"] == "required")
                    .filter_map(|d| d["project_id"].as_str().map(String::from))
                    .collect();
                let dl = if modrinth.offline { None } else { find_dependency(dep, &mc, &hints).await };
                let title = dl.as_ref().map_or(dep.as_str(), |(t, _)| t.as_str()).to_string();
                let install = dl.as_ref().map(|(t, v)| Choice {
                    id: format!("install:{dep}"),
                    label: format!("Installer {t} {}", v.version_number.as_str().unwrap_or("")),
                    actions: vec![Action::Install { version_id: v.version_id.clone() }],
                });
                let note = match (&dl, modrinth.offline) {
                    (Some(_), _) => "",
                    (None, true) => " Modrinth est injoignable : impossible de le chercher pour l'instant.",
                    (None, false) => " Il n'a pas été trouvé sur Modrinth pour cette version.",
                };
                issues.push(Issue {
                    id: key,
                    kind: "missing_dependency",
                    blocking: true,
                    title: format!("Il manque {title}"),
                    explanation: format!("{} a besoin de « {title} » ({wanted}) pour fonctionner, et il n'est pas installé.{note}", m.name),
                    files: vec![j.file.clone()],
                    recommended: Some(install.as_ref().map_or_else(|| format!("remove:{}", j.file), |c| c.id.clone())),
                    options: install.into_iter().chain([remove_option(j)]).collect(),
                });
                continue;
            };

            if found.iter().any(|p| satisfies(&p.m.version, predicate)) {
                continue;
            }
            let provider = found[0];
            let provider_jar = top_of(provider);
            let key = format!("depver:{}:{dep}", j.file);
            if !seen.insert(key.clone()) {
                continue;
            }
            let mut options = Vec::new();
            if !provider.nested {
                options.extend(update_option(provider_jar, &format!("(dernière version pour Minecraft {mc})")));
            }
            options.extend(update_option(j, &format!("(dernière version pour Minecraft {mc})")));
            options.push(remove_option(j));
            let inside = if provider.nested { format!(" (incluse dans {})", provider_jar.m().name) } else { String::new() };
            issues.push(Issue {
                id: key,
                kind: "wrong_dependency_version",
                blocking: true,
                title: format!("{} demande une autre version de {}", m.name, provider.m.name),
                explanation: format!("{} a besoin de {} {wanted}, mais la version installée est {}{inside}.", m.name, provider.m.name, provider.m.version),
                files: vec![j.file.clone(), provider_jar.file.clone()],
                recommended: options.first().map(|o| o.id.clone()),
                options,
            });
        }

        for (list, blocking) in [(&m.breaks, true), (&m.conflicts, false)] {
            for (other, predicate) in list {
                for p in providers.get(other.as_str()).into_iter().flatten() {
                    let pj = top_of(p);
                    if pj.file == j.file || !satisfies(&p.m.version, predicate) {
                        continue;
                    }
                    let mut pair = [j.file.clone(), pj.file.clone()];
                    pair.sort();
                    let pair = pair.join("|");
                    if !seen.insert(format!("pair:{pair}")) {
                        continue;
                    }
                    let inside = if p.nested { format!(" (inclus dans {})", pj.m().name) } else { String::new() };
                    issues.push(Issue {
                        id: format!("incompatible:{pair}"),
                        kind: "incompatible",
                        blocking,
                        title: format!("{} et {} ne vont pas ensemble", m.name, pj.m().name),
                        explanation: if blocking {
                            format!("{} indique qu'il ne fonctionne pas avec {}{inside}. Il faut en supprimer un des deux.", m.name, pj.m().name)
                        } else {
                            format!("{} signale des problèmes connus avec {}. Le jeu peut démarrer, mais mieux vaut n'en garder qu'un.", m.name, pj.m().name)
                        },
                        files: vec![j.file.clone(), pj.file.clone()],
                        options: vec![remove_option(j), remove_option(pj)],
                        recommended: None,
                    });
                }
            }
        }
    }
    Ok(json!({ "minecraftVersion": mc, "loaderVersion": loader, "modCount": active.len(), "issues": issues }))
}

#[derive(Deserialize)]
pub struct FixGroup {
    label: String,
    actions: Vec<Action>,
}

fn valid(groups: &[FixGroup]) -> bool {
    groups.len() <= 100
        && groups.iter().all(|g| {
            g.label.chars().count() <= 300
                && g.actions.len() <= 50
                && g.actions.iter().all(|a| match a {
                    Action::Delete { file } => (1..=255).contains(&file.len()),
                    Action::Install { version_id } => (1..=64).contains(&version_id.len()) && version_id.chars().all(|c| c.is_ascii_alphanumeric()),
                })
        })
}

/// Applique chaque groupe d'actions (installations d'abord, puis suppressions) ; un groupe en échec n'arrête pas les autres.
pub async fn apply_fixes(profile_id: &str, body: &Value) -> Result<Value, ApiError> {
    if profiles::get(profile_id).is_none() {
        return Err(ApiError::new(404, "profile not found"));
    }
    let groups: Vec<FixGroup> = serde_json::from_value(body["groups"].clone()).map_err(|e| ApiError::bad_request(e.to_string()))?;
    if !valid(&groups) {
        return Err(ApiError::bad_request("corrections invalides"));
    }
    let mods_dir = paths::instance_dir(profile_id)?.join("mods");
    let (mut applied, mut failed) = (0, Vec::new());
    let mut done = HashSet::new();
    for g in &groups {
        let result: Result<(), String> = async {
            for a in &g.actions {
                if let Action::Install { version_id } = a {
                    if done.contains(&format!("i:{version_id}")) {
                        continue;
                    }
                    let file = mods::install_exact(profile_id, version_id).await.map_err(|e| e.message)?;
                    done.insert(format!("d:{file}"));
                    done.insert(format!("i:{version_id}"));
                }
            }
            for a in &g.actions {
                if let Action::Delete { file } = a {
                    if done.contains(&format!("d:{file}")) {
                        continue;
                    }
                    let name = Path::new(file).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
                    if !name.to_lowercase().ends_with(".jar") {
                        return Err(format!("fichier refusé: {name}"));
                    }
                    mods::remove(profile_id, &name, ContentType::Mod).map_err(|e| if e.status == 404 { format!("{name} introuvable") } else { e.message })?;
                    if mods_dir.join(&name).exists() {
                        return Err(format!("{name} n'a pas pu être supprimé (le jeu est-il encore ouvert ?)"));
                    }
                    done.insert(format!("d:{file}"));
                }
            }
            Ok(())
        }
        .await;
        match result {
            Ok(()) => applied += 1,
            Err(error) => failed.push(json!({ "label": g.label, "error": error })),
        }
    }
    Ok(json!({ "applied": applied, "failed": failed }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn jar(mod_json: &str, nested: &[(&str, Vec<u8>)]) -> Vec<u8> {
        let mut w = zip::ZipWriter::new(Cursor::new(Vec::new()));
        let opts = zip::write::SimpleFileOptions::default();
        w.start_file("fabric.mod.json", opts).unwrap();
        w.write_all(mod_json.as_bytes()).unwrap();
        for (name, bytes) in nested {
            w.start_file(*name, opts).unwrap();
            w.write_all(bytes).unwrap();
        }
        w.finish().unwrap().into_inner()
    }

    #[test]
    fn reads_nested_jars_and_tolerates_control_chars() {
        let inner = jar(r#"{"id":"inner","version":"2.0"}"#, &[]);
        let outer = jar("{\"id\":\"outer\",\"name\":\"Outer\tMod\",\"version\":\"1.0\",\"depends\":{\"inner\":\">=2\",\"bad\":3},\"jars\":[{\"file\":\"META-INF/jars/inner.jar\"}]}", &[("META-INF/jars/inner.jar", inner)]);
        let mut z = zip::ZipArchive::new(Cursor::new(outer)).unwrap();
        let mods = read_jar(&mut z, "outer.jar", false, 0);
        assert_eq!(mods.len(), 2);
        assert_eq!(mods[0].m.name, "Outer Mod");
        assert_eq!(mods[0].m.depends.len(), 1);
        assert!(mods[1].nested && mods[1].file == "outer.jar" && mods[1].m.id == "inner");
    }

    #[test]
    fn fix_actions_parse_and_validate() {
        let groups: Vec<FixGroup> = serde_json::from_value(json!([
            { "label": "x", "actions": [{ "type": "delete", "file": "a.jar" }, { "type": "install", "versionId": "AbC123" }] }
        ]))
        .unwrap();
        assert!(valid(&groups));
        let bad: Vec<FixGroup> = serde_json::from_value(json!([{ "label": "x", "actions": [{ "type": "install", "versionId": "../x" }] }])).unwrap();
        assert!(!valid(&bad));
    }

    /// Instances réelles (lecture seule) : `PARANOIA_PROFILES=a,b cargo test -- --ignored dump_real_conflicts --nocapture`
    #[test]
    #[ignore]
    fn dump_real_conflicts() {
        for id in std::env::var("PARANOIA_PROFILES").unwrap_or_default().split(',').filter(|s| !s.is_empty()) {
            let report = tauri::async_runtime::block_on(analyze(id)).map_err(|e| e.message).unwrap();
            println!("REPORT {id} {}", serde_json::to_string(&report).unwrap());
        }
    }
}
