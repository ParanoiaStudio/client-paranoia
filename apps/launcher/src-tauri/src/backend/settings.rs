//! Réglages du launcher (`settings.json`), mêmes champs, bornes et valeurs par défaut que le schéma zod Node.

use super::{paths, store, ApiError};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    Fr,
    En,
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Auto,
    Nocturne,
    Halloween,
}

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
#[serde(rename_all = "camelCase", default)]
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
    pub language: Language,
    pub theme: Theme,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            ram_min_mb: 2048,
            ram_max_mb: 4096,
            java_path: String::new(),
            jvm_args: String::new(),
            width: 1280,
            height: 720,
            fullscreen: false,
            keep_launcher_open: false,
            auto_connect: true,
            language: Language::Fr,
            theme: Theme::Auto,
        }
    }
}

/// Arguments JVM que d'anciennes versions écrivaient par défaut ; relus comme « aucun ».
const OLD_DEFAULTS: [&str; 2] = [
    "-XX:+UseG1GC",
    "-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:+DisableExplicitGC -XX:+PerfDisableSharedMem -XX:MaxGCPauseMillis=50 -XX:G1HeapRegionSize=8M",
];

fn is_old_default(args: &str) -> bool {
    let normalized = args.split_whitespace().collect::<Vec<_>>().join(" ");
    OLD_DEFAULTS.contains(&normalized.as_str())
}

impl Settings {
    fn validate(&self) -> Result<(), String> {
        let range = |name: &str, v: u32, min: u32, max: u32| {
            if (min..=max).contains(&v) { Ok(()) } else { Err(format!("{name} doit être entre {min} et {max}")) }
        };
        range("ramMinMb", self.ram_min_mb, 512, 65536)?;
        range("ramMaxMb", self.ram_max_mb, 512, 65536)?;
        range("width", self.width, 320, 7680)?;
        range("height", self.height, 240, 4320)?;
        if self.java_path.chars().count() > 512 {
            return Err("javaPath dépasse 512 caractères".into());
        }
        if self.jvm_args.chars().count() > 1024 {
            return Err("jvmArgs dépasse 1024 caractères".into());
        }
        Ok(())
    }
}

fn file() -> PathBuf {
    paths::data_dir().join("settings.json")
}

fn load(path: &Path) -> Settings {
    let mut settings = store::read::<Settings>(path)
        .filter(|s| s.validate().is_ok())
        .unwrap_or_default();
    if is_old_default(&settings.jvm_args) {
        settings.jvm_args.clear();
    }
    settings
}

fn save(path: &Path, body: Value) -> Result<Settings, ApiError> {
    let mut settings: Settings =
        serde_json::from_value(body).map_err(|e| ApiError::bad_request(format!("réglages invalides: {e}")))?;
    settings.validate().map_err(ApiError::bad_request)?;
    settings.ram_max_mb = settings.ram_max_mb.max(settings.ram_min_mb);
    store::write(path, &settings).map_err(|e| ApiError::internal(format!("écriture des réglages: {e}")))?;
    Ok(settings)
}

pub fn read() -> Settings {
    load(&file())
}

pub fn write(body: Value) -> Result<Settings, ApiError> {
    save(&file(), body)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn tmp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("paranoia-test-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir.join("settings.json")
    }

    #[test]
    fn missing_or_invalid_file_gives_defaults() {
        let path = tmp("invalid");
        assert_eq!(load(&path), Settings::default());
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, r#"{"ramMinMb": 10}"#).unwrap();
        assert_eq!(load(&path), Settings::default());
    }

    #[test]
    fn save_fills_defaults_clamps_ram_and_round_trips() {
        let path = tmp("save");
        let saved = save(&path, json!({"ramMinMb": 6000, "ramMaxMb": 4000, "theme": "halloween", "extra": 1})).unwrap();
        assert_eq!(saved.ram_max_mb, 6000);
        assert_eq!(saved.width, 1280);
        assert_eq!(saved.theme, Theme::Halloween);
        assert_eq!(load(&path), saved);
    }

    #[test]
    fn save_rejects_out_of_range_and_bad_enum() {
        let path = tmp("reject");
        assert_eq!(save(&path, json!({"width": 100})).unwrap_err().status, 400);
        assert_eq!(save(&path, json!({"language": "de"})).unwrap_err().status, 400);
        assert_eq!(save(&path, json!({"ramMinMb": 2048.5})).unwrap_err().status, 400);
    }

    #[test]
    fn old_default_jvm_args_are_dropped() {
        let path = tmp("old");
        save(&path, json!({"jvmArgs": "  -XX:+UseG1GC  "})).unwrap();
        assert_eq!(load(&path).jvm_args, "");
    }
}
