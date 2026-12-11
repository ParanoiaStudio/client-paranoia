//! API du site paranoiastudio.fr : actualités (cache 5 min) et signalements de bug avec la config de la machine.

use super::{logs, settings, ApiError};
use crate::launch::net;
use serde_json::{json, Value};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const SITE_API: &str = "https://paranoiastudio.fr/api";

static NEWS: Mutex<Option<(Instant, Value)>> = Mutex::new(None);

/// Actualités du site ; liste vide si le site est injoignable.
pub async fn news() -> Value {
    if let Some((at, v)) = NEWS.lock().unwrap().as_ref() {
        if at.elapsed() < Duration::from_secs(300) {
            return v.clone();
        }
    }
    let fetched = async {
        let resp = net::http().get(format!("{SITE_API}/news")).timeout(Duration::from_secs(5)).send().await.ok()?;
        resp.error_for_status().ok()?.json::<Value>().await.ok()
    }
    .await;
    match fetched {
        Some(v) => {
            *NEWS.lock().unwrap() = Some((Instant::now(), v.clone()));
            v
        }
        None => json!([]),
    }
}

fn os_name() -> &'static str {
    match std::env::consts::OS {
        "windows" => "Windows",
        "macos" => "macOS",
        "linux" => "Linux",
        other => other,
    }
}

fn str_field<'a>(v: &'a Value, key: &str, max: usize) -> Result<Option<&'a str>, ApiError> {
    match v.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) if s.chars().count() <= max => Ok(Some(s)),
        _ => Err(ApiError::bad_request(format!("{key} invalide"))),
    }
}

pub async fn bug_report(body: &Value) -> Result<Value, ApiError> {
    let title = str_field(body, "title", 200)?.filter(|s| !s.is_empty()).ok_or_else(|| ApiError::bad_request("title requis"))?;
    let description = str_field(body, "description", 4000)?.filter(|s| !s.is_empty()).ok_or_else(|| ApiError::bad_request("description requise"))?;
    let category = str_field(body, "category", 200)?.unwrap_or("Crash");
    let is_crash = category.to_lowercase().contains("crash");

    let mut sys = sysinfo::System::new();
    sys.refresh_memory();
    sys.refresh_cpu_all();
    let cpus = sys.cpus();
    let cpu = match cpus.first() {
        Some(c) => format!("{} ({} cœurs @ {:.2} GHz)", c.brand().trim(), cpus.len(), c.frequency() as f64 / 1000.0),
        None => "Inconnu".into(),
    };
    let gb = |b: u64| format!("{:.1}", b as f64 / 1024f64.powi(3));
    let os_info = format!("{} {} ({})", os_name(), sysinfo::System::os_version().unwrap_or_default(), std::env::consts::ARCH);
    let settings = settings::read();
    let system_info = body.get("systemInfo").cloned().filter(Value::is_object).unwrap_or_else(|| json!({}));
    let allocated = system_info["ramMaxMb"].as_u64().unwrap_or(settings.ram_max_mb as u64);

    let mut logs_text = str_field(body, "logs", usize::MAX)?.unwrap_or("").to_string();
    let mut file_name = str_field(body, "logFileName", 255)?
        .map(String::from)
        .unwrap_or_else(|| if is_crash { "crash-report.txt" } else { "latest.log" }.into());
    if logs_text.trim().is_empty() {
        if let Some(profile) = str_field(body, "profileId", 128)? {
            let file = logs::literal_file(Some(profile))?;
            logs_text = file["content"].as_str().unwrap_or("").into();
            file_name = file["fileName"].as_str().unwrap_or(&file_name).into();
        }
    }

    let mut info = system_info;
    info["cpu"] = json!(cpu);
    info["ramSystem"] = json!(format!("{} Go (Libre : {} Go)", gb(sys.total_memory()), gb(sys.available_memory())));
    info["ramAllocated"] = json!(format!("{} Go ({allocated} Mo)", (allocated as f64 / 1024.0).round()));
    info["osInfo"] = json!(os_info);
    info["jvmArgs"] = json!(settings.jvm_args);
    info["javaPath"] = json!(settings.java_path);
    let payload = json!({
        "title": title, "description": description, "category": category,
        "accountName": str_field(body, "accountName", 64)?,
        "systemInfo": info, "logs": logs_text, "logFileName": file_name,
    });
    let resp = net::http()
        .post(format!("{SITE_API}/reports/bug"))
        .timeout(Duration::from_secs(30))
        .json(&payload)
        .send()
        .await
        .map_err(|_| ApiError::new(502, "Impossible de joindre le site Paranoia : le signalement n'a pas été envoyé."))?;
    if !resp.status().is_success() {
        return Err(ApiError::new(502, format!("Le site Paranoia a refusé le signalement ({}).", resp.status().as_u16())));
    }
    Ok(json!({ "success": true }))
}
