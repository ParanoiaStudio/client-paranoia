//! Données échangées avec le backend (miroir de `packages/contracts`).

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Account {
    pub id: String,
    pub minecraft_uuid: String,
    pub minecraft_username: String,
    pub skin_url: String,
    pub expires_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub minecraft_version: String,
    pub profile_type_id: String,
    pub graphics_mode_id: String,
    pub favorite: bool,
    pub ram_mb: u32,
    pub resolution: String,
    pub created_at: String,
    pub updated_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_played_at: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Definition {
    pub id: String,
    pub label: String,
    pub description: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct EventConfig {
    pub name: String,
    pub mrpack_url: String,
    pub version: String,
    pub description: Option<String>,
    pub mods: Vec<String>,
    pub banner_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct RemoteConfig {
    pub schema_version: String,
    pub release_channel: String,
    pub profile_types: Vec<Definition>,
    pub graphics_modes: Vec<Definition>,
    pub supported_minecraft_versions: Vec<String>,
    pub client_mod_versions: Vec<String>,
    pub latest_snapshot: Option<String>,
    pub event: Option<EventConfig>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct NewsItem {
    pub id: String,
    pub title: String,
    pub excerpt: String,
    pub content_html: String,
    pub image_url: Option<String>,
    pub published_at: String,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub ram_min_mb: u32,
    pub ram_max_mb: u32,
    pub java_path: String,
    pub jvm_args: String,
    pub width: u32,
    pub height: u32,
    pub fullscreen: bool,
    pub keep_launcher_open: bool,
    pub auto_connect: bool,
    pub language: String,
    pub theme: String,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, serde_json::Value>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(default)]
pub struct LaunchStatus {
    pub state: String,
    pub progress: f64,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct ModSearchHit {
    pub project_id: String,
    pub slug: String,
    pub title: String,
    pub description: String,
    pub author: String,
    pub downloads: u64,
    pub icon_url: Option<String>,
    pub categories: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(default)]
pub struct SearchResult {
    pub hits: Vec<ModSearchHit>,
    pub total: u64,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct ModVersion {
    pub version_id: String,
    pub name: String,
    pub version_number: String,
    pub game_versions: Vec<String>,
    pub loaders: Vec<String>,
    pub file_name: String,
    pub download_url: String,
    pub size: u64,
    pub date_published: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct InstalledMod {
    pub file_name: String,
    pub name: Option<String>,
    pub icon_url: Option<String>,
    pub size: u64,
    pub installed_at: String,
    pub enabled: bool,
    pub project_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(default)]
pub struct GalleryImage {
    pub url: String,
    pub featured: bool,
    pub title: Option<String>,
    pub description: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(default)]
pub struct Link {
    pub id: Option<String>,
    pub platform: Option<String>,
    pub url: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(default)]
pub struct License {
    pub id: Option<String>,
    pub name: Option<String>,
    pub url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(default)]
pub struct ModProject {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub description: String,
    pub body: Option<String>,
    pub gallery: Vec<GalleryImage>,
    pub icon_url: Option<String>,
    pub downloads: u64,
    pub author: Option<String>,
    pub categories: Vec<String>,
    pub client_side: Option<String>,
    pub server_side: Option<String>,
    pub source_url: Option<String>,
    pub issues_url: Option<String>,
    pub wiki_url: Option<String>,
    pub discord_url: Option<String>,
    pub donation_urls: Vec<Link>,
    pub license: Option<License>,
    pub published: Option<String>,
    pub updated: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum ConflictAction {
    Delete { file: String },
    Install {
        #[serde(rename = "versionId")]
        version_id: String,
    },
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(default)]
pub struct ConflictOption {
    pub id: String,
    pub label: String,
    pub actions: Vec<ConflictAction>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(default)]
pub struct ConflictIssue {
    pub id: String,
    pub kind: String,
    pub blocking: bool,
    pub title: String,
    pub explanation: String,
    pub files: Vec<String>,
    pub options: Vec<ConflictOption>,
    pub recommended: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct ConflictReport {
    pub minecraft_version: String,
    pub loader_version: Option<String>,
    pub mod_count: u32,
    pub issues: Vec<ConflictIssue>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(default)]
pub struct FixFailure {
    pub label: String,
    pub error: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(default)]
pub struct FixResult {
    pub applied: u32,
    pub failed: Vec<FixFailure>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct LogFile {
    pub file_name: String,
    pub content: String,
    pub lines_count: u64,
    pub source: String,
    pub file_path: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(default)]
pub struct JavaFound {
    pub chemin: String,
    pub major: u32,
    pub version: String,
    pub vendeur: String,
    pub arch: String,
    pub origine: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct SourceInfo {
    pub options_path: String,
    pub mod_count: u32,
    pub name: Option<String>,
    pub minecraft_version: Option<String>,
    pub profile_type_id: Option<String>,
    pub unsupported_loader: Option<String>,
}
