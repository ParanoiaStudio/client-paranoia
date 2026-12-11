//! État global de l'application : comptes, profils, amorçage, lancement, thème, mises à jour.
//! Équivalent des hooks React (`useAuth`, `useProfiles`, `useBootstrap`, `useLaunch`, ...).

use crate::api::{self, Renewal};
use crate::i18n::t;
use crate::tauri;
use crate::types::*;
use crate::util;
use leptos::prelude::*;
use leptos::task::spawn_local;
use serde_json::Value;

pub const REDIRECT_URI: &str = "https://login.live.com/oauth20_desktop.srf";
const SELF_DESTRUCT_DELAY_MS: i32 = 10_000;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Screen {
    Home,
    Versions,
    Profile,
    Import,
    Mods,
    Cosmetics,
    Shop,
    Accounts,
    Settings,
    Logs,
}

impl Screen {
    /// Écran parent dans la navigation (pour l'élément actif de la barre latérale).
    pub fn parent(self) -> Screen {
        match self {
            Screen::Profile | Screen::Import => Screen::Versions,
            s => s,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Overlay {
    None,
    CreateProfile,
    ReportBug,
}

#[derive(Clone, PartialEq, Debug)]
pub struct ConflictState {
    pub profile: Profile,
    pub report: Option<ConflictReport>,
    pub after_crash: bool,
}

#[derive(Clone, PartialEq, Debug)]
pub enum UpdateState {
    Idle,
    Available { version: String, notes: String },
    Downloading { percent: u32 },
    Ready,
    Error { message: String, download_url: Option<String> },
}

#[derive(Clone, PartialEq, Debug, Default)]
pub struct BugReportPrefill {
    pub category: Option<String>,
    pub description: Option<String>,
}

#[derive(Clone, Copy)]
pub struct App {
    pub error: RwSignal<Option<String>>,
    pub screen: RwSignal<Screen>,
    pub overlay: RwSignal<Overlay>,
    pub mods_kind: RwSignal<String>,
    pub bug_report: RwSignal<Option<BugReportPrefill>>,
    pub event_mode: RwSignal<bool>,
    pub needs_setup: RwSignal<bool>,

    pub connected: RwSignal<bool>,
    pub account: RwSignal<Option<Account>>,
    pub accounts: RwSignal<Vec<Account>>,
    pub connecting: RwSignal<bool>,
    pub restoring: RwSignal<bool>,
    store_read: RwSignal<bool>,
    voluntary_logout: RwSignal<bool>,
    login_window: RwSignal<Option<String>>,
    code_received: RwSignal<bool>,

    pub profiles: RwSignal<Vec<Profile>>,
    pub selected: RwSignal<String>,
    pub config: RwSignal<Option<RemoteConfig>>,
    pub news: RwSignal<Vec<NewsItem>>,
    pub loading: RwSignal<bool>,
    pub failed: RwSignal<bool>,
    pub settings: RwSignal<Option<Settings>>,
    pub version: RwSignal<String>,
    pub theme: RwSignal<&'static str>,

    pub dragging: RwSignal<bool>,
    pub processing: RwSignal<bool>,

    pub running: RwSignal<bool>,
    pub status: RwSignal<LaunchStatus>,
    pub conflict: RwSignal<Option<ConflictState>>,
    pub mod_count: RwSignal<Option<usize>>,
    pub lobby_cape: RwSignal<Option<String>>,
    pub update: RwSignal<UpdateState>,
}

pub fn app() -> App {
    expect_context::<App>()
}

fn err_text(e: impl std::fmt::Display) -> String {
    e.to_string()
}

impl App {
    pub fn new() -> Self {
        App {
            error: RwSignal::new(None),
            screen: RwSignal::new(Screen::Home),
            overlay: RwSignal::new(Overlay::None),
            mods_kind: RwSignal::new("mod".into()),
            bug_report: RwSignal::new(None),
            event_mode: RwSignal::new(util::storage_get("paranoia.eventMode").as_deref() == Some("1")),
            needs_setup: RwSignal::new(util::storage_get("paranoia.setupDone").as_deref() != Some("1")),
            connected: RwSignal::new(false),
            account: RwSignal::new(None),
            accounts: RwSignal::new(vec![]),
            connecting: RwSignal::new(false),
            restoring: RwSignal::new(true),
            store_read: RwSignal::new(false),
            voluntary_logout: RwSignal::new(false),
            login_window: RwSignal::new(None),
            code_received: RwSignal::new(false),
            profiles: RwSignal::new(vec![]),
            selected: RwSignal::new(String::new()),
            config: RwSignal::new(None),
            news: RwSignal::new(vec![]),
            loading: RwSignal::new(true),
            failed: RwSignal::new(false),
            settings: RwSignal::new(None),
            version: RwSignal::new("dev".into()),
            theme: RwSignal::new(crate::theme::resolve("auto")),
            dragging: RwSignal::new(false),
            processing: RwSignal::new(false),
            running: RwSignal::new(false),
            status: RwSignal::new(LaunchStatus { state: "idle".into(), ..Default::default() }),
            conflict: RwSignal::new(None),
            mod_count: RwSignal::new(None),
            lobby_cape: RwSignal::new(None),
            update: RwSignal::new(UpdateState::Idle),
        }
    }

    pub fn set_error(self, e: impl Into<String>) {
        self.error.set(Some(e.into()));
    }

    /// Profil principal : celui sélectionné, sinon le premier.
    pub fn main_profile(self) -> Option<Profile> {
        let sel = self.selected.get();
        self.profiles.with(|ps| ps.iter().find(|p| p.id == sel).or_else(|| ps.first()).cloned())
    }

    /// Connexion automatique au premier démarrage (aucun compte, Windows, pas de déconnexion voulue).
    pub fn auto_connect_allowed(self) -> bool {
        let windows = web_sys::window()
            .and_then(|w| w.navigator().user_agent().ok())
            .is_some_and(|ua| ua.to_lowercase().contains("windows"));
        self.store_read.get() && self.accounts.with(Vec::is_empty) && !self.voluntary_logout.get() && windows
    }

    // Démarrage

    pub fn start(self) {
        spawn_local(async move {
            if let Some(v) = crate::js::app_version().await {
                self.version.set(v);
            }
        });
        self.reload_settings();
        self.bootstrap();
        self.restore_session();
        self.listen_login();
        self.listen_file_drop();
        self.poll_launch();
        self.watch_theme();
        self.watch_mod_count();
        crate::updater::start(self);
    }

    pub fn bootstrap(self) {
        self.loading.set(true);
        self.error.set(None);
        self.failed.set(false);
        spawn_local(async move {
            let (config, news, _) = futures::join!(api::remote_config(), api::news(), self.refresh_profiles_async());
            match config {
                Ok(c) => {
                    self.config.set(Some(c));
                    self.news.set(news.unwrap_or_default());
                }
                Err(e) => {
                    self.set_error(if e.message.is_empty() { t("app.error_load") } else { e.message });
                    self.failed.set(true);
                }
            }
            self.loading.set(false);
        });
    }

    pub fn reload_settings(self) {
        spawn_local(async move {
            if let Ok(s) = api::settings().await {
                crate::i18n::set_lang(&s.language);
                self.settings.set(Some(s));
            }
        });
    }

    fn watch_theme(self) {
        Effect::new(move |_| {
            let pref = self.settings.with(|s| s.as_ref().map(|s| s.theme.clone())).unwrap_or_else(|| "auto".into());
            self.theme.set(crate::theme::resolve(&pref));
        });
        Effect::new(move |_| {
            let theme = self.theme.get();
            if let Some(root) = web_sys::window().and_then(|w| w.document()).and_then(|d| d.document_element()) {
                let _ = root.set_attribute("data-theme", theme);
            }
        });
        // Le thème « auto » change à minuit (Halloween).
        let tick = move || {
            let pref = self.settings.with_untracked(|s| s.as_ref().map(|s| s.theme.clone())).unwrap_or_else(|| "auto".into());
            self.theme.set(crate::theme::resolve(&pref));
        };
        let _ = set_interval_with_handle(tick, std::time::Duration::from_secs(60));
    }

    fn watch_mod_count(self) {
        Effect::new(move |_| {
            let id = self.main_profile().map(|p| p.id);
            self.screen.track();
            let Some(id) = id else {
                self.mod_count.set(None);
                return;
            };
            spawn_local(async move {
                let n = api::installed_mods(&id, "mod").await.ok().map(|m| m.len());
                self.mod_count.set(n);
            });
        });
        Effect::new(move |_| {
            self.screen.track();
            spawn_local(async move {
                self.lobby_cape.set(lobby_cape().await);
            });
        });
    }

    // Profils

    async fn refresh_profiles_async(self) {
        match api::profiles().await {
            Ok(list) => {
                if self.selected.get_untracked().is_empty() {
                    if let Some(first) = list.first() {
                        self.selected.set(first.id.clone());
                    }
                }
                self.profiles.set(list);
            }
            Err(e) => self.set_error(if e.message.is_empty() { "Erreur lors du chargement des profils".into() } else { e.message }),
        }
    }

    pub fn refresh_profiles(self) {
        spawn_local(self.refresh_profiles_async());
    }

    pub fn delete_profile(self, id: String) {
        spawn_local(async move {
            match api::delete_profile(&id).await {
                Ok(()) => self.refresh_profiles_async().await,
                Err(e) => self.set_error(err_text(e)),
            }
        });
    }

    pub fn favorite_profile(self, id: String) {
        spawn_local(async move {
            match api::favorite_profile(&id).await {
                Ok(_) => self.refresh_profiles_async().await,
                Err(e) => self.set_error(err_text(e)),
            }
        });
    }

    pub fn open_profile(self, id: String) {
        self.selected.set(id);
        self.screen.set(Screen::Profile);
    }

    pub fn toggle_event(self) {
        let on = self.event_mode.get_untracked();
        util::storage_set("paranoia.eventMode", if on { "0" } else { "1" });
        self.event_mode.set(!on);
    }

    // Comptes

    fn restore_session(self) {
        spawn_local(async move {
            match api::accounts().await {
                Ok(saved) => {
                    self.store_read.set(true);
                    if !saved.is_empty() {
                        self.accounts.set(saved.clone());
                        let active_id = api::active_account().await;
                        let target = saved.iter().find(|a| Some(&a.id) == active_id.as_ref()).unwrap_or(&saved[0]).clone();
                        match renew_patiently(&target.id).await {
                            Renewal::Ok(usable) => {
                                api::set_active_account(Some(&usable.id));
                                self.accounts.update(|l| replace_account(l, &usable));
                                self.account.set(Some(usable));
                                self.connected.set(true);
                            }
                            Renewal::Banned(reason) => {
                                self.set_error(reason);
                                self.self_destruct_if_perma_banned();
                            }
                            Renewal::Relogin => {
                                self.accounts.update(|l| l.retain(|a| a.id != target.id));
                                api::set_active_account(None);
                            }
                            Renewal::Retry(_) => {
                                self.account.set(Some(target));
                                self.connected.set(true);
                            }
                        }
                    }
                }
                Err(e) => web_sys::console::warn_1(&format!("[auth] comptes enregistres illisibles: {e}").into()),
            }
            self.restoring.set(false);
        });
    }

    fn listen_login(self) {
        tauri::listen::<String>("microsoft-oauth-code", move |url| {
            let Ok(parsed) = web_sys::Url::new(&url) else { return };
            let params = parsed.search_params();
            let Some(code) = params.get("code") else { return };
            let state = params.get("state");
            self.code_received.set(true);
            spawn_local(async move {
                let result = match state {
                    None => Err(tauri::CommandError { status: 0, message: t("topbar.auth_error") }),
                    Some(state) => api::complete_callback(&code, &state, REDIRECT_URI).await,
                };
                match result {
                    Ok(acc) => {
                        api::set_active_account(Some(&acc.id));
                        let uuid = acc.minecraft_uuid.replace('-', "").to_lowercase();
                        let user = acc.minecraft_username.to_lowercase();
                        self.accounts.update(|l| {
                            l.retain(|a| a.id != acc.id && a.minecraft_uuid.replace('-', "").to_lowercase() != uuid && a.minecraft_username.to_lowercase() != user);
                            l.push(acc.clone());
                        });
                        self.account.set(Some(acc));
                        self.connected.set(true);
                        self.voluntary_logout.set(false);
                        if let Ok(all) = api::accounts().await {
                            if !all.is_empty() {
                                self.accounts.set(all);
                                self.store_read.set(true);
                            }
                        }
                    }
                    Err(e) => {
                        self.set_error(if e.message.is_empty() { t("topbar.auth_error") } else { e.message.clone() });
                        if e.status == 403 {
                            self.self_destruct_if_perma_banned();
                        }
                    }
                }
                self.connecting.set(false);
            });
        });
        tauri::listen::<String>("microsoft-login-closed", move |label| {
            if Some(&label) != self.login_window.get_untracked().as_ref() {
                return;
            }
            self.login_window.set(None);
            if !self.code_received.get_untracked() {
                self.connecting.set(false);
            }
        });
    }

    pub fn connect_microsoft(self) {
        self.connecting.set(true);
        self.error.set(None);
        self.login_window.set(None);
        self.code_received.set(false);
        spawn_local(async move {
            let opened = async {
                let url = api::authorize_url(REDIRECT_URI).await?;
                tauri::invoke::<String>("open_microsoft_login", &serde_json::json!({ "url": url })).await
            };
            match opened.await {
                Ok(label) => self.login_window.set(Some(label)),
                Err(e) => {
                    self.connecting.set(false);
                    self.set_error(if e.message.is_empty() { t("topbar.auth_launch_error") } else { e.message });
                }
            }
        });
    }

    pub fn switch_account(self, target: Account) {
        self.account.set(Some(target.clone()));
        self.connected.set(true);
        api::set_active_account(Some(&target.id));
        spawn_local(async move {
            match api::refresh_account(&target.id).await {
                Renewal::Ok(usable) => {
                    api::set_active_account(Some(&usable.id));
                    self.accounts.update(|l| replace_account(l, &usable));
                    self.account.set(Some(usable));
                }
                Renewal::Retry(reason) => web_sys::console::warn_1(&format!("[auth] session non renouvelee: {reason}").into()),
                other => {
                    self.accounts.update(|l| l.retain(|a| a.id != target.id));
                    api::set_active_account(None);
                    self.account.set(None);
                    self.connected.set(false);
                    if let Renewal::Banned(reason) = other {
                        self.set_error(reason);
                        self.self_destruct_if_perma_banned();
                    } else {
                        self.set_error(t("topbar.auth_error"));
                    }
                }
            }
        });
    }

    pub fn logout(self) {
        let current = self.account.get_untracked();
        let remaining: Vec<Account> = self.accounts.get_untracked().into_iter().filter(|a| Some(&a.id) != current.as_ref().map(|c| &c.id)).collect();
        self.accounts.set(remaining.clone());
        self.voluntary_logout.set(true);
        let next = remaining.first().cloned();
        api::set_active_account(next.as_ref().map(|n| n.id.as_str()));
        self.connected.set(next.is_some());
        self.account.set(next);
        if let Some(c) = current {
            spawn_local(async move {
                let _ = api::forget_account(&c.id).await;
            });
        }
    }

    pub fn delete_account(self, id: String) {
        spawn_local(async move {
            let _ = api::forget_account(&id).await;
            let remaining: Vec<Account> = self.accounts.get_untracked().into_iter().filter(|a| a.id != id).collect();
            if remaining.is_empty() {
                self.voluntary_logout.set(true);
            }
            self.accounts.set(remaining.clone());
            if self.account.get_untracked().is_some_and(|a| a.id == id) {
                let next = remaining.first().cloned();
                api::set_active_account(next.as_ref().map(|n| n.id.as_str()));
                self.connected.set(next.is_some());
                self.account.set(next);
            }
        });
    }

    pub fn self_destruct_if_perma_banned(self) {
        spawn_local(async move {
            let Ok(ban) = api::ban_status().await else { return };
            if ban["permanent"].as_bool() != Some(true) {
                return;
            }
            let reason = ban["reason"].as_str().unwrap_or_default();
            self.set_error(format!("Vous êtes banni définitivement ({reason}). Le launcher va être désinstallé."));
            util::after(SELF_DESTRUCT_DELAY_MS, || {
                spawn_local(async {
                    let _ = api::self_destruct().await;
                });
            });
        });
    }

    // Glisser-déposer de fichiers

    fn listen_file_drop(self) {
        tauri::listen::<Value>("tauri://drag-enter", move |_| self.dragging.set(true));
        tauri::listen::<Value>("tauri://drag-leave", move |_| self.dragging.set(false));
        tauri::listen::<Value>("tauri://drag-drop", move |payload| {
            self.dragging.set(false);
            let paths: Vec<String> = serde_json::from_value(payload["paths"].clone()).unwrap_or_default();
            if paths.is_empty() {
                return;
            }
            self.processing.set(true);
            spawn_local(async move {
                match api::import_paths(&paths).await {
                    Ok(_) => self.refresh_profiles_async().await,
                    Err(e) => web_sys::console::error_1(&format!("Import failed: {e}").into()),
                }
                self.processing.set(false);
            });
        });
    }

    // Lancement

    fn poll_launch(self) {
        let check = move || {
            let Some(id) = self.main_profile_untracked() else { return };
            spawn_local(async move {
                let Ok(next) = api::launch_status(&id).await else { return };
                let was_running = self.running.get_untracked();
                match next.state.as_str() {
                    "mod_conflict" if was_running => {
                        self.running.set(false);
                        self.open_conflict_after_crash();
                    }
                    "error" if was_running => {
                        self.running.set(false);
                        self.set_error(next.text.clone());
                        self.self_destruct_if_perma_banned();
                    }
                    "idle" if was_running => self.running.set(false),
                    "idle" | "error" => {}
                    _ if !was_running => self.running.set(true),
                    _ => {}
                }
                self.status.set(next);
            });
        };
        check();
        let _ = set_interval_with_handle(check, std::time::Duration::from_secs(1));
    }

    fn main_profile_untracked(self) -> Option<String> {
        let sel = self.selected.get_untracked();
        self.profiles.with_untracked(|ps| ps.iter().find(|p| p.id == sel).or_else(|| ps.first()).map(|p| p.id.clone()))
    }

    fn open_conflict_after_crash(self) {
        let Some(profile) = self.main_profile_untracked().and_then(|id| self.profiles.with_untracked(|ps| ps.iter().find(|p| p.id == id).cloned())) else { return };
        spawn_local(async move {
            let report = api::mod_conflicts(&profile.id).await.ok();
            self.conflict.set(Some(ConflictState { profile, report, after_crash: true }));
        });
    }

    pub fn play(self, profile: Profile) {
        self.overlay.set(Overlay::None);
        self.screen.set(Screen::Home);
        self.launch(profile, false);
    }

    pub fn launch(self, target: Profile, skip_conflict_check: bool) {
        let Some(account) = self.account.get_untracked() else { return };
        spawn_local(async move {
            if !skip_conflict_check {
                if let Ok(report) = api::mod_conflicts(&target.id).await {
                    if needs_attention(&target.id, &report) {
                        self.conflict.set(Some(ConflictState { profile: target, report: Some(report), after_crash: false }));
                        return;
                    }
                }
            }
            self.conflict.set(None);
            self.running.set(true);
            self.status.set(LaunchStatus { state: "idle".into(), progress: 0.0, text: "Initialisation...".into() });
            if let Err(e) = api::launch(&target.id, &target.minecraft_version, target.ram_mb, &account.id).await {
                self.set_error(if e.message.is_empty() { "Erreur au lancement du jeu".into() } else { e.message });
                self.self_destruct_if_perma_banned();
                self.running.set(false);
            }
        });
    }

    pub fn cancel(self) {
        let Some(id) = self.main_profile_untracked() else { return };
        spawn_local(async move {
            if api::cancel_launch(&id).await.is_ok() {
                self.running.set(false);
                self.status.set(LaunchStatus { state: "idle".into(), ..Default::default() });
            }
        });
    }
}

fn ignored_key(profile_id: &str) -> String {
    format!("paranoia.ignoredModIssues.{profile_id}")
}

pub fn ignore_mod_issues(profile_id: &str, report: &ConflictReport) {
    let ids: Vec<&str> = report.issues.iter().map(|i| i.id.as_str()).collect();
    util::storage_set(&ignored_key(profile_id), &serde_json::to_string(&ids).unwrap_or_default());
}

fn needs_attention(profile_id: &str, report: &ConflictReport) -> bool {
    let ignored: Vec<String> = util::storage_get(&ignored_key(profile_id)).and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
    report.issues.iter().any(|i| i.blocking || !ignored.contains(&i.id))
}

fn replace_account(list: &mut [Account], usable: &Account) {
    for a in list.iter_mut() {
        if a.id == usable.id {
            *a = usable.clone();
        }
    }
}

async fn renew_patiently(id: &str) -> Renewal {
    let mut last = Renewal::Retry("jamais tente".into());
    for attempt in 1..=3 {
        last = api::refresh_account(id).await;
        if !matches!(last, Renewal::Retry(_)) {
            return last;
        }
        if attempt < 3 {
            util::sleep(attempt * 2000).await;
        }
    }
    last
}

async fn lobby_cape() -> Option<String> {
    let items: Vec<Value> = api::get("/v1/cosmetics/catalog").await.ok()?;
    let me: Value = api::get("/v1/cosmetics/me").await.ok()?;
    let equipped: Vec<String> = serde_json::from_value(me["equipped"].clone()).unwrap_or_default();
    let cape = items.iter().find(|i| i["type"] == "cape" && i["id"].as_str().is_some_and(|id| equipped.iter().any(|e| e == id)))?;
    cape["textureUrl"].as_str().or(cape["previewUrl"].as_str()).map(str::to_string)
}
