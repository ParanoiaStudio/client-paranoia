//! Réglages du launcher : Java, mémoire, fenêtre, comportement, langue, import de profil.

use crate::api;
use crate::i18n::{set_lang, t};
use crate::icons::Icon;
use crate::state::app;
use crate::types::{JavaFound, Settings};
use crate::widgets::ScreenHeader;
use leptos::prelude::*;
use leptos::task::spawn_local;
use serde_json::json;
use std::collections::HashSet;

const FOCUS: &str = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
fn field() -> String {
    format!("w-full bg-well border border-divider rounded-lg px-3 py-2 text-xs text-ink font-mono placeholder:text-neutral-500 transition-colors {FOCUS}")
}
fn choice(active: bool) -> String {
    format!(
        "rounded-lg border transition-colors cursor-pointer {FOCUS} {}",
        if active { "border-accent bg-accent/15 text-ink" } else { "border-divider bg-well/40 hover:border-neutral-500 text-neutral-300 hover:text-ink" }
    )
}

#[derive(Clone, Copy, PartialEq)]
enum Section {
    Java,
    Ram,
    Window,
    Behavior,
    Language,
    Import,
    All,
}

#[derive(Clone, PartialEq)]
struct Form {
    ram_min: u32,
    ram_max: u32,
    java_path: String,
    jvm_args: String,
    width: u32,
    height: u32,
    fullscreen: bool,
    keep_open: bool,
    auto_connect: bool,
    lang: String,
    theme: String,
}

impl Default for Form {
    fn default() -> Self {
        Form {
            ram_min: 2,
            ram_max: 4,
            java_path: String::new(),
            jvm_args: String::new(),
            width: 1280,
            height: 720,
            fullscreen: false,
            keep_open: false,
            auto_connect: true,
            lang: "fr".into(),
            theme: "auto".into(),
        }
    }
}

impl Form {
    fn from(s: &Settings) -> Self {
        Form {
            ram_min: (s.ram_min_mb as f64 / 1024.0).round() as u32,
            ram_max: (s.ram_max_mb as f64 / 1024.0).round() as u32,
            java_path: s.java_path.clone(),
            jvm_args: s.jvm_args.clone(),
            width: s.width,
            height: s.height,
            fullscreen: s.fullscreen,
            keep_open: s.keep_launcher_open,
            auto_connect: s.auto_connect,
            lang: if s.language == "en" { "en".into() } else { "fr".into() },
            theme: if s.theme.is_empty() { "auto".into() } else { s.theme.clone() },
        }
    }

    fn into_settings(self, extra: serde_json::Map<String, serde_json::Value>) -> Settings {
        Settings {
            ram_min_mb: self.ram_min * 1024,
            ram_max_mb: self.ram_max * 1024,
            java_path: self.java_path,
            jvm_args: self.jvm_args,
            width: self.width,
            height: self.height,
            fullscreen: self.fullscreen,
            keep_launcher_open: self.keep_open,
            auto_connect: self.auto_connect,
            language: self.lang,
            theme: self.theme,
            extra,
        }
    }
}

#[derive(Clone, Copy, PartialEq)]
enum SaveState {
    Idle,
    Saving,
    Saved,
    Error,
}

#[component]
pub fn SettingsScreen() -> impl IntoView {
    let state = app();
    let import_json = RwSignal::new(String::new());
    let import_profile = move || {
        let text = import_json.get_untracked();
        spawn_local(async move {
            let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&text) else {
                return state.set_error(t("settings.import_format_error"));
            };
            let complete = ["name", "minecraftVersion", "profileTypeId", "graphicsModeId", "resolution"]
                .iter()
                .all(|k| parsed[k].as_str().is_some_and(|s| !s.is_empty()))
                && parsed["ramMb"].as_u64().is_some_and(|r| r > 0);
            if !complete {
                return state.set_error(t("settings.import_error"));
            }
            let body = json!({
                "name": parsed["name"], "minecraftVersion": parsed["minecraftVersion"], "profileTypeId": parsed["profileTypeId"],
                "graphicsModeId": parsed["graphicsModeId"], "ramMb": parsed["ramMb"], "resolution": parsed["resolution"],
            });
            match api::import_profile(body).await {
                Ok(_) => {
                    import_json.set(String::new());
                    if let Ok(list) = api::profiles().await {
                        state.profiles.set(list);
                    }
                }
                Err(e) => state.set_error(if e.message.is_empty() { t("settings.import_format_error") } else { e.message }),
            }
        });
    };
    view! {
        <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-6">
            <ScreenHeader title=t("settings.title") subtitle=t("settings.subtitle")>
                <button type="button" on:click=move |_| state.logout()
                    class="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-divider px-3 py-2 text-[13.5px] font-medium text-neutral-300 transition-colors hover:border-danger hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger">
                    <Icon name="SignOut" class="size-3.5"/>
                    "Déconnexion"
                </button>
            </ScreenHeader>
            <ParametresTab import_json=import_json on_import=Callback::new(move |_| import_profile())/>
        </div>
    }
}

#[component]
fn ParametresTab(import_json: RwSignal<String>, on_import: Callback<()>) -> impl IntoView {
    let state = app();
    let active = RwSignal::new(Section::Java);
    let values = RwSignal::new(Form::default());
    let initial = RwSignal::new(None::<Form>);
    let extra = StoredValue::new(serde_json::Map::new());
    let show_advanced = RwSignal::new(false);
    let loaded = RwSignal::new(false);
    let save_state = RwSignal::new(SaveState::Idle);
    let save_error = RwSignal::new(None::<String>);

    spawn_local(async move {
        if let Ok(s) = api::settings().await {
            let form = Form::from(&s);
            initial.set(Some(form.clone()));
            values.set(form);
            if !s.jvm_args.trim().is_empty() {
                show_advanced.set(true);
            }
            extra.set_value(s.extra);
        }
        loaded.set(true);
    });

    let set_ram_min = move |v: u32| {
        values.update(|f| {
            f.ram_min = v.clamp(1, 16);
            f.ram_max = f.ram_max.max(f.ram_min);
        })
    };
    let set_ram_max = move |v: u32| {
        values.update(|f| {
            f.ram_max = v.clamp(1, 16);
            f.ram_min = f.ram_min.min(f.ram_max);
        })
    };
    let set_language = move |l: String| {
        set_lang(&l);
        values.update(|f| f.lang = l);
    };
    let has_changes = Memo::new(move |_| initial.with(|i| i.as_ref().is_some_and(|i| *i != values.get())));
    let reset = move || {
        if let Some(i) = initial.get_untracked() {
            set_lang(&i.lang);
            values.set(i);
        }
    };
    let save = move || {
        save_state.set(SaveState::Saving);
        save_error.set(None);
        let payload = values.get_untracked().into_settings(extra.get_value());
        spawn_local(async move {
            match api::save_settings(&payload).await {
                Ok(s) => {
                    let saved = Form::from(&s);
                    values.update(|f| {
                        f.ram_min = saved.ram_min;
                        f.ram_max = saved.ram_max;
                    });
                    initial.set(Some(saved));
                    extra.set_value(s.extra);
                    state.reload_settings();
                    save_state.set(SaveState::Saved);
                    crate::util::after(2500, move || save_state.set(SaveState::Idle));
                }
                Err(e) => {
                    save_error.set(Some(if e.message.is_empty() { "Sauvegarde impossible".into() } else { e.message }));
                    save_state.set(SaveState::Error);
                }
            }
        });
    };
    let show = move |s: Section| active.get() == s || active.get() == Section::All;

    view! {
        <div class="flex min-h-0 flex-col items-start gap-6 pb-20 md:flex-row">
            <SettingsNav active=active/>
            <div class="w-full min-w-0 flex-1 space-y-6">
                <Show when=move || show(Section::Java)><JavaSection values=values show_advanced=show_advanced/></Show>
                <Show when=move || show(Section::Ram)><RamSection values=values on_min=Callback::new(set_ram_min) on_max=Callback::new(set_ram_max)/></Show>
                <Show when=move || show(Section::Window)><WindowSection values=values/></Show>
                <Show when=move || show(Section::Behavior)><BehaviorSection values=values/></Show>
                <Show when=move || show(Section::Language)><LanguageSection values=values on_change=Callback::new(set_language)/></Show>
                <Show when=move || show(Section::Import)><ImportSection import_json=import_json on_import=on_import/></Show>
            </div>
            <SaveBar has_changes=has_changes loaded=loaded save_state=save_state save_error=save_error
                on_reset=Callback::new(move |_| reset()) on_save=Callback::new(move |_| save())/>
        </div>
    }
}

#[component]
fn SectionCard(
    icon: &'static str,
    #[prop(into)] title: String,
    #[prop(into)] description: String,
    #[prop(optional)] actions: Option<AnyView>,
    children: Children,
) -> impl IntoView {
    view! {
        <section class="space-y-4 rounded-xl border border-divider bg-surface p-5 sm:p-6">
            <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div class="flex items-center gap-3">
                    <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-well text-accent"><Icon name=icon class="h-5 w-5"/></div>
                    <div>
                        <h2 class="text-base font-semibold text-ink">{title}</h2>
                        <p class="text-xs text-neutral-400">{description}</p>
                    </div>
                </div>
                {actions}
            </div>
            {children()}
        </section>
    }
}

#[component]
fn ToggleSwitch(id: &'static str, label: &'static str, description: &'static str, #[prop(into)] checked: Signal<bool>, on_change: Callback<bool>) -> impl IntoView {
    view! {
        <div class="flex items-start justify-between gap-4 py-2.5">
            <div class="flex flex-col">
                <label for=id class="cursor-pointer select-none text-sm font-medium text-ink">{label}</label>
                <span class="mt-0.5 select-none text-xs leading-relaxed text-neutral-400">{description}</span>
            </div>
            <button type="button" id=id role="switch" aria-checked=move || checked.get().to_string() on:click=move |_| on_change.run(!checked.get_untracked())
                class=move || format!("relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border border-divider transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface {}",
                    if checked.get() { "bg-accent" } else { "bg-well" })>
                <span aria-hidden="true" class=move || format!("pointer-events-none inline-block h-5 w-5 transform rounded-full shadow-sm transition duration-200 ease-in-out {}",
                    if checked.get() { "translate-x-5 bg-ink" } else { "translate-x-0 bg-neutral-400" })></span>
            </button>
        </div>
    }
}

type NavItem = (Section, &'static str, &'static str, Option<&'static str>);
const NAV: [(&str, &[NavItem]); 3] = [
    ("Affichage & Système", &[(Section::Window, "Fenêtre & Affichage", "Monitor", None), (Section::Behavior, "Comportement", "SlidersHorizontal", None), (Section::Language, "Langue d'affichage", "Globe", None)]),
    ("Instances & Jeu", &[(Section::Java, "Installations Java", "Coffee", Some("8-25")), (Section::Ram, "Mémoire vive (RAM)", "Cpu", None)]),
    ("Outils & Avancé", &[(Section::Import, "Import de profil", "BracketsCurly", None), (Section::All, "Tout afficher", "Stack", None)]),
];

#[component]
fn SettingsNav(active: RwSignal<Section>) -> impl IntoView {
    view! {
        <nav aria-label="Catégories des paramètres" class="w-full shrink-0 space-y-4 rounded-xl border border-divider bg-surface/70 p-3 md:w-56">
            {NAV.iter().map(|(title, items)| view! {
                <div>
                    <span class="mb-1.5 block px-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{*title}</span>
                    <div class="space-y-0.5">
                        {items.iter().map(|&(id, label, icon, badge)| view! {
                            <button type="button" on:click=move |_| active.set(id)
                                class=move || format!("flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors {FOCUS} {}",
                                    if active.get() == id { "border-l-2 border-accent bg-accent/15 font-semibold text-accent-200" } else { "text-neutral-300 hover:bg-well/60 hover:text-ink" })>
                                <span class="flex items-center gap-2.5 truncate">
                                    <Icon name=icon class="h-4 w-4 shrink-0 text-accent"/>
                                    <span class="truncate">{label}</span>
                                </span>
                                {badge.map(|b| view! { <span class="rounded border border-divider bg-well px-1.5 py-0.5 text-[10px] text-neutral-400">{b}</span> })}
                            </button>
                        }).collect_view()}
                    </div>
                </div>
            }).collect_view()}
        </nav>
    }
}

struct JavaTarget {
    major: u32,
    title: &'static str,
    version_name: &'static str,
    description: &'static str,
    tag: &'static str,
}

const JAVA_TARGETS: [JavaTarget; 4] = [
    JavaTarget { major: 8, title: "Java 8", version_name: "Temurin OpenJDK 8", description: "Requis pour Minecraft 1.16.5 et toutes les versions antérieures (1.12.2, 1.8.9, 1.7.10...)", tag: "Anciennes versions" },
    JavaTarget { major: 17, title: "Java 17", version_name: "Temurin OpenJDK 17", description: "Requis pour Minecraft 1.17 jusqu'à 1.20.4", tag: "Versions intermédiaires" },
    JavaTarget { major: 21, title: "Java 21", version_name: "Temurin OpenJDK 21", description: "Requis pour Minecraft 1.20.5+ et les versions récentes (1.21+)", tag: "Versions récentes" },
    JavaTarget { major: 25, title: "Java 25", version_name: "Adoptium OpenJDK 25", description: "Dernière version OpenJDK pour performances expérimentales", tag: "Moderne & Expérimental" },
];

#[component]
fn JavaSection(values: RwSignal<Form>, show_advanced: RwSignal<bool>) -> impl IntoView {
    let found = RwSignal::new(None::<Vec<JavaFound>>);
    let detecting = RwSignal::new(false);
    let installing = RwSignal::new(HashSet::<u32>::new());
    let installing_all = RwSignal::new(false);
    let notice = RwSignal::new(None::<String>);
    spawn_local(async move { found.set(Some(api::detect_java().await.unwrap_or_default())) });

    let refresh = move |_| {
        detecting.set(true);
        spawn_local(async move {
            found.set(Some(api::detect_java().await.unwrap_or_default()));
            detecting.set(false);
        });
    };
    let busy = move |major: u32, on: bool| {
        installing.update(|s| {
            if on {
                s.insert(major);
            } else {
                s.remove(&major);
            }
        })
    };
    let install = move |major: u32| {
        busy(major, true);
        notice.set(None);
        spawn_local(async move {
            match api::install_java(major).await {
                Ok(_) => {
                    found.set(Some(api::detect_java().await.unwrap_or_default()));
                    notice.set(Some(format!("Java {major} a été téléchargé et installé avec succès.")));
                }
                Err(e) => notice.set(Some(format!("Erreur lors de l'installation de Java {major} : {}", e.message))),
            }
            busy(major, false);
        });
    };
    let install_all = move |_| {
        installing_all.set(true);
        notice.set(None);
        spawn_local(async move {
            let mut ok = 0;
            for target in &JAVA_TARGETS {
                if found.with_untracked(|f| f.as_ref().is_some_and(|f| f.iter().any(|j| j.major == target.major))) {
                    continue;
                }
                busy(target.major, true);
                match api::install_java(target.major).await {
                    Ok(_) => ok += 1,
                    Err(e) => web_sys::console::error_1(&format!("Échec pour Java {}: {}", target.major, e.message).into()),
                }
                busy(target.major, false);
            }
            found.set(Some(api::detect_java().await.unwrap_or_default()));
            installing_all.set(false);
            notice.set(Some(if ok > 0 {
                format!("{ok} version(s) de Java installée(s) avec succès !")
            } else {
                "Toutes les versions recommandées de Java sont déjà installées.".into()
            }));
        });
    };
    let java_path = move || values.with(|v| v.java_path.clone());
    let set_path = move |p: String| values.update(|v| v.java_path = p);

    let actions = view! {
        <div class="flex items-center gap-2">
            <button type="button" on:click=install_all disabled=move || installing_all.get() title="Télécharger automatiquement toutes les versions recommandées non encore installées"
                class="flex cursor-pointer items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/20 px-3 py-1.5 text-xs font-medium text-accent-200 transition-colors hover:bg-accent/30 disabled:opacity-50">
                {move || if installing_all.get() { view! { <Icon name="CircleNotch" class="h-3.5 w-3.5 animate-spin"/> }.into_any() } else { view! { <Icon name="DownloadSimple" class="h-3.5 w-3.5"/> }.into_any() }}
                <span>{move || if installing_all.get() { "Installation groupée..." } else { "Tout installer (8, 17, 21, 25)" }}</span>
            </button>
            <button type="button" on:click=refresh disabled=move || detecting.get() title="Analyser le système pour détecter les nouvelles versions"
                class="flex cursor-pointer items-center gap-1.5 rounded-lg border border-divider bg-well px-2.5 py-1.5 text-xs text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-ink disabled:opacity-50">
                <Icon name="MagnifyingGlass" class=Signal::derive(move || format!("h-3.5 w-3.5 {}", if detecting.get() { "animate-spin text-accent" } else { "" }))/>
                <span class="hidden sm:inline">"Actualiser"</span>
            </button>
        </div>
    }
    .into_any();

    view! {
        <SectionCard icon="Coffee" title="Installations Java (Runtimes)" description="Installez et gérez les versions de Java requises selon vos versions de Minecraft." actions=actions>
            {move || notice.get().map(|n| view! {
                <div class="flex items-center gap-2 rounded-lg border border-divider bg-well/40 p-3 text-xs text-ink">
                    <Icon name="Check" class="h-4 w-4 shrink-0 text-success"/>
                    <span>{n}</span>
                </div>
            })}
            <div>
                <span class="mb-2.5 block text-xs font-semibold text-neutral-300">"Versions officielles recommandées pour Minecraft :"</span>
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {JAVA_TARGETS.iter().map(|target| {
                        let major = target.major;
                        let matching = move || found.with(|f| f.as_ref().map(|f| f.iter().filter(|j| j.major == major).cloned().collect::<Vec<_>>()).unwrap_or_default());
                        let installed = move || !matching().is_empty();
                        let active = move || {
                            let p = java_path();
                            matching().iter().any(|j| j.chemin == p)
                        };
                        let is_busy = move || installing.with(|s| s.contains(&major));
                        view! {
                            <div class=move || format!("flex flex-col justify-between gap-3 rounded-lg border p-3.5 transition-all {}",
                                if active() { "border-accent bg-accent/10" } else if installed() { "border-divider bg-well/30" } else { "border-divider bg-well/15" })>
                                <div>
                                    <div class="mb-1 flex items-center justify-between gap-2">
                                        <div class="flex items-center gap-2">
                                            <span class="text-sm font-bold text-ink">{target.title}</span>
                                            <span class="font-mono text-[10px] text-neutral-400">{format!("({})", target.version_name)}</span>
                                        </div>
                                        {move || if installed() {
                                            view! { <span class="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-success"><Icon name="Check" class="h-3 w-3"/>"Installé"</span> }.into_any()
                                        } else {
                                            view! { <span class="rounded-full border border-divider bg-well px-2 py-0.5 text-[10px] text-neutral-400">"Non installé"</span> }.into_any()
                                        }}
                                    </div>
                                    <p class="text-xs leading-relaxed text-neutral-400">{target.description}</p>
                                </div>
                                <div class="flex items-center justify-between border-t border-divider/60 pt-2">
                                    <span class="text-[11px] font-medium text-accent-300">{target.tag}</span>
                                    {move || if installed() {
                                        view! {
                                            <button type="button" on:click=move |_| set_path(matching().first().map(|j| j.chemin.clone()).unwrap_or_default())
                                                class=move || format!("cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors {}",
                                                    if active() { "bg-accent text-on-accent" } else { "border border-divider bg-well text-neutral-300 hover:bg-neutral-800 hover:text-ink" })>
                                                {move || if active() { "Actif pour le lancement" } else { "Utiliser cette version" }}
                                            </button>
                                        }.into_any()
                                    } else {
                                        view! {
                                            <button type="button" on:click=move |_| install(major) disabled=move || is_busy() || installing_all.get()
                                                class="flex cursor-pointer items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent shadow-xs transition-colors hover:bg-accent-600 disabled:opacity-50">
                                                {move || if is_busy() { view! { <Icon name="CircleNotch" class="h-3 w-3 animate-spin"/> }.into_any() } else { view! { <Icon name="DownloadSimple" class="h-3 w-3"/> }.into_any() }}
                                                <span>{move || if is_busy() { "Installation..." } else { "Télécharger & Installer" }}</span>
                                            </button>
                                        }.into_any()
                                    }}
                                </div>
                            </div>
                        }
                    }).collect_view()}
                </div>
            </div>
            <div class="border-t border-divider pt-3">
                <div class="mb-2 flex items-center justify-between">
                    <span class="text-xs font-semibold text-neutral-300">"Mode de sélection :"</span>
                    <Show when=move || !java_path().is_empty()>
                        <button type="button" on:click=move |_| set_path(String::new()) class="flex cursor-pointer items-center gap-1 text-xs text-accent-300 transition-colors hover:text-ink">
                            <Icon name="ArrowCounterClockwise" class="h-3 w-3"/>
                            "Rétablir la détection automatique"
                        </button>
                    </Show>
                </div>
                <div class="flex items-center justify-between gap-3 rounded-lg border border-divider bg-well/40 p-3">
                    <div class="truncate">
                        <div class="flex items-center gap-2">
                            <span class="text-xs font-semibold text-ink">{move || if java_path().is_empty() { "Sélection automatique (Recommandé)" } else { "Binaire personnalisé sélectionné" }}</span>
                            <span class="rounded-full border border-accent/30 bg-accent/20 px-2 py-0.5 text-[10px] font-medium text-accent-200">{move || if java_path().is_empty() { "Automatique" } else { "Manuel" }}</span>
                        </div>
                        <span class="mt-0.5 block truncate font-mono text-[11px] text-neutral-400">
                            {move || {
                                let p = java_path();
                                if p.is_empty() { "Le launcher choisit automatiquement la version exacte adaptée au profil lancé.".to_string() } else { p }
                            }}
                        </span>
                    </div>
                </div>
            </div>
            <div class="border-t border-divider pt-2">
                <button type="button" on:click=move |_| show_advanced.update(|s| *s = !*s)
                    class="flex w-full cursor-pointer items-center justify-between rounded py-1 text-xs font-medium text-neutral-300 transition-colors hover:text-ink">
                    <span class="flex items-center gap-2"><Icon name="TerminalWindow" class="h-3.5 w-3.5 text-accent"/>"Chemin manuel & Arguments JVM avancés"</span>
                    <Icon name="CaretDown" class=Signal::derive(move || format!("h-4 w-4 transition-transform duration-200 {}", if show_advanced.get() { "rotate-180 text-ink" } else { "text-neutral-400" }))/>
                </button>
                <Show when=move || show_advanced.get()>
                    <div class="mt-3 space-y-3 pt-2">
                        <div>
                            <label for="custom-java-path" class="mb-1 block text-xs text-neutral-400">"Chemin absolu vers un exécutable Java externe :"</label>
                            <input id="custom-java-path" type="text" prop:value=java_path on:input=move |e| set_path(event_target_value(&e))
                                placeholder="Ex : /usr/lib/jvm/java-21 ou C:\\Program Files\\Java\\jdk-21\\bin\\javaw.exe" class=field()/>
                        </div>
                        <div>
                            <label for="custom-jvm-args" class="mb-1 block text-xs text-neutral-400">"Arguments JVM supplémentaires :"</label>
                            <input id="custom-jvm-args" type="text" prop:value=move || values.with(|v| v.jvm_args.clone())
                                on:input=move |e| values.update(|v| v.jvm_args = event_target_value(&e))
                                placeholder="-XX:+UseG1GC -XX:+ParallelRefProcEnabled" class=field()/>
                            <p class="mt-1 text-[11px] text-neutral-400">"Les arguments de base sont déjà gérés par le launcher. Ce champ s'ajoute en complément."</p>
                        </div>
                    </div>
                </Show>
            </div>
        </SectionCard>
    }
}

const RAM_PRESETS: [(&str, u32, u32, &str); 4] = [
    ("Léger", 2, 4, "Configuration standard (Vanilla / OptiFine)"),
    ("Modpacks", 3, 6, "Recommandé pour la majorité des mods"),
    ("Performance", 4, 8, "Packs volumineux et shaders actifs"),
    ("Haute capacité", 6, 12, "Gros modpacks techniques"),
];

#[component]
fn Slider(id: &'static str, label: &'static str, aria: &'static str, #[prop(into)] value: Signal<u32>, on_change: Callback<u32>) -> impl IntoView {
    view! {
        <div class="rounded-lg border border-divider bg-well/40 p-3.5">
            <div class="mb-2 flex items-center justify-between">
                <label for=id class="text-xs font-medium text-neutral-300">{label}</label>
                <span class="rounded border border-divider bg-well px-2 py-0.5 font-mono text-sm font-bold text-ink">{move || format!("{} Go", value.get())}</span>
            </div>
            <input id=id type="range" min="1" max="16" prop:value=move || value.get().to_string() aria-label=aria aria-valuemin="1" aria-valuemax="16"
                aria-valuenow=move || value.get().to_string() on:input=move |e| on_change.run(event_target_value(&e).parse().unwrap_or(1))
                class=format!("h-2 w-full cursor-pointer appearance-none rounded-lg bg-well accent-accent {FOCUS}")/>
            <div class="mt-1 flex justify-between font-mono text-[11px] text-neutral-400"><span>"1 Go"</span><span>"8 Go"</span><span>"16 Go"</span></div>
        </div>
    }
}

#[component]
fn RamSection(values: RwSignal<Form>, on_min: Callback<u32>, on_max: Callback<u32>) -> impl IntoView {
    view! {
        <SectionCard icon="Cpu" title="Mémoire vive (RAM)" description="Allocation mémoire minimale et maximale allouée à Minecraft.">
            <div class="border-t border-divider pt-3">
                <span class="mb-2 block text-xs font-semibold text-neutral-300">"Configurations rapides :"</span>
                <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {RAM_PRESETS.iter().map(|&(label, min, max, description)| view! {
                        <button type="button" on:click=move |_| values.update(|v| { v.ram_min = min; v.ram_max = max; })
                            class=move || format!("p-2.5 text-left {}", choice(values.with(|v| v.ram_min == min && v.ram_max == max)))>
                            <div class="flex items-center justify-between">
                                <span class="text-xs font-semibold">{label}</span>
                                <span class="font-mono text-[11px] text-neutral-400">{format!("{min}-{max} Go")}</span>
                            </div>
                            <span class="mt-1 line-clamp-1 block text-[11px] text-neutral-400">{description}</span>
                        </button>
                    }).collect_view()}
                </div>
            </div>
            <div class="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                <Slider id="ram-min" label="RAM minimale (Xms)" aria="RAM minimale en Go" value=Signal::derive(move || values.with(|v| v.ram_min)) on_change=on_min/>
                <Slider id="ram-max" label="RAM maximale (Xmx)" aria="RAM maximale en Go" value=Signal::derive(move || values.with(|v| v.ram_max)) on_change=on_max/>
            </div>
            <p class="text-xs leading-relaxed text-neutral-400">
                "Conseil : 2 Go min et 4 Go max conviennent parfaitement pour le jeu standard. Pour les gros modpacks (All The Mods, packs de shaders), attribuez entre 6 et 8 Go."
            </p>
        </SectionCard>
    }
}

const THEMES: [(&str, &str); 3] = [("auto", "Automatique"), ("nocturne", "Sombre"), ("halloween", "Halloween")];
const RESOLUTIONS: [(&str, u32, u32); 3] = [("720p HD", 1280, 720), ("900p HD+", 1600, 900), ("1080p FHD", 1920, 1080)];

#[component]
fn WindowSection(values: RwSignal<Form>) -> impl IntoView {
    let set_size = move |w: u32, h: u32| {
        values.update(|v| {
            v.width = w;
            v.height = h;
        })
    };
    view! {
        <SectionCard icon="Palette" title="Apparence du launcher" description="Le mode automatique suit le thème de saison.">
            <label for="launcher-theme" class="block text-xs font-medium text-neutral-300">"Thème"</label>
            <select id="launcher-theme" class=field() prop:value=move || values.with(|v| v.theme.clone())
                on:change=move |e| {
                    let s = event_target_value(&e);
                    if THEMES.iter().any(|(id, _)| *id == s) {
                        values.update(|v| v.theme = s);
                    }
                }>
                {THEMES.iter().map(|&(id, label)| view! { <option value=id selected=move || values.with(|v| v.theme == id)>{label}</option> }).collect_view()}
            </select>
        </SectionCard>
        <SectionCard icon="Monitor" title="Fenêtre de jeu" description="Résolution et mode d'affichage au lancement de Minecraft.">
            <div class="border-t border-divider pt-3">
                <ToggleSwitch id="fullscreen-mode-toggle" checked=Signal::derive(move || values.with(|v| v.fullscreen))
                    on_change=Callback::new(move |b| values.update(|v| v.fullscreen = b))
                    label="Lancer en plein écran" description="Démarre Minecraft directement en plein écran (touche F11 en jeu pour basculer)."/>
            </div>
            <Show when=move || !values.with(|v| v.fullscreen)>
                <div class="space-y-3 border-t border-divider pt-3">
                    <span class="mb-1 block text-xs font-semibold text-neutral-300">"Résolutions standard :"</span>
                    <div class="grid grid-cols-3 gap-2">
                        {RESOLUTIONS.iter().map(|&(label, w, h)| view! {
                            <button type="button" on:click=move |_| set_size(w, h) class=move || format!("p-2 text-center {}", choice(values.with(|v| v.width == w && v.height == h)))>
                                <span class="block text-xs font-semibold">{label}</span>
                                <span class="block font-mono text-[11px] text-neutral-400">{format!("{w} × {h}")}</span>
                            </button>
                        }).collect_view()}
                    </div>
                    <div class="grid grid-cols-2 gap-4 pt-1">
                        <div>
                            <label for="res-w" class="mb-1.5 block text-xs font-medium text-neutral-300">"Largeur (pixels)"</label>
                            <input id="res-w" type="number" min="640" max="3840" class=field() prop:value=move || values.with(|v| v.width.to_string())
                                on:input=move |e| values.update(|v| v.width = event_target_value(&e).parse().unwrap_or(0))/>
                        </div>
                        <div>
                            <label for="res-h" class="mb-1.5 block text-xs font-medium text-neutral-300">"Hauteur (pixels)"</label>
                            <input id="res-h" type="number" min="480" max="2160" class=field() prop:value=move || values.with(|v| v.height.to_string())
                                on:input=move |e| values.update(|v| v.height = event_target_value(&e).parse().unwrap_or(0))/>
                        </div>
                    </div>
                    <p class="text-xs text-neutral-400">"Définissez des dimensions inférieures à celles de votre moniteur pour conserver la visibilité de vos barres de tâches."</p>
                </div>
            </Show>
        </SectionCard>
    }
}

#[component]
fn BehaviorSection(values: RwSignal<Form>) -> impl IntoView {
    view! {
        <SectionCard icon="SlidersHorizontal" title="Comportement du launcher" description="Préférences d'exécution et de session de Paranoia Launcher.">
            <div class="divide-y divide-divider border-t border-divider pt-2">
                <ToggleSwitch id="keep-open-setting" checked=Signal::derive(move || values.with(|v| v.keep_open))
                    on_change=Callback::new(move |b| values.update(|v| v.keep_open = b))
                    label="Garder le launcher ouvert pendant le jeu" description="L'application reste active en tâche de fond pour consulter les journaux ou relancer rapidement."/>
                <ToggleSwitch id="auto-connect-setting" checked=Signal::derive(move || values.with(|v| v.auto_connect))
                    on_change=Callback::new(move |b| values.update(|v| v.auto_connect = b))
                    label="Connexion automatique au démarrage" description="Restaure automatiquement votre session de jeu à l'ouverture de l'application."/>
            </div>
        </SectionCard>
    }
}

#[component]
fn LanguageSection(values: RwSignal<Form>, on_change: Callback<String>) -> impl IntoView {
    view! {
        <SectionCard icon="Globe" title=t("settings.language") description="Langue utilisée pour les menus, infobulles et libellés de l'application.">
            <div class="flex items-center justify-between gap-4 border-t border-divider pt-3">
                <span class="text-xs font-medium text-neutral-300">"Sélectionnez votre langue :"</span>
                <div class="flex items-center rounded-lg border border-divider bg-well p-1" role="group" aria-label=t("settings.language")>
                    {[("fr", "Français"), ("en", "English")].into_iter().map(|(id, label)| view! {
                        <button type="button" on:click=move |_| on_change.run(id.into())
                            class=move || format!("cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors {FOCUS} {}",
                                if values.with(|v| v.lang == id) { "border border-accent/40 bg-accent/20 text-ink shadow-xs" } else { "border border-transparent text-neutral-400 hover:text-ink" })>
                            {label}
                        </button>
                    }).collect_view()}
                </div>
            </div>
        </SectionCard>
    }
}

#[component]
fn ImportSection(import_json: RwSignal<String>, on_import: Callback<()>) -> impl IntoView {
    let state = app();
    view! {
        <SectionCard icon="BracketsCurly" title=t("settings.import_title") description=t("settings.import_desc")>
            <div class="space-y-3 border-t border-divider pt-3">
                <label for="json-import-box" class="block text-xs text-neutral-300">"Configuration de profil exportée (JSON) :"</label>
                <textarea id="json-import-box" rows="4" bind:value=import_json placeholder="{ \"name\": \"Mon profil\", \"minecraftVersion\": \"1.21.1\", \"ramMb\": 4096 }"
                    class=format!("w-full resize-none rounded-lg border border-divider bg-well p-3 font-mono text-xs text-ink transition-colors placeholder:text-neutral-500 {FOCUS}")></textarea>
                <div class="flex items-center justify-between">
                    <button type="button" on:click=move |_| on_import.run(()) disabled=move || import_json.get().trim().is_empty()
                        class=format!("flex cursor-pointer items-center gap-2 rounded-lg border border-divider bg-well px-4 py-2 text-xs font-semibold text-on-accent transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 {FOCUS}")>
                        <Icon name="UploadSimple" class="h-3.5 w-3.5 text-accent"/>
                        {t("settings.import_validate")}
                    </button>
                    {move || state.error.get().map(|e| view! {
                        <span class="flex items-center gap-1.5 text-xs text-danger"><Icon name="Warning" class="h-3.5 w-3.5 shrink-0"/>{e}</span>
                    })}
                </div>
            </div>
        </SectionCard>
    }
}

#[component]
fn SaveBar(
    has_changes: Memo<bool>,
    loaded: RwSignal<bool>,
    save_state: RwSignal<SaveState>,
    save_error: RwSignal<Option<String>>,
    on_reset: Callback<()>,
    on_save: Callback<()>,
) -> impl IntoView {
    view! {
        <div class="fixed bottom-4 left-6 right-6 z-20 flex flex-col items-center justify-between gap-3 rounded-xl border border-divider bg-surface/95 p-3.5 shadow-xl backdrop-blur-md sm:flex-row md:left-64">
            <div class="flex items-center gap-2.5">
                {move || if has_changes.get() {
                    view! {
                        <span class="inline-flex items-center gap-1.5 rounded-full border border-amber-400/20 bg-amber-400/10 px-2.5 py-1 text-xs font-medium text-warning">
                            <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400"></span>
                            "Modifications non enregistrées"
                        </span>
                    }.into_any()
                } else {
                    view! { <span class="text-xs text-neutral-400">"Tous les paramètres sont à jour."</span> }.into_any()
                }}
            </div>
            <div class="flex w-full items-center justify-end gap-3 sm:w-auto">
                <Show when=move || has_changes.get()>
                    <button type="button" on:click=move |_| on_reset.run(())
                        class=format!("flex cursor-pointer items-center gap-1.5 rounded-lg border border-divider px-3.5 py-2 text-xs font-medium text-neutral-300 transition-colors hover:bg-well hover:text-ink {FOCUS}")>
                        <Icon name="ArrowCounterClockwise" class="h-3.5 w-3.5"/>
                        "Annuler"
                    </button>
                </Show>
                <button type="button" on:click=move |_| on_save.run(()) disabled=move || !loaded.get() || save_state.get() == SaveState::Saving
                    class=format!("flex cursor-pointer items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-xs font-semibold text-on-accent shadow-md transition-colors hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-50 {FOCUS}")>
                    {move || match save_state.get() {
                        SaveState::Saving => view! { <Icon name="CircleNotch" class="h-4 w-4 animate-spin"/> "Enregistrement..." }.into_any(),
                        SaveState::Saved => view! { <Icon name="Check" class="h-4 w-4 text-success"/> "Paramètres enregistrés !" }.into_any(),
                        SaveState::Error => view! { <Icon name="Warning" class="h-4 w-4 text-danger"/> "Erreur, réessayer" }.into_any(),
                        SaveState::Idle => "Enregistrer les modifications".into_any(),
                    }}
                </button>
            </div>
        </div>
        {move || (save_state.get() == SaveState::Error).then(|| save_error.get()).flatten().map(|e| view! {
            <div class="fixed bottom-20 right-6 z-20 flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-xs text-danger shadow-lg">
                <Icon name="Warning" class="h-4 w-4 shrink-0"/>
                <span>{e}</span>
            </div>
        })}
    }
}
