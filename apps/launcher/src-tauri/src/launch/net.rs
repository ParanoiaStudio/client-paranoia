//! Réseau et fichiers : client HTTP partagé, téléchargement avec empreinte
//! (SHA-1/SHA-256), lecture JSON, appels au backend local et jointure de chemin
//! qui refuse toute sortie du dossier racine.

use futures_util::StreamExt;
use serde_json::Value;
use sha1::Sha1;
use sha2::{Digest, Sha256, Sha512};
use std::path::Path;
use std::sync::OnceLock;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

pub const BACKEND: &str = "http://127.0.0.1:47820/v1/launcher";

/// Secret partagé avec le service local, tiré à chaque démarrage du launcher.
pub fn local_token() -> &'static str {
    static TOKEN: OnceLock<String> = OnceLock::new();
    TOKEN.get_or_init(|| {
        let mut bytes = [0u8; 32];
        getrandom::fill(&mut bytes).expect("aléa système");
        hex::encode(bytes)
    })
}

pub fn http() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent("ParanoiaLauncher")
            .connect_timeout(std::time::Duration::from_secs(10))
            // Un transfert fige (Wi-Fi coupe) doit echouer au lieu de bloquer le lancement.
            .read_timeout(std::time::Duration::from_secs(60))
            .build()
            .expect("client http")
    })
}

#[derive(Clone, Copy, PartialEq)]
pub enum Algo {
    Sha1,
    Sha256,
    Sha512,
}

enum Hasher {
    S1(Sha1),
    S256(Sha256),
    S512(Sha512),
}

impl Hasher {
    fn new(a: Algo) -> Self {
        match a {
            Algo::Sha1 => Hasher::S1(Sha1::new()),
            Algo::Sha256 => Hasher::S256(Sha256::new()),
            Algo::Sha512 => Hasher::S512(Sha512::new()),
        }
    }
    fn update(&mut self, d: &[u8]) {
        match self {
            Hasher::S1(h) => h.update(d),
            Hasher::S256(h) => h.update(d),
            Hasher::S512(h) => h.update(d),
        }
    }
    fn finish(self) -> String {
        match self {
            Hasher::S1(h) => hex::encode(h.finalize()),
            Hasher::S256(h) => hex::encode(h.finalize()),
            Hasher::S512(h) => hex::encode(h.finalize()),
        }
    }
}

pub type Digest_<'a> = Option<(Algo, &'a str)>;

pub async fn hash_file(path: &Path, algo: Algo) -> Result<String, String> {
    let mut file = tokio::fs::File::open(path).await.map_err(|e| e.to_string())?;
    let mut hasher = Hasher::new(algo);
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf).await.map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hasher.finish())
}

/// Vrai si le fichier est déjà bon. Sans empreinte, la taille suffit (lancement instantané).
pub async fn file_ok(path: &Path, size: u64, digest: Digest_<'_>) -> bool {
    let Ok(meta) = tokio::fs::metadata(path).await else {
        return false;
    };
    match digest {
        Some((algo, expected)) => hash_file(path, algo)
            .await
            .map(|h| h.eq_ignore_ascii_case(expected.trim()))
            .unwrap_or(false),
        None => size == 0 || meta.len() == size,
    }
}

pub async fn download(url: &str, dest: &Path, digest: Digest_<'_>) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err(format!("Protocole refuse (https requis): {url}"));
    }
    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent).await.map_err(|e| e.to_string())?;
    }
    let part = dest.with_extension(format!(
        "{}.part",
        dest.extension().and_then(|e| e.to_str()).unwrap_or("")
    ));
    let result = async {
        let resp = http()
            .get(url)
            .send()
            .await
            .map_err(|e| format!("{url}: {e}"))?
            .error_for_status()
            .map_err(|e| format!("{url}: {e}"))?;
        let mut file = tokio::fs::File::create(&part).await.map_err(|e| e.to_string())?;
        let mut hasher = digest.map(|(a, _)| Hasher::new(a));
        let mut stream = resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|e| format!("{url}: {e}"))?;
            if let Some(h) = hasher.as_mut() {
                h.update(&chunk);
            }
            file.write_all(&chunk).await.map_err(|e| e.to_string())?;
        }
        file.flush().await.map_err(|e| e.to_string())?;
        drop(file);
        if let (Some(h), Some((_, expected))) = (hasher, digest) {
            let actual = h.finish();
            if !actual.eq_ignore_ascii_case(expected.trim()) {
                return Err(format!("empreinte invalide pour {url} (attendu {expected}, recu {actual})"));
            }
        }
        tokio::fs::rename(&part, dest).await.map_err(|e| e.to_string())
    }
    .await;
    if result.is_err() {
        let _ = tokio::fs::remove_file(&part).await;
    }
    result
}

pub async fn get_json(url: &str) -> Result<Value, String> {
    http()
        .get(url)
        .header("Accept", "application/json")
        .timeout(std::time::Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| format!("{url}: {e}"))?
        .error_for_status()
        .map_err(|e| format!("{url}: {e}"))?
        .json()
        .await
        .map_err(|e| format!("{url}: {e}"))
}

pub async fn backend_post(path: &str, body: &Value) -> Result<Value, String> {
    let resp = http()
        .post(format!("{BACKEND}{path}"))
        .header("x-paranoia-token", local_token())
        .json(body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("backend {path}: {}", resp.status()));
    }
    resp.json().await.map_err(|e| e.to_string())
}

/// Refuse les chemins qui sortent du dossier racine.
pub fn safe_join(root: &Path, rel: &str) -> Result<std::path::PathBuf, String> {
    let p = Path::new(rel);
    if p.is_absolute() || p.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err(format!("Chemin refuse (sort du dossier d'installation): {rel}"));
    }
    Ok(root.join(p))
}

pub async fn backend_get(path: &str) -> Result<Value, String> {
    http()
        .get(format!("{BACKEND}{path}"))
        .header("x-paranoia-token", local_token())
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())
}
