#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! Point d'entrée Tauri du launcher.
//!
//! Ouvre la fenêtre de connexion Microsoft, expose les commandes de l'interface
//! (API `backend`, ouverture de dossiers et de liens, auto-destruction en cas de bannissement),
//! délègue le lancement du jeu à `launch` et la détection des instances à `detect_profiles`.

mod backend;
mod detect_profiles;
mod launch;

use std::env;
use std::fs;
use tauri::Manager;
use tauri_plugin_shell::ShellExt;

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
    if !backend::paths::valid_id(&profile_id) {
        return Err("Identifiant de profil invalide".into());
    }

    let dir = backend::paths::data_dir()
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

/// Copie les jars ParanoiaMod embarqués dans runtime/, pour les versions de Minecraft qui n'y ont
/// encore aucun jar : premier lancement possible hors ligne. Un jar plus récent déjà téléchargé est gardé.
fn seed_bundled_mods(app: &tauri::AppHandle) {
    let Ok(res) = app.path().resource_dir() else { return };
    let data = backend::paths::data_dir();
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
        .manage(std::sync::Arc::new(launch::LaunchState::default()))
        .setup(|app| {
            let seed = app.handle().clone();
            std::thread::spawn(move || seed_bundled_mods(&seed));
            backend::presence::update(None);
            backend::local_server::start();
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
            }
        })
        .invoke_handler(tauri::generate_handler![
            backend::api,
            backend::launch_plan::launch_profile,
            launch::launch_status,
            launch::cancel_launch,
            launch::stop_all_games,
            detect_profiles::get_detected_profiles,
            open_microsoft_login,
            open_instance_folder,
            open_external_url,
            self_destruct
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
