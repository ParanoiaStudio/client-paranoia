//! Dossiers de données : même emplacement que le backend Node, pour relire les données existantes.

use super::ApiError;
use std::env;
use std::path::PathBuf;

fn home() -> PathBuf {
    env::var_os("USERPROFILE")
        .or_else(|| env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_default()
}

#[cfg(test)]
thread_local! {
    // Les tests qui écrivent pointent ici : jamais vers les vraies données du joueur.
    pub static TEST_DATA_DIR: std::cell::RefCell<Option<PathBuf>> = const { std::cell::RefCell::new(None) };
}

pub fn data_dir() -> PathBuf {
    #[cfg(test)]
    if let Some(dir) = TEST_DATA_DIR.with(|d| d.borrow().clone()) {
        return dir;
    }
    if cfg!(target_os = "windows") {
        env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| home().join("AppData").join("Roaming"))
            .join(".paranoia-client")
    } else if cfg!(target_os = "macos") {
        home().join("Library").join("Application Support").join("paranoia-client")
    } else {
        env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home().join(".local").join("share"))
            .join("paranoia-client")
    }
}

pub fn valid_id(id: &str) -> bool {
    // "." et ".." passent la liste de caractères mais sortiraient du dossier instances
    !id.is_empty()
        && id != "."
        && id != ".."
        && id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

pub fn instance_dir(profile_id: &str) -> Result<PathBuf, ApiError> {
    if !valid_id(profile_id) {
        return Err(ApiError::bad_request(format!("Identifiant de profil invalide: {profile_id}")));
    }
    Ok(data_dir().join("instances").join(profile_id))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids() {
        assert!(valid_id("pvp-1.21.11_a"));
        for bad in ["", ".", "..", "a/b", "a\\b", "é"] {
            assert!(!valid_id(bad), "{bad}");
        }
        assert!(instance_dir("..").is_err());
    }
}
