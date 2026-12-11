//! Profils d'instance (`profiles.json`) et routes `/v1/profiles` de base.
//! Les champs inconnus du fichier sont conservés, pour ne rien perdre de ce qu'une autre version a écrit.

use super::{instance, now_iso, paths, store, ApiError};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;
use unicode_normalization::UnicodeNormalization;

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub minecraft_version: String,
    pub profile_type_id: String,
    pub graphics_mode_id: String,
    pub favorite: bool,
    pub ram_mb: u32,
    pub resolution: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub options_txt_path: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_played_at: Option<String>,
    #[serde(flatten)]
    extra: Map<String, Value>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct Input {
    name: Option<String>,
    minecraft_version: Option<String>,
    profile_type_id: Option<String>,
    graphics_mode_id: Option<String>,
    ram_mb: Option<f64>,
    resolution: Option<String>,
    options_txt_path: Option<String>,
}

fn identifier_ok(s: &str) -> bool {
    (1..=64).contains(&s.len()) && paths::valid_id(s)
}

impl Input {
    fn parse(body: Value) -> Result<Self, ApiError> {
        let input: Input = serde_json::from_value(body).map_err(|e| ApiError::bad_request(format!("profil invalide: {e}")))?;
        let len = |s: &Option<String>, min: usize, max: usize| s.as_ref().is_none_or(|s| (min..=max).contains(&s.chars().count()));
        if !len(&input.name, 1, 64) {
            return Err(ApiError::bad_request("name doit faire entre 1 et 64 caractères"));
        }
        if !len(&input.resolution, 3, 32) || !len(&input.options_txt_path, 0, 1024) {
            return Err(ApiError::bad_request("resolution ou optionsTxtPath invalide"));
        }
        for id in [&input.minecraft_version, &input.profile_type_id, &input.graphics_mode_id].into_iter().flatten() {
            if !identifier_ok(id) {
                return Err(ApiError::bad_request(format!("identifiant invalide: {id}")));
            }
        }
        if let Some(ram) = input.ram_mb {
            if ram.fract() != 0.0 || !(1024.0..=65536.0).contains(&ram) {
                return Err(ApiError::bad_request("ramMb doit être un entier entre 1024 et 65536"));
            }
        }
        Ok(input)
    }
}

static LOCK: Mutex<()> = Mutex::new(());

fn file() -> PathBuf {
    paths::data_dir().join("profiles.json")
}

fn read_all() -> Vec<Profile> {
    store::read(&file()).unwrap_or_default()
}

fn write_all(profiles: &[Profile]) -> Result<(), ApiError> {
    store::write(&file(), &profiles).map_err(|e| ApiError::internal(format!("écriture des profils: {e}")))
}

fn not_found() -> ApiError {
    ApiError::new(404, "profile not found")
}

fn slugify(text: &str) -> String {
    let mut slug = String::new();
    for c in text.to_lowercase().nfd().filter(|c| !('\u{300}'..='\u{36f}').contains(c)) {
        let c = if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '-' };
        if !(c == '-' && slug.ends_with('-')) {
            slug.push(c);
        }
    }
    let slug = slug.trim_matches('-');
    if slug.is_empty() { "instance".into() } else { slug.into() }
}

fn unique_id(name: &str, profiles: &[Profile]) -> String {
    let taken: HashSet<&str> = profiles.iter().map(|p| p.id.as_str()).collect();
    let base = slugify(name);
    if !taken.contains(base.as_str()) {
        return base;
    }
    (2..).map(|n| format!("{base}-{n}")).find(|id| !taken.contains(id.as_str())).unwrap()
}

pub fn list() -> Vec<Profile> {
    let mut profiles = read_all();
    profiles.sort_by(|a, b| match (&a.last_played_at, &b.last_played_at) {
        (Some(x), Some(y)) => y.cmp(x),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => b.created_at.cmp(&a.created_at),
    });
    profiles
}

pub fn get(id: &str) -> Option<Profile> {
    read_all().into_iter().find(|p| p.id == id)
}

pub fn mark_played(id: &str) -> Result<(), ApiError> {
    let _guard = LOCK.lock().unwrap();
    let mut profiles = read_all();
    if let Some(p) = profiles.iter_mut().find(|p| p.id == id) {
        p.last_played_at = Some(now_iso());
        write_all(&profiles)?;
    }
    Ok(())
}

pub fn create(body: Value) -> Result<Profile, ApiError> {
    let profile = create_raw(body)?;
    instance::prepare(&profile)?;
    Ok(profile)
}

/// Profil enregistré sans dossier ni installation de mods (imports : le contenu vient de l'archive).
pub fn create_raw(body: Value) -> Result<Profile, ApiError> {
    let input = Input::parse(body)?;
    let (Some(name), Some(mc), Some(kind), Some(gfx)) =
        (input.name, input.minecraft_version, input.profile_type_id, input.graphics_mode_id)
    else {
        return Err(ApiError::bad_request("name, minecraftVersion, profileTypeId et graphicsModeId sont requis"));
    };
    let profile = {
        let _guard = LOCK.lock().unwrap();
        let mut profiles = read_all();
        let now = now_iso();
        let profile = Profile {
            id: unique_id(&name, &profiles),
            name,
            minecraft_version: mc,
            profile_type_id: kind,
            graphics_mode_id: gfx,
            favorite: profiles.is_empty(),
            ram_mb: input.ram_mb.map_or(4096, |r| r as u32),
            resolution: input.resolution.unwrap_or_else(|| "1920x1080".into()),
            options_txt_path: input.options_txt_path,
            created_at: now.clone(),
            updated_at: now,
            last_played_at: None,
            extra: Map::new(),
        };
        profiles.push(profile.clone());
        write_all(&profiles)?;
        profile
    };
    Ok(profile)
}

pub fn update(id: &str, body: Value) -> Result<Profile, ApiError> {
    let input = Input::parse(body)?;
    let version_changed = input.minecraft_version.is_some();
    let profile = {
        let _guard = LOCK.lock().unwrap();
        let mut profiles = read_all();
        let p = profiles.iter_mut().find(|p| p.id == id).ok_or_else(not_found)?;
        if let Some(v) = input.name { p.name = v; }
        if let Some(v) = input.minecraft_version { p.minecraft_version = v; }
        if let Some(v) = input.profile_type_id { p.profile_type_id = v; }
        if let Some(v) = input.graphics_mode_id { p.graphics_mode_id = v; }
        if let Some(v) = input.ram_mb { p.ram_mb = v as u32; }
        if let Some(v) = input.resolution { p.resolution = v; }
        if let Some(v) = input.options_txt_path { p.options_txt_path = Some(v); }
        p.updated_at = now_iso();
        let p = p.clone();
        write_all(&profiles)?;
        p
    };
    if version_changed {
        instance::prepare(&profile)?;
    }
    Ok(profile)
}

pub fn delete(id: &str) -> Result<(), ApiError> {
    let _guard = LOCK.lock().unwrap();
    let mut profiles = read_all();
    let before = profiles.len();
    profiles.retain(|p| p.id != id);
    if profiles.len() == before {
        return Err(not_found());
    }
    if !profiles.iter().any(|p| p.favorite) {
        if let Some(first) = profiles.first_mut() {
            first.favorite = true;
            first.updated_at = now_iso();
        }
    }
    write_all(&profiles)
}

pub fn duplicate(id: &str) -> Result<Profile, ApiError> {
    let copy = {
        let _guard = LOCK.lock().unwrap();
        let mut profiles = read_all();
        let source = profiles.iter().find(|p| p.id == id).ok_or_else(not_found)?;
        let now = now_iso();
        let name = format!("{} (copy)", source.name);
        let copy = Profile {
            id: unique_id(&name, &profiles),
            name,
            favorite: false,
            created_at: now.clone(),
            updated_at: now,
            ..source.clone()
        };
        profiles.push(copy.clone());
        write_all(&profiles)?;
        copy
    };
    let from = paths::instance_dir(id)?;
    if from.exists() {
        if let Err(e) = instance::copy_dir(&from, &paths::instance_dir(&copy.id)?) {
            eprintln!("[profils] copie du dossier de {id} incomplète: {e}");
        }
    }
    instance::prepare(&copy)?;
    Ok(copy)
}

pub fn set_favorite(id: &str) -> Result<Profile, ApiError> {
    let _guard = LOCK.lock().unwrap();
    let mut profiles = read_all();
    if !profiles.iter().any(|p| p.id == id) {
        return Err(not_found());
    }
    let now = now_iso();
    for p in profiles.iter_mut() {
        if p.id == id || p.favorite {
            p.favorite = p.id == id;
            p.updated_at = now.clone();
        }
    }
    write_all(&profiles)?;
    Ok(profiles.into_iter().find(|p| p.id == id).unwrap())
}

pub fn folder(id: &str) -> Result<PathBuf, ApiError> {
    get(id).ok_or_else(not_found)?;
    instance::ensure_layout(id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slugs_match_node() {
        assert_eq!(slugify("Été PvP 1.21!"), "ete-pvp-1-21");
        assert_eq!(slugify("  ---  "), "instance");
        assert_eq!(slugify("a__b--c"), "a__b-c");
    }

    #[test]
    fn unknown_fields_survive_a_round_trip() {
        let raw = r#"{"id":"a","name":"A","minecraftVersion":"1.21.11","profileTypeId":"pvp","graphicsModeId":"perf",
            "favorite":true,"ramMb":4096,"resolution":"1920x1080","createdAt":"x","updatedAt":"x","custom":{"k":1}}"#;
        let p: Profile = serde_json::from_str(raw).unwrap();
        let back = serde_json::to_value(&p).unwrap();
        assert_eq!(back["custom"]["k"], 1);
        assert!(back.get("lastPlayedAt").is_none());
    }

    #[test]
    fn input_validation() {
        assert!(Input::parse(serde_json::json!({"ramMb": 512})).is_err());
        assert!(Input::parse(serde_json::json!({"minecraftVersion": ".."})).is_err());
        assert!(Input::parse(serde_json::json!({"name": ""})).is_err());
        assert!(Input::parse(serde_json::json!({"name": "ok", "ramMb": 8192, "junk": true})).is_ok());
    }
}
