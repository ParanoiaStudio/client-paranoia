//! Comptes enregistrés (`accounts.json`) et compte actif (`active-account.json`), même format que le backend Node,
//! sauf les jetons : ils vont dans le trousseau de l'OS et sont retirés du fichier (migration automatique).
//! Sans trousseau utilisable (Linux sans Secret Service), ils restent dans le fichier comme avant.

use super::microsoft::Tokens;
use crate::backend::{paths, store, ApiError};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub minecraft_uuid: String,
    pub minecraft_username: String,
    #[serde(default)]
    pub skin_url: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub access_token: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub refresh_token: String,
    pub expires_at: String,
    #[serde(flatten)]
    extra: Map<String, Value>,
}

impl Account {
    /// Ce que voit l'interface : tout sauf les jetons, qui restent côté Rust.
    pub fn public(&self) -> Value {
        let mut v = serde_json::to_value(self).unwrap_or_default();
        if let Some(o) = v.as_object_mut() {
            o.remove("accessToken");
            o.remove("refreshToken");
        }
        v
    }

    /// Expiré, à moins de 5 minutes de l'être, sans jeton, ou avec une date illisible.
    pub fn is_expired(&self) -> bool {
        self.access_token.is_empty()
            || chrono::DateTime::parse_from_rfc3339(&self.expires_at)
            .map(|t| t - chrono::Duration::minutes(5) <= chrono::Utc::now())
            .unwrap_or(true)
    }
}

static LOCK: Mutex<()> = Mutex::new(());
static VAULT_DOWN: AtomicBool = AtomicBool::new(false);

mod vault {
    const SERVICE: &str = "paranoia-client";

    fn entry(id: &str, kind: &str) -> Option<keyring::Entry> {
        keyring::Entry::new(SERVICE, &format!("{id}:{kind}")).ok()
    }

    pub fn get(id: &str, kind: &str) -> Option<String> {
        String::from_utf8(entry(id, kind)?.get_secret().ok()?).ok()
    }

    /// Vrai si le jeton est bien dans le trousseau (relu pour le vérifier).
    pub fn put(id: &str, kind: &str, secret: &str) -> bool {
        let Some(e) = entry(id, kind) else { return false };
        if let Err(err) = e.set_secret(secret.as_bytes()) {
            eprintln!("[auth] trousseau indisponible ({kind}): {err}");
            return false;
        }
        e.get_secret().is_ok_and(|s| s == secret.as_bytes())
    }

    pub fn forget(id: &str) {
        for kind in ["access", "refresh"] {
            if let Some(e) = entry(id, kind) {
                let _ = e.delete_credential();
            }
        }
    }
}

fn file() -> PathBuf {
    paths::data_dir().join("accounts.json")
}

fn active_file() -> PathBuf {
    paths::data_dir().join("active-account.json")
}

fn uuid_key(uuid: &str) -> String {
    uuid.replace('-', "").to_lowercase()
}

fn same_player(a: &Account, uuid: &str, username: &str) -> bool {
    let (u, n) = (uuid_key(uuid), username.to_lowercase());
    (!u.is_empty() && uuid_key(&a.minecraft_uuid) == u) || (!n.is_empty() && a.minecraft_username.to_lowercase() == n)
}

fn read_all() -> Vec<Account> {
    let mut accounts: Vec<Account> = store::read(&file()).unwrap_or_default();
    let mut in_file = false;
    for a in &mut accounts {
        if a.access_token.is_empty() && a.refresh_token.is_empty() {
            a.access_token = vault::get(&a.id, "access").unwrap_or_default();
            a.refresh_token = vault::get(&a.id, "refresh").unwrap_or_default();
        } else {
            in_file = true;
        }
    }
    let mut seen = HashSet::new();
    let deduped: Vec<Account> = accounts
        .iter()
        .filter(|a| {
            let key = Some(uuid_key(&a.minecraft_uuid)).filter(|k| !k.is_empty()).unwrap_or_else(|| a.minecraft_username.to_lowercase());
            !key.is_empty() && seen.insert(key)
        })
        .cloned()
        .collect();
    // jetons encore dans le fichier : on retente la migration, une seule fois par session si le trousseau échoue
    if deduped.len() != accounts.len() || (in_file && !VAULT_DOWN.load(Ordering::Relaxed)) {
        let _ = write_all(&deduped);
    }
    deduped
}

/// Écrit le fichier sans les jetons rangés dans le trousseau. Vrai si tous les jetons y sont.
fn write_all(accounts: &[Account]) -> Result<bool, ApiError> {
    let mut all_in_vault = true;
    let on_disk: Vec<Account> = accounts
        .iter()
        .map(|a| {
            let mut d = a.clone();
            if vault::put(&a.id, "access", &a.access_token) && vault::put(&a.id, "refresh", &a.refresh_token) {
                d.access_token.clear();
                d.refresh_token.clear();
            } else {
                all_in_vault = false;
            }
            d
        })
        .collect();
    VAULT_DOWN.store(!all_in_vault, Ordering::Relaxed);
    store::write(&file(), &on_disk).map_err(|e| ApiError::internal(format!("écriture des comptes: {e}")))?;
    Ok(all_in_vault)
}

pub fn list() -> Vec<Account> {
    let _guard = LOCK.lock().unwrap();
    read_all()
}

pub fn get(id: &str) -> Option<Account> {
    list().into_iter().find(|a| a.id == id)
}

/// Remplace le compte du même joueur (UUID ou pseudo), en gardant son identifiant.
pub fn save(t: Tokens) -> Result<Account, ApiError> {
    let _guard = LOCK.lock().unwrap();
    let mut accounts = read_all();
    let existing = accounts.iter().find(|a| same_player(a, &t.uuid, &t.username));
    let account = Account {
        id: existing.map_or_else(|| uuid::Uuid::new_v4().to_string(), |a| a.id.clone()),
        extra: existing.map(|a| a.extra.clone()).unwrap_or_default(),
        minecraft_uuid: t.uuid,
        minecraft_username: t.username,
        skin_url: t.skin_url.unwrap_or_default(),
        access_token: t.access_token,
        refresh_token: t.refresh_token,
        expires_at: t.expires_at,
    };
    for old in accounts.iter().filter(|a| a.id != account.id && same_player(a, &account.minecraft_uuid, &account.minecraft_username)) {
        vault::forget(&old.id);
    }
    accounts.retain(|a| a.id != account.id && !same_player(a, &account.minecraft_uuid, &account.minecraft_username));
    accounts.push(account.clone());
    write_all(&accounts)?;
    Ok(account)
}

pub fn delete(id: &str) -> Result<bool, ApiError> {
    let _guard = LOCK.lock().unwrap();
    let mut accounts = read_all();
    let before = accounts.len();
    accounts.retain(|a| a.id != id);
    if accounts.len() == before {
        return Ok(false);
    }
    write_all(&accounts)?;
    vault::forget(id);
    if active_id().as_deref() == Some(id) {
        write_active(None)?;
    }
    Ok(true)
}

pub fn set_skin(id: &str, url: &str) -> Result<(), ApiError> {
    let _guard = LOCK.lock().unwrap();
    let mut accounts = read_all();
    if let Some(a) = accounts.iter_mut().find(|a| a.id == id) {
        a.skin_url = url.into();
        write_all(&accounts)?;
    }
    Ok(())
}

pub fn active_id() -> Option<String> {
    store::read::<Value>(&active_file())?["id"].as_str().filter(|s| !s.is_empty()).map(String::from)
}

fn write_active(id: Option<&str>) -> Result<(), ApiError> {
    store::write(&active_file(), &serde_json::json!({ "id": id })).map_err(|e| ApiError::internal(e.to_string()))
}

/// Faux si l'identifiant ne correspond à aucun compte.
pub fn set_active(id: &str) -> Result<bool, ApiError> {
    if get(id).is_none() {
        return Ok(false);
    }
    write_active(Some(id))?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn account(expires_at: &str) -> Account {
        serde_json::from_value(serde_json::json!({
            "id": "1", "minecraftUuid": "AB-CD", "minecraftUsername": "Steve", "skinUrl": "",
            "accessToken": "a", "refreshToken": "r", "expiresAt": expires_at, "legacy": true
        }))
        .unwrap()
    }

    #[test]
    fn expiry_has_a_five_minute_margin() {
        let in_2_min = (chrono::Utc::now() + chrono::Duration::minutes(2)).to_rfc3339();
        let in_1_h = (chrono::Utc::now() + chrono::Duration::hours(1)).to_rfc3339();
        assert!(account(&in_2_min).is_expired());
        assert!(!account(&in_1_h).is_expired());
        assert!(account("not a date").is_expired());
    }

    #[test]
    fn same_player_matches_uuid_without_dashes_or_name() {
        let a = account("x");
        assert!(same_player(&a, "abcd", ""));
        assert!(same_player(&a, "", "steve"));
        assert!(!same_player(&a, "", ""));
        assert_eq!(serde_json::to_value(&a).unwrap()["legacy"], true);
        let public = a.public();
        assert!(public.get("accessToken").is_none() && public.get("refreshToken").is_none());
        assert_eq!(public["minecraftUsername"], "Steve");
    }

    /// Trousseau réel (absent des CI Linux sans Secret Service) : `cargo test -- --ignored vault_round_trip`
    #[test]
    #[ignore]
    fn vault_round_trip() {
        let id = format!("test-{}", uuid::Uuid::new_v4());
        let token = "x".repeat(1200); // taille d'un vrai jeton Minecraft
        assert!(vault::put(&id, "access", &token));
        assert_eq!(vault::get(&id, "access").as_deref(), Some(token.as_str()));
        vault::forget(&id);
        assert_eq!(vault::get(&id, "access"), None);
    }

    #[test]
    fn tokens_are_omitted_from_file_when_empty() {
        let mut a = account("x");
        a.access_token.clear();
        a.refresh_token.clear();
        let v = serde_json::to_value(&a).unwrap();
        assert!(v.get("accessToken").is_none() && v.get("refreshToken").is_none());
        assert!(a.is_expired());
    }

    /// Migration réelle sur un dossier jetable : `APPDATA=<dossier vide> cargo test -- --ignored migrates_file_tokens`
    #[test]
    #[ignore]
    fn migrates_file_tokens_to_vault() {
        let path = file();
        assert!(!path.to_string_lossy().contains("Roaming"), "APPDATA doit pointer vers un dossier jetable");
        let id = format!("test-{}", uuid::Uuid::new_v4());
        store::write(&path, &serde_json::json!([{
            "id": id, "minecraftUuid": "u-1", "minecraftUsername": "Alex", "skinUrl": "",
            "accessToken": "A".repeat(1147), "refreshToken": "R".repeat(417), "expiresAt": "2099-01-01T00:00:00.000Z"
        }])).unwrap();
        let loaded = list();
        assert_eq!(loaded[0].access_token.len(), 1147);
        let raw = std::fs::read_to_string(&path).unwrap();
        assert!(!raw.contains("accessToken") && !raw.contains("refreshToken"), "{raw}");
        assert_eq!(list()[0].refresh_token, "R".repeat(417));
        assert!(delete(&id).unwrap());
        assert_eq!(vault::get(&id, "access"), None);
    }
}
