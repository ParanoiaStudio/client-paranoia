#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! Point d'entrée Tauri du launcher.
//!
//! Démarre le backend Node (sidecar), ouvre la fenêtre de connexion Microsoft,
//! expose les commandes utilisées par l'interface (téléchargement vérifié,
//! ouverture de dossiers, auto-destruction en cas de bannissement) et délègue
//! le lancement du jeu à `launch` et la détection des instances à `detect_profiles`.

mod detect_profiles;
mod launch;

use sha2::{Digest, Sha256};
use std::env;
use std::fs;
use std::io::Write;
use std::path::Path;
use std::sync::Mutex;
use tauri::Manager;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

const BACKEND_PORT: &str = "47820";

struct BackendProcess(Mutex<Option<CommandChild>>);

#[tauri::command]
async fn download_and_verify(
    url: String,
    destination: String,
    expected_sha256: String,
) -> Result<(), String> {
    let mut response = reqwest::get(&url)
        .await
        .map_err(|e| format!("download error: {e}"))?;

    if let Some(parent) = std::path::Path::new(&destination).parent() {
        fs::create_dir_all(parent).map_err(|e| format!("create dir error: {e}"))?;
    }

    let mut file = fs::File::create(&destination).map_err(|e| format!("file create error: {e}"))?;
    let mut hasher = Sha256::new();

    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| format!("chunk error: {e}"))?
    {
        hasher.update(&chunk);
        file.write_all(&chunk)
            .map_err(|e| format!("file write error: {e}"))?;
    }

    let actual = hex::encode(hasher.finalize());

    if actual != expected_sha256.to_lowercase() {
        drop(file);
        let _ = fs::remove_file(&destination);
        return Err("sha256 mismatch".into());
    }

    Ok(())
}

static OUVERTURES_CONNEXION: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

const ETIQUETTE_CONNEXION: &str = "microsoft-login";

#[tauri::command]
async fn open_microsoft_login(app: tauri::AppHandle, url: String) -> Result<String, String> {
    use std::sync::atomic::Ordering;
    use tauri::{Emitter, Manager};

    for (etiquette, fenetre) in app.webview_windows() {
        if etiquette.starts_with(ETIQUETTE_CONNEXION) {
            let _ = fenetre.destroy();
        }
    }

    let etiquette = format!(
        "{ETIQUETTE_CONNEXION}-{}",
        OUVERTURES_CONNEXION.fetch_add(1, Ordering::Relaxed)
    );
    let a_fermer = etiquette.clone();
    let app_handle = app.clone();

    let _ = tauri::WebviewWindowBuilder::new(
        &app,
        etiquette.as_str(),
        tauri::WebviewUrl::External(url.parse().map_err(|e| format!("Invalid URL: {}", e))?),
    )
    .title("Connexion Microsoft")
    .inner_size(500.0, 600.0)
    .on_navigation(move |nav_url| {
        let url_str = nav_url.as_str();
        if url_str.starts_with("https://login.live.com/oauth20_desktop.srf") {
            let _ = app_handle.emit("microsoft-oauth-code", url_str);
            if let Some(window) = app_handle.get_webview_window(a_fermer.as_str()) {
                let _ = window.close();
            }
            return false;
        }
        true
    })
    .build()
    .map_err(|e| e.to_string())?;

    Ok(etiquette)
}

fn paranoia_data_dir() -> Option<std::path::PathBuf> {
    #[cfg(target_os = "windows")]
    {
        let appdata = env::var("APPDATA").ok()?;
        Some(Path::new(&appdata).join(".paranoia-client"))
    }
    #[cfg(target_os = "macos")]
    {
        let home = env::var("HOME").ok()?;
        Some(
            Path::new(&home)
                .join("Library")
                .join("Application Support")
                .join("paranoia-client"),
        )
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let base = env::var("XDG_DATA_HOME")
            .ok()
            .map(std::path::PathBuf::from)
            .or_else(|| {
                env::var("HOME")
                    .ok()
                    .map(|h| Path::new(&h).join(".local").join("share"))
            })?;
        Some(base.join("paranoia-client"))
    }
}

#[tauri::command]
fn open_external_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("Adresse refusee: seules les adresses https sont ouvertes".into());
    }

    #[allow(deprecated)]
    app.shell()
        .open(url, None)
        .map_err(|e| format!("Ouverture impossible: {e}"))
}

#[tauri::command]
fn open_instance_folder(profile_id: String) -> Result<(), String> {
    if profile_id.is_empty()
        || !profile_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    {
        return Err("Identifiant de profil invalide".into());
    }

    let dir = paranoia_data_dir()
        .ok_or("Dossier de donnees introuvable")?
        .join("instances")
        .join(&profile_id);

    if !dir.is_dir() {
        return Err(format!("Dossier introuvable: {}", dir.display()));
    }

    let opened = if cfg!(target_os = "windows") {
        std::process::Command::new("explorer").arg(&dir).spawn()
    } else if cfg!(target_os = "macos") {
        std::process::Command::new("open").arg(&dir).spawn()
    } else {
        std::process::Command::new("xdg-open").arg(&dir).spawn()
    };

    opened.map_err(|e| format!("Ouverture impossible: {e}"))?;
    Ok(())
}

#[tauri::command]
fn self_destruct(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(child) = app.state::<BackendProcess>().0.lock().unwrap().take() {
        let _ = child.kill();
    }
    let exe = env::current_exe().map_err(|e| e.to_string())?;

    #[cfg(target_os = "windows")]
    {
        let uninstaller = exe.parent().ok_or("dossier d'installation introuvable")?.join("uninstall.exe");
        std::process::Command::new(uninstaller).arg("/S").spawn().map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        if let Some(bundle) = exe.ancestors().find(|p| p.extension().is_some_and(|e| e == "app")) {
            fs::remove_dir_all(bundle).map_err(|e| e.to_string())?;
        }
    }
    #[cfg(target_os = "linux")]
    {
        if let Some(appimage) = env::var_os("APPIMAGE") {
            fs::remove_file(appimage).map_err(|e| e.to_string())?;
        }
    }
    let _ = &exe;
    app.exit(0);
    Ok(())
}

fn spawn_backend(app: &tauri::AppHandle) -> Result<CommandChild, String> {
    let (mut rx, child) = app
        .shell()
        .sidecar("paranoia-server")
        .map_err(|e| format!("sidecar introuvable: {e}"))?
        .env("PORT", BACKEND_PORT)
        .env("TAURI_SIDECAR", "true")
        .spawn()
        .map_err(|e| format!("demarrage du backend impossible: {e}"))?;

    tauri::async_runtime::spawn(async move {
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(line) | CommandEvent::Stderr(line) => {
                    print!("[backend] {}", String::from_utf8_lossy(&line));
                }
                CommandEvent::Terminated(payload) => {
                    eprintln!("[backend] arrete (code {:?})", payload.code);
                }
                _ => {}
            }
        }
    });

    Ok(child)
}

/// Copie les jars ParanoiaMod embarqués dans runtime/, pour les versions de Minecraft qui n'y ont
/// encore aucun jar : premier lancement possible hors ligne. Un jar plus récent déjà téléchargé est gardé.
fn seed_bundled_mods(app: &tauri::AppHandle) {
    let (Ok(res), Some(data)) = (app.path().resource_dir(), paranoia_data_dir()) else { return };
    let Ok(entries) = fs::read_dir(res.join("paranoia-mod")) else { return };
    let dst = data.join("runtime");
    let _ = fs::create_dir_all(&dst);
    let present: Vec<String> = fs::read_dir(&dst)
        .map(|r| r.flatten().map(|e| e.file_name().to_string_lossy().to_lowercase()).collect())
        .unwrap_or_default();
    for e in entries.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        let lower = name.to_lowercase();
        let Some(mc) = lower
            .strip_prefix("paranoiamod-")
            .and_then(|r| r.strip_suffix(".jar"))
            .and_then(|r| r.split_once('+'))
            .map(|(_, mc)| mc.to_string())
        else {
            continue;
        };
        let suffix = format!("+{mc}.jar");
        if present.iter().any(|n| n.starts_with("paranoiamod-") && n.ends_with(&suffix)) {
            continue;
        }
        let part = dst.join(format!("{name}.part"));
        if fs::copy(e.path(), &part).is_ok() {
            let _ = fs::rename(&part, dst.join(&name));
        }
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(BackendProcess(Mutex::new(None)))
        .manage(std::sync::Arc::new(launch::LaunchState::default()))
        .setup(|app| {
            let seed = app.handle().clone();
            std::thread::spawn(move || seed_bundled_mods(&seed));
            let handle = app.handle();
            match spawn_backend(handle) {
                Ok(child) => {
                    let state = app.state::<BackendProcess>();
                    *state.0.lock().unwrap() = Some(child);
                }
                Err(err) => {
                    eprintln!("[backend] {err}");
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                if window.label().starts_with(ETIQUETTE_CONNEXION) {
                    use tauri::Emitter;
                    let _ = window
                        .app_handle()
                        .emit("microsoft-login-closed", window.label());
                    return;
                }

                if window.label() != "main" {
                    return;
                }
                launch::stop_all(&window.state::<std::sync::Arc<launch::LaunchState>>());
                let child = window.state::<BackendProcess>().0.lock().unwrap().take();
                if let Some(child) = child {
                    let _ = child.kill();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            launch::launch_game,
            launch::launch_status,
            launch::cancel_launch,
            launch::stop_all_games,
            download_and_verify,
            detect_profiles::get_detected_profiles,
            open_microsoft_login,
            open_instance_folder,
            open_external_url,
            self_destruct
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
