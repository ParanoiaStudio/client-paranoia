//! Lancement du jeu côté Rust : état par profil (progression, annulation),
//! commandes Tauri `launch_game`, `launch_status`, `cancel_launch`, `stop_all_games`,
//! et enchaînement installation → arguments → processus Minecraft.

mod java;
mod mods;
mod net;
mod version;

use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::sync::{mpsc, Notify};

#[derive(Clone, Serialize)]
pub struct Status {
    state: String,
    progress: u32,
    text: String,
}

impl Status {
    fn idle() -> Self {
        Status { state: "idle".into(), progress: 0, text: String::new() }
    }
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    profile_id: String,
    minecraft_version: String,
    version_type: String,
    account: Account,
    root_path: PathBuf,
    game_dir: PathBuf,
    java_path: String,
    java_major_hint: u32,
    fabric_loader_version: Option<String>,
    artifacts: Vec<mods::Artifact>,
    client_mod: Option<mods::ClientMod>,
    ram_max_mb: u32,
    ram_min_mb: u32,
    width: u32,
    height: u32,
    fullscreen: bool,
    tuning_flags: Vec<String>,
    user_jvm_args: Vec<String>,
    ban_check: bool,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Account {
    minecraft_uuid: String,
    minecraft_username: String,
    access_token: String,
}

struct Running {
    cancel: Arc<Notify>,
    canceled: Arc<AtomicBool>,
}

#[derive(Default)]
pub struct LaunchState {
    statuses: Mutex<HashMap<String, Status>>,
    running: Mutex<HashMap<String, Running>>,
}

fn log_sender() -> &'static mpsc::UnboundedSender<String> {
    static TX: OnceLock<mpsc::UnboundedSender<String>> = OnceLock::new();
    TX.get_or_init(|| {
        let (tx, mut rx) = mpsc::unbounded_channel::<String>();
        // Les lignes du jeu sont envoyées par paquets au backend (onglet Logs).
        tauri::async_runtime::spawn(async move {
            let mut buf = Vec::new();
            while rx.recv_many(&mut buf, 500).await > 0 {
                let _ = net::backend_post("/logs/append", &json!({ "lines": buf })).await;
                buf.clear();
                tokio::time::sleep(std::time::Duration::from_millis(250)).await;
            }
        });
        tx
    })
}

fn log(line: impl Into<String>) {
    let _ = log_sender().send(line.into());
}

#[derive(Clone)]
struct Ctx {
    state: Arc<LaunchState>,
    profile: String,
    last: Arc<Mutex<String>>,
}

impl Ctx {
    fn set(&self, state: &str, progress: u32, text: impl Into<String>) {
        let text = text.into();
        let line = format!("[Launcher] [{}] {text}", state.to_uppercase());
        {
            let mut last = self.last.lock().unwrap();
            if *last != line {
                *last = line.clone();
                log(line);
            }
        }
        self.state
            .statuses
            .lock()
            .unwrap()
            .insert(self.profile.clone(), Status { state: state.into(), progress, text });
    }
    fn assets(&self, text: String, progress: u32) {
        self.set("downloading_assets", progress, text);
    }
}

#[tauri::command]
pub fn launch_status(state: tauri::State<'_, Arc<LaunchState>>, profile_id: String) -> Status {
    state.statuses.lock().unwrap().get(&profile_id).cloned().unwrap_or_else(Status::idle)
}

#[tauri::command]
pub fn cancel_launch(state: tauri::State<'_, Arc<LaunchState>>, profile_id: String) {
    if let Some(r) = state.running.lock().unwrap().get(&profile_id) {
        r.canceled.store(true, Ordering::SeqCst);
        r.cancel.notify_one();
    }
}

pub fn stop_all(state: &LaunchState) {
    for r in state.running.lock().unwrap().values() {
        r.canceled.store(true, Ordering::SeqCst);
        r.cancel.notify_one();
    }
}

#[tauri::command]
pub fn stop_all_games(state: tauri::State<'_, Arc<LaunchState>>) {
    stop_all(&state);
}

#[tauri::command]
pub fn launch_game(state: tauri::State<'_, Arc<LaunchState>>, plan: Plan) -> Result<(), String> {
    let running = Running { cancel: Arc::new(Notify::new()), canceled: Arc::new(AtomicBool::new(false)) };
    {
        let mut map = state.running.lock().unwrap();
        if map.contains_key(&plan.profile_id) {
            return Err("Ce profil est deja en cours de lancement".into());
        }
        map.insert(plan.profile_id.clone(), Running { cancel: running.cancel.clone(), canceled: running.canceled.clone() });
    }
    let state: Arc<LaunchState> = state.inner().clone();
    let ctx = Ctx { state: state.clone(), profile: plan.profile_id.clone(), last: Arc::default() };
    tauri::async_runtime::spawn(async move {
        let profile = plan.profile_id.clone();
        if let Err(err) = run(&ctx, plan, &running).await {
            if running.canceled.load(Ordering::SeqCst) {
                ctx.set("idle", 0, "");
            } else {
                ctx.set("error", 0, err.clone());
                log(format!("[Launcher] Erreur de lancement: {err}"));
            }
        }
        state.running.lock().unwrap().remove(&profile);
    });
    Ok(())
}

async fn presence(playing: Option<(&str, &str)>) {
    let body = match playing {
        Some((version, username)) => json!({ "state": "playing", "version": version, "username": username }),
        None => json!({ "state": "idle" }),
    };
    let _ = net::backend_post("/presence", &body).await;
}

async fn ban_reason(token: &str) -> Option<String> {
    net::backend_post("/ban/check", &json!({ "accessToken": token })).await.ok()?["reason"].as_str().map(String::from)
}

fn check_cancel(r: &Running) -> Result<(), String> {
    if r.canceled.load(Ordering::SeqCst) { Err("Lancement annulé".into()) } else { Ok(()) }
}

async fn run(ctx: &Ctx, plan: Plan, r: &Running) -> Result<(), String> {
    let root = plan.root_path.clone();
    ctx.set("downloading_assets", 0, "Initialisation du lancement...");

    // Vérification de ban en parallèle de la préparation, attendue juste avant le démarrage.
    let ban = plan.ban_check.then(|| {
        let token = plan.account.access_token.clone();
        tokio::spawn(async move { ban_reason(&token).await })
    });

    let mc = plan.minecraft_version.clone();
    ctx.assets("Lecture de la version Minecraft...".into(), 0);
    let vanilla = version::load_vanilla(&root, &mc).await?;
    let java_major = plan.java_major_hint.max(vanilla["javaVersion"]["majorVersion"].as_u64().unwrap_or(0) as u32).max(8);

    let mods_fut = async {
        let custom = mods::prepare_fabric(&root, &mc, plan.fabric_loader_version.as_deref(), &|t| ctx.assets(t, 0)).await;
        tokio::fs::create_dir_all(&plan.game_dir).await.map_err(|e| e.to_string())?;
        mods::download_artifacts(&plan.game_dir, &plan.artifacts, &|t, p| ctx.assets(t, p)).await;
        let fabric_api = if custom.is_some() { mods::ensure_fabric_api(&plan.game_dir, &mc, &|t| ctx.assets(t, 0)).await } else { None };
        let client_mod = mods::ensure_client_mod(&root, plan.client_mod.as_ref(), &mc, &|t, p| ctx.assets(t, p)).await;
        Ok::<_, String>((custom, fabric_api, client_mod))
    };

    let (java, mods_res) = tokio::join!(
        java::ensure(java_major, &root, &plan.java_path, &|l| log(l)),
        mods_fut
    );
    let java = java?;
    check_cancel(r)?;
    let (custom, fabric_api, mut client_mod) = mods_res?;

    if client_mod.is_some() && fabric_api.is_none() {
        log("[Launcher] Fabric API absent: le client Paranoia ne sera pas charge");
        client_mod = None;
    }

    let resolved = version::resolve(&root, &mc, custom.as_deref()).await?;
    let libs = version::plan_libraries(&root, &resolved.libraries);
    let natives_dir = root.join("natives").join(&resolved.name);
    let natives = libs.natives.clone();
    let mut classpath = libs.classpath.clone();
    ctx.assets("Verification des fichiers du jeu...".into(), 0);
    let jar = version::download_game(&root, &resolved, libs, &|t, p| ctx.assets(t, p)).await?;
    classpath.push(jar);
    version::extract_natives(&natives, &natives_dir).await?;
    check_cancel(r)?;

    let sep = if cfg!(windows) { ";" } else { ":" };
    let a = &plan.account;
    let vars: HashMap<&'static str, String> = HashMap::from([
        ("auth_player_name", a.minecraft_username.clone()),
        ("version_name", resolved.name.clone()),
        ("game_directory", plan.game_dir.to_string_lossy().into()),
        ("assets_root", root.join("assets").to_string_lossy().into()),
        ("game_assets", root.join("assets").join("virtual").join("legacy").to_string_lossy().into()),
        ("assets_index_name", resolved.asset_index["id"].as_str().unwrap_or("").into()),
        ("auth_uuid", a.minecraft_uuid.clone()),
        ("auth_access_token", a.access_token.clone()),
        ("auth_session", a.access_token.clone()),
        ("clientid", String::new()),
        ("auth_xuid", String::new()),
        ("user_type", "msa".into()),
        ("user_properties", "{}".into()),
        ("version_type", plan.version_type.clone()),
        ("resolution_width", plan.width.to_string()),
        ("resolution_height", plan.height.to_string()),
        ("launcher_name", "paranoia-launcher".into()),
        ("launcher_version", env!("CARGO_PKG_VERSION").into()),
        ("natives_directory", natives_dir.to_string_lossy().into()),
        ("library_directory", root.join("libraries").to_string_lossy().into()),
        ("classpath_separator", sep.into()),
        ("classpath", classpath.iter().map(|p| p.to_string_lossy()).collect::<Vec<_>>().join(sep)),
    ]);

    let mut extra = vec![];
    if cfg!(target_os = "macos") {
        extra.push("-XstartOnFirstThread".to_string());
    }
    if java_major >= 8 {
        extra.extend(plan.tuning_flags.clone());
    }
    extra.extend(plan.user_jvm_args.clone());
    // Pas de fenêtre d'erreur Fabric : le launcher ouvre sa propre page de résolution des conflits.
    extra.push("-Dfabric.noGui=true".to_string());
    if let Some(p) = &client_mod {
        extra.push(format!("-Dfabric.addMods={}", p.display()));
    }
    let args = version::build_args(version::ArgsInput {
        resolved: &resolved,
        vars,
        memory: (plan.ram_max_mb, plan.ram_min_mb),
        extra_jvm: extra,
        fullscreen: plan.fullscreen,
        size: (plan.width, plan.height),
    });

    if let Some(handle) = ban {
        if let Ok(Some(reason)) = handle.await {
            return Err(format!("Vous êtes banni. Raison: {reason}"));
        }
    }
    check_cancel(r)?;

    ctx.set("launching", 100, "Demarrage de Minecraft...");
    log(format!("[Launcher] Starting Minecraft {mc} for {} with Java {java_major} ({})", a.minecraft_username, java.display()));
    let mut cmd = tokio::process::Command::new(&java);
    cmd.args(&args)
        .current_dir(&plan.game_dir)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    let mut child = cmd.spawn().map_err(|e| format!("Impossible de demarrer Java ({}): {e}", java.display()))?;

    let mod_conflict = Arc::new(AtomicBool::new(false));
    let mut readers = Vec::new();
    for stream in [child.stdout.take().map(|s| Box::new(s) as Box<dyn tokio::io::AsyncRead + Unpin + Send>), child.stderr.take().map(|s| Box::new(s) as _)].into_iter().flatten() {
        let mod_conflict = mod_conflict.clone();
        readers.push(tokio::spawn(async move {
            let mut lines = BufReader::new(stream).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if is_mod_conflict_line(&line) {
                    mod_conflict.store(true, Ordering::SeqCst);
                }
                log(format!("[📝 Log Jeu] {line}"));
            }
        }));
    }

    ctx.set("running", 100, "Jeu en cours d'execution");
    presence(Some((&mc, &a.minecraft_username))).await;

    let token = a.access_token.clone();
    let banned = async {
        if !plan.ban_check {
            return std::future::pending().await;
        }
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(60)).await;
            if let Some(reason) = ban_reason(&token).await {
                return reason;
            }
        }
    };
    let mut ban_text = None;
    let exit = tokio::select! {
        status = child.wait() => status.map_err(|e| e.to_string())?,
        _ = r.cancel.notified() => { let _ = child.kill().await; child.wait().await.map_err(|e| e.to_string())? }
        reason = banned => { ban_text = Some(reason); let _ = child.kill().await; child.wait().await.map_err(|e| e.to_string())? }
    };
    presence(None).await;

    if let Some(reason) = ban_text {
        return Err(format!("Vous avez été banni en cours de jeu. Raison: {reason}"));
    }
    for reader in readers {
        let _ = tokio::time::timeout(std::time::Duration::from_secs(2), reader).await;
    }
    if !exit.success() && !r.canceled.load(Ordering::SeqCst) && mod_conflict.load(Ordering::SeqCst) {
        // Fabric n'a pas pu résoudre les mods : l'interface propose de corriger l'instance.
        ctx.set("mod_conflict", 0, "Des mods de cette instance ne sont pas compatibles entre eux.");
        return Ok(());
    }
    if !exit.success() && !r.canceled.load(Ordering::SeqCst) {
        let code = exit.code().map_or("?".into(), |c| c.to_string());
        return Err(format!("Le jeu a planté (code de sortie {code})"));
    }
    ctx.set("idle", 0, "");
    Ok(())
}

/// Rapport d'échec de résolution des mods de Fabric Loader.
fn is_mod_conflict_line(line: &str) -> bool {
    const MARKERS: [&str; 4] = [
        "Some of your mods are incompatible",
        "Incompatible mods found",
        "Incompatible mod set",
        "Duplicate mod",
    ];
    MARKERS.iter().any(|m| line.contains(m)) || (line.contains("FormattedException") && line.contains("mod"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_fabric_resolution_failure() {
        assert!(is_mod_conflict_line("net.fabricmc.loader.impl.FormattedException: Some of your mods are incompatible with the game or each other!"));
        assert!(is_mod_conflict_line("[main/ERROR]: Incompatible mods found!"));
        assert!(!is_mod_conflict_line("[Render thread/INFO]: Loading 42 mods"));
    }

    // Réseau requis : vérifie la résolution Fabric + bibliothèques + arguments sans rien télécharger d'autre.
    #[tokio::test]
    async fn builds_fabric_command_line() {
        let root = std::env::temp_dir().join(format!("paranoia-launch-test-{}", std::process::id()));
        let name = mods::prepare_fabric(&root, "1.21.1", None, &|_| {}).await.expect("profil fabric");
        let resolved = version::resolve(&root, "1.21.1", Some(&name)).await.unwrap();
        let libs = version::plan_libraries(&root, &resolved.libraries);
        assert!(libs.classpath.len() > 20);
        let vars = HashMap::from([
            ("natives_directory", "/n".to_string()),
            ("classpath", "CP".to_string()),
            ("auth_player_name", "Steve".to_string()),
            ("version_name", name.clone()),
            ("game_directory", "/g".to_string()),
            ("assets_root", "/a".to_string()),
            ("assets_index_name", "17".to_string()),
            ("auth_uuid", "u".to_string()),
            ("auth_access_token", "t".to_string()),
            ("version_type", "release".to_string()),
            ("user_type", "msa".to_string()),
            ("clientid", String::new()),
            ("auth_xuid", String::new()),
            ("resolution_width", "854".to_string()),
            ("resolution_height", "480".to_string()),
            ("launcher_name", "x".to_string()),
            ("launcher_version", "1".to_string()),
            ("library_directory", "/l".to_string()),
            ("classpath_separator", ":".to_string()),
        ]);
        let args = version::build_args(version::ArgsInput { resolved: &resolved, vars, memory: (2048, 512), extra_jvm: vec![], fullscreen: false, size: (854, 480) });
        let _ = std::fs::remove_dir_all(&root);
        assert!(args.contains(&"net.fabricmc.loader.impl.launch.knot.KnotClient".to_string()), "{args:?}");
        assert!(args.windows(2).any(|w| w[0] == "-cp" && w[1] == "CP"), "{args:?}");
        assert!(args.windows(2).any(|w| w[0] == "--username" && w[1] == "Steve"), "{args:?}");
        assert!(!args.iter().any(|a| a.contains("${")), "{args:?}");
    }
}
