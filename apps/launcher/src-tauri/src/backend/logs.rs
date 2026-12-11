//! Journaux affichés dans l'onglet Logs : tampon des 1000 dernières lignes du jeu et du launcher,
//! et lecture du fichier le plus utile (dernier crash report, latest.log, launcher.log).

use super::{paths, ApiError};
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::sync::Mutex;

const MAX_LINES: usize = 1000;
const MAX_FILE_BYTES: u64 = 5 * 1024 * 1024;

static LINES: Mutex<VecDeque<String>> = Mutex::new(VecDeque::new());

pub fn push(line: &str) {
    let stamped = format!("[{}] {line}", chrono::Local::now().format("%H:%M:%S"));
    let mut lines = LINES.lock().unwrap();
    lines.push_back(stamped);
    while lines.len() > MAX_LINES {
        lines.pop_front();
    }
}

pub fn get() -> Value {
    json!({ "logs": LINES.lock().unwrap().iter().collect::<Vec<_>>() })
}

pub fn clear() -> Value {
    LINES.lock().unwrap().clear();
    json!({ "status": "cleared" })
}

/// Contenu du fichier, limité à ses 5 derniers Mo.
fn read_tail(path: &Path) -> String {
    let Ok(mut file) = fs::File::open(path) else { return String::new() };
    let size = file.metadata().map(|m| m.len()).unwrap_or(0);
    let mut buf = Vec::new();
    if size > MAX_FILE_BYTES {
        let _ = file.seek(SeekFrom::Start(size - MAX_FILE_BYTES));
        let _ = file.take(MAX_FILE_BYTES).read_to_end(&mut buf);
        return format!("... [Début du fichier tronqué : affichage des 5 derniers Mo] ...\n{}", String::from_utf8_lossy(&buf));
    }
    let _ = file.read_to_end(&mut buf);
    String::from_utf8_lossy(&buf).into_owned()
}

fn file_entry(path: &Path, name: &str, source: &str) -> Option<Value> {
    let content = read_tail(path);
    if content.trim().is_empty() {
        return None;
    }
    Some(json!({
        "fileName": name, "linesCount": content.split('\n').count(), "content": content,
        "source": source, "filePath": path.to_string_lossy(),
    }))
}

pub fn literal_file(profile_id: Option<&str>) -> Result<Value, ApiError> {
    if let Some(id) = profile_id {
        let game_dir = paths::instance_dir(id)?;
        let newest_crash = fs::read_dir(game_dir.join("crash-reports"))
            .into_iter()
            .flatten()
            .flatten()
            .filter(|e| {
                let n = e.file_name().to_string_lossy().to_string();
                n.starts_with("crash-") && n.ends_with(".txt")
            })
            .max_by_key(|e| e.metadata().and_then(|m| m.modified()).ok());
        if let Some(e) = newest_crash {
            if let Some(v) = file_entry(&e.path(), &e.file_name().to_string_lossy(), "crash-report") {
                return Ok(v);
            }
        }
        if let Some(v) = file_entry(&game_dir.join("logs").join("latest.log"), "latest.log", "latest.log") {
            return Ok(v);
        }
    }
    if let Some(v) = file_entry(&paths::data_dir().join("launcher.log"), "launcher.log", "launcher.log") {
        return Ok(v);
    }
    let lines = LINES.lock().unwrap();
    Ok(json!({
        "fileName": "session.log", "content": lines.iter().cloned().collect::<Vec<_>>().join("\n"),
        "linesCount": lines.len(), "source": "memory",
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn buffer_keeps_the_last_lines() {
        clear();
        for i in 0..MAX_LINES + 5 {
            push(&format!("l{i}"));
        }
        let logs = get();
        let logs = logs["logs"].as_array().unwrap();
        assert_eq!(logs.len(), MAX_LINES);
        assert!(logs[0].as_str().unwrap().ends_with("] l5"));
        assert!(literal_file(Some("..")).is_err());
    }
}
