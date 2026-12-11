//! Import d'instances depuis d'autres launchers, d'un fichier ou d'un lien de modpack.

use crate::api;
use crate::icons::Icon;
use crate::overlays::creation::Detected;
use crate::state::{app, Screen};
use crate::types::{Profile, SourceInfo};
use crate::widgets::loader_label;
use leptos::prelude::*;
use leptos::task::spawn_local;
use serde_json::json;

#[derive(Clone, PartialEq)]
struct Source {
    detected: Detected,
    info: Option<SourceInfo>,
}

impl Source {
    fn display_name(&self) -> String {
        self.info.as_ref().and_then(|i| i.name.clone()).unwrap_or_else(|| self.detected.label.replace(&format!("{} : ", self.detected.launcher), ""))
    }
    fn loader(&self) -> Option<String> {
        self.info.as_ref().map(|i| loader_label(i.profile_type_id.as_deref().or(i.unsupported_loader.as_deref()).unwrap_or("vanilla")))
    }
}

#[derive(Clone, PartialEq)]
enum Status {
    Loading,
    Ready,
    Error(String),
}

#[derive(Clone, Copy, PartialEq)]
enum Busy {
    Instance,
    File,
}

#[derive(Clone)]
struct Outcome {
    profile: Option<Profile>,
    warnings: Vec<String>,
}

const FORMATS: [(&str, &str); 4] = [(".mrpack", "Modrinth"), (".zip", "CurseForge, Prism, MultiMC, PolyMC"), (".lcpack", "Lunar Client"), (".paraconf", "Paranoia")];

fn failed(e: crate::tauri::CommandError) -> String {
    if e.message.is_empty() { "Import impossible".into() } else { e.message }
}

#[component]
pub fn ImportScreen() -> impl IntoView {
    let state = app();
    let sources = RwSignal::new(Vec::<Source>::new());
    let status = RwSignal::new(Status::Loading);
    let selected_id = RwSignal::new(None::<String>);
    let name = RwSignal::new(String::new());
    let busy = RwSignal::new(None::<Busy>);
    let failure = RwSignal::new(None::<String>);
    let pack_url = RwSignal::new(String::new());
    let result = RwSignal::new(None::<Outcome>);

    let detect = move || {
        status.set(Status::Loading);
        spawn_local(async move {
            match crate::tauri::invoke::<Vec<Detected>>("get_detected_profiles", &json!({})).await {
                Ok(detected) => {
                    let paths: Vec<String> = detected.iter().map(|d| d.options_path.clone()).collect();
                    let infos = api::inspect_sources(&paths).await.unwrap_or_default();
                    sources.set(
                        detected
                            .into_iter()
                            .map(|d| {
                                let info = infos.iter().find(|i| i.options_path == d.options_path).cloned();
                                Source { detected: d, info }
                            })
                            .collect(),
                    );
                    status.set(Status::Ready);
                }
                Err(e) => status.set(Status::Error(if e.message.is_empty() { "Détection impossible".into() } else { e.message })),
            }
        });
    };
    detect();

    let groups = Memo::new(move |_| {
        let mut groups: Vec<(String, Vec<Source>)> = vec![];
        for s in sources.get() {
            match groups.iter_mut().find(|(l, _)| *l == s.detected.launcher) {
                Some((_, items)) => items.push(s),
                None => groups.push((s.detected.launcher.clone(), vec![s])),
            }
        }
        groups
    });
    let selected = Memo::new(move |_| sources.with(|s| s.iter().find(|s| Some(&s.detected.id) == selected_id.get().as_ref()).cloned()));
    let select = move |source: Source| {
        selected_id.set(Some(source.detected.id.clone()));
        name.set(source.display_name());
        failure.set(None);
        result.set(None);
    };
    let finish = move |r: Result<Profile, String>| async move {
        match r {
            Ok(p) => {
                if let Ok(list) = api::profiles().await {
                    state.profiles.set(list);
                }
                result.set(Some(Outcome { warnings: p.warnings.clone(), profile: Some(p) }));
            }
            Err(e) => failure.set(Some(e)),
        }
        busy.set(None);
    };

    let import_instance = move |_| {
        let Some(s) = selected.get_untracked() else { return };
        busy.set(Some(Busy::Instance));
        failure.set(None);
        let n = name.get_untracked().trim().to_string();
        let body = json!({
            "name": if n.is_empty() { s.display_name() } else { n },
            "minecraftVersion": s.info.as_ref().and_then(|i| i.minecraft_version.clone()).unwrap_or_else(|| "1.21.1".into()),
            "profileTypeId": s.info.as_ref().and_then(|i| i.profile_type_id.clone()).unwrap_or_else(|| "vanilla".into()),
            "graphicsModeId": "fancy",
            "ramMb": 4096,
            "resolution": "1920x1080",
            "optionsTxtPath": s.detected.options_path,
        });
        spawn_local(async move { finish(api::migrate_profile(body).await.map_err(failed)).await });
    };

    let import_file = move |_| {
        spawn_local(async move {
            let files = crate::js::open_dialog(json!({ "multiple": false, "filters": [{ "name": "Packs et instances", "extensions": ["mrpack", "zip", "lcpack", "paraconf"] }] })).await;
            let Some(file) = files.into_iter().next() else { return };
            busy.set(Some(Busy::File));
            failure.set(None);
            result.set(None);
            let lower = file.to_lowercase();
            if lower.ends_with(".mrpack") || lower.ends_with(".zip") {
                finish(api::import_archive(&file).await.map_err(failed)).await;
            } else {
                match api::import_paths(&[file]).await {
                    Ok(_) => {
                        if let Ok(list) = api::profiles().await {
                            state.profiles.set(list);
                        }
                        result.set(Some(Outcome { profile: None, warnings: vec![] }));
                    }
                    Err(e) => failure.set(Some(failed(e))),
                }
                busy.set(None);
            }
        });
    };

    let import_url = move |_| {
        busy.set(Some(Busy::File));
        failure.set(None);
        result.set(None);
        let url = pack_url.get_untracked().trim().to_string();
        spawn_local(async move { finish(api::import_url(&url).await.map_err(failed)).await });
    };

    let open_profile = move |p: Profile| state.open_profile(p.id);
    let label_class = "m-0 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-400";

    view! {
        <div class="flex min-h-0 flex-1 flex-col gap-8 overflow-auto p-6">
            <div class="flex flex-col gap-4">
                <button type="button" on:click=move |_| state.screen.set(Screen::Versions)
                    class="-ml-2 flex items-center gap-2 self-start rounded-md px-2 py-1.5 text-[13.5px] text-neutral-300 transition-colors hover:bg-well hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    <Icon name="ArrowLeft" class="size-4"/>
                    "Profils"
                </button>
                <header class="flex flex-col gap-1.5">
                    <h1 class="m-0 text-[26px] font-medium tracking-[-0.01em]">"Importer"</h1>
                    <p class="m-0 max-w-[60ch] text-sm text-neutral-300">
                        "Reprends une instance d'un autre launcher avec ses mods, sa configuration et ses sauvegardes, ou installe un pack depuis un fichier."
                    </p>
                </header>
            </div>
            <div class="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
                <section aria-label="Instances détectées" class="flex min-w-0 flex-col gap-6">
                    {move || match status.get() {
                        Status::Loading => view! { <DetectionSkeleton/> }.into_any(),
                        Status::Error(text) => view! {
                            <div role="alert" class="flex flex-col items-start gap-3 py-4">
                                <p class="m-0 text-[14px] text-danger">{text}</p>
                                <p class="m-0 max-w-[52ch] text-[13px] text-neutral-400">"La détection des launchers n'est disponible que dans l'application. Tu peux quand même importer un fichier."</p>
                                <button type="button" on:click=move |_| detect()
                                    class="flex items-center gap-2 rounded-md border border-divider px-3 py-2 text-[13.5px] hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                                    <Icon name="ArrowsClockwise" class="size-4"/>
                                    "Réessayer"
                                </button>
                            </div>
                        }.into_any(),
                        Status::Ready if groups.with(Vec::is_empty) => view! {
                            <div class="flex flex-col gap-2 border-b border-divider pb-8">
                                <h2 class="m-0 text-[18px] font-medium">"Aucune instance trouvée"</h2>
                                <p class="m-0 max-w-[54ch] text-[14px] leading-relaxed text-neutral-300">
                                    "Aucun dossier de Prism, MultiMC, CurseForge, Modrinth, Lunar, GDLauncher, ATLauncher ou du launcher officiel n'a été trouvé sur cette machine. Si ton launcher est installé ailleurs, exporte l'instance en .zip ou .mrpack et importe le fichier."
                                </p>
                            </div>
                        }.into_any(),
                        Status::Ready => groups.get().into_iter().map(|(launcher, items)| view! {
                            <div role="radiogroup" aria-label=launcher.clone() class="flex flex-col">
                                <h2 class="m-0 mb-1 flex items-baseline gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-400">
                                    {launcher.clone()}
                                    <span class="font-mono tabular-nums text-neutral-500">{items.len()}</span>
                                </h2>
                                <div class="flex flex-col divide-y divide-divider border-y border-divider">
                                    {items.into_iter().map(|s| {
                                        let id = s.detected.id.clone();
                                        view! { <SourceRow source=s.clone() selected=Signal::derive(move || selected_id.get().as_ref() == Some(&id)) on_select=Callback::new(move |_| select(s.clone()))/> }
                                    }).collect_view()}
                                </div>
                            </div>
                        }).collect_view().into_any(),
                    }}
                </section>
                <aside aria-label="Import" class="flex flex-col gap-8 lg:sticky lg:top-0 lg:self-start">
                    <section class="flex flex-col gap-4" aria-live="polite">
                        <h2 class=label_class>"Instance à reprendre"</h2>
                        {move || match (result.get(), selected.get()) {
                            (Some(r), _) => view! { <ResultPanel outcome=r on_open=Callback::new(open_profile)/> }.into_any(),
                            (None, Some(s)) => view! {
                                <div class="flex flex-col gap-4">
                                    <dl class="m-0 grid grid-cols-3 gap-4">
                                        <Fact label="Version" value=s.info.as_ref().and_then(|i| i.minecraft_version.clone()).unwrap_or_else(|| "inconnue".into())/>
                                        <Fact label="Loader" value=s.loader().unwrap_or_else(|| "inconnu".into())/>
                                        <Fact label="Mods" value=s.info.as_ref().map(|i| i.mod_count.to_string()).unwrap_or_else(|| "--".into())/>
                                    </dl>
                                    {s.info.as_ref().and_then(|i| i.unsupported_loader.clone()).map(|l| view! {
                                        <p class="m-0 flex items-start gap-2 text-[13px] leading-snug text-danger">
                                            <Icon name="Warning" class="mt-0.5 size-4 shrink-0"/>
                                            {format!("Le loader {l} n'est pas encore géré : l'instance sera lancée sans ses mods.")}
                                        </p>
                                    })}
                                    <div class="flex flex-col gap-2">
                                        <label for="import-name" class="text-[13px] font-medium">"Nom de l'instance"</label>
                                        <input id="import-name" bind:value=name class="w-full rounded-md border border-divider bg-well px-3 py-2 text-[14px] outline-none transition-colors focus:border-accent"/>
                                    </div>
                                    <p class="m-0 text-[12.5px] leading-snug text-neutral-400">"Le dossier est copié : l'instance d'origine n'est ni modifiée ni supprimée."</p>
                                    {move || failure.get().map(|f| view! { <p role="alert" class="m-0 text-[13px] text-danger">{f}</p> })}
                                    <button type="button" on:click=import_instance disabled=move || busy.with(Option::is_some)
                                        class="flex items-center justify-center gap-2 rounded-md bg-accent-700 px-4 py-2.5 text-[14px] font-medium text-on-accent transition-[background-color,transform] hover:bg-accent-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                                        <Show when=move || busy.get() == Some(Busy::Instance)><Icon name="CircleNotch" class="size-4 animate-spin"/></Show>
                                        {move || if busy.get() == Some(Busy::Instance) { "Copie en cours" } else { "Importer l'instance" }}
                                    </button>
                                </div>
                            }.into_any(),
                            (None, None) => view! { <p class="m-0 text-[13.5px] leading-relaxed text-neutral-400">"Choisis une instance dans la liste pour voir ce qui sera repris."</p> }.into_any(),
                        }}
                    </section>
                    <section class="flex flex-col gap-3 border-t border-divider pt-6">
                        <h2 class=label_class>"Depuis un fichier"</h2>
                        <button type="button" on:click=import_file disabled=move || busy.with(Option::is_some)
                            class="flex items-center justify-center gap-2 rounded-md border border-divider px-4 py-2.5 text-[14px] font-medium transition-colors hover:border-accent-700 hover:bg-well disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                            {move || if busy.get() == Some(Busy::File) { view! { <Icon name="CircleNotch" class="size-4 animate-spin"/> }.into_any() } else { view! { <Icon name="FileArrowUp" class="size-4"/> }.into_any() }}
                            {move || if busy.get() == Some(Busy::File) { "Import en cours" } else { "Choisir un fichier" }}
                        </button>
                        <p class="m-0 text-[12.5px] text-neutral-400">"Tu peux aussi déposer un fichier n'importe où dans la fenêtre."</p>
                        <div class="flex gap-2">
                            <input aria-label="Lien du modpack" placeholder="https://cdn.modrinth.com/….mrpack" bind:value=pack_url
                                class="min-w-0 flex-1 rounded-md border border-divider bg-well px-3 py-2 text-[13px] outline-none focus:border-accent"/>
                            <button type="button" on:click=import_url disabled=move || busy.with(Option::is_some) || pack_url.get().trim().is_empty()
                                class="rounded-md border border-divider px-3 py-2 text-[13px] hover:bg-well disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                                "Installer"
                            </button>
                        </div>
                        {move || failure.get().filter(|_| selected.with(Option::is_none)).map(|f| view! { <p role="alert" class="m-0 text-[13px] text-danger">{f}</p> })}
                        <dl class="m-0 flex flex-col gap-1.5">
                            {FORMATS.iter().map(|(ext, from)| view! {
                                <div class="flex items-baseline gap-3 text-[12.5px]">
                                    <dt class="w-[72px] shrink-0 font-mono text-neutral-300">{*ext}</dt>
                                    <dd class="m-0 text-neutral-400">{*from}</dd>
                                </div>
                            }).collect_view()}
                        </dl>
                    </section>
                </aside>
            </div>
        </div>
    }
}

#[component]
fn SourceRow(source: Source, selected: Signal<bool>, on_select: Callback<()>) -> impl IntoView {
    let detail = match &source.info {
        Some(i) => format!("{} · {} mod{}", source.loader().unwrap_or_default(), i.mod_count, if i.mod_count > 1 { "s" } else { "" }),
        None => "non analysée".into(),
    };
    view! {
        <button type="button" role="radio" aria-checked=move || selected.get().to_string() on:click=move |_| on_select.run(())
            class=move || format!("flex items-center gap-4 px-3 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent {}",
                if selected.get() { "bg-accent-900" } else { "hover:bg-well" })>
            <span aria-hidden="true" class=move || format!("grid size-5 shrink-0 place-items-center rounded-full border {}", if selected.get() { "border-accent bg-accent text-on-accent" } else { "border-neutral-600" })>
                <Show when=move || selected.get()><Icon name="Check" weight="bold" class="size-3"/></Show>
            </span>
            <span class="flex min-w-0 flex-1 flex-col gap-px">
                <span class="truncate text-[14.5px] font-medium">{source.display_name()}</span>
                <span class="truncate font-mono text-[11.5px] text-neutral-500">{source.detected.options_path.clone()}</span>
            </span>
            <span class="hidden shrink-0 flex-col items-end gap-px text-right sm:flex">
                <span class="font-mono text-[12.5px] tabular-nums text-ink">{source.info.as_ref().and_then(|i| i.minecraft_version.clone()).unwrap_or_else(|| "version inconnue".into())}</span>
                <span class="text-[12px] text-neutral-400">{detail}</span>
            </span>
        </button>
    }
}

#[component]
fn Fact(label: &'static str, value: String) -> impl IntoView {
    view! {
        <div class="flex min-w-0 flex-col gap-0.5">
            <dt class="text-[11px] uppercase tracking-[0.12em] text-neutral-500">{label}</dt>
            <dd class="m-0 truncate font-mono text-[14px] tabular-nums">{value}</dd>
        </div>
    }
}

#[component]
fn ResultPanel(outcome: Outcome, on_open: Callback<Profile>) -> impl IntoView {
    let created = outcome.profile.clone();
    view! {
        <div class="flex flex-col gap-4">
            <p class="m-0 flex items-center gap-2 text-[14px] font-medium">
                <Icon name="Check" class="size-4 text-accent-300"/>
                {match &created { Some(p) => format!("« {} » est prête.", p.name), None => "Fichier importé.".into() }}
            </p>
            {(!outcome.warnings.is_empty()).then(|| view! {
                <ul class="m-0 flex list-none flex-col gap-2 p-0">
                    {outcome.warnings.iter().map(|w| view! {
                        <li class="flex items-start gap-2 text-[13px] leading-snug text-neutral-300">
                            <Icon name="Warning" class="mt-0.5 size-4 shrink-0 text-danger"/>
                            {w.clone()}
                        </li>
                    }).collect_view()}
                </ul>
            })}
            {created.map(|p| view! {
                <button type="button" on:click=move |_| on_open.run(p.clone())
                    class="flex items-center justify-center gap-2 rounded-md bg-accent-700 px-4 py-2.5 text-[14px] font-medium text-on-accent transition-colors hover:bg-accent-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    "Ouvrir la fiche"
                </button>
            })}
        </div>
    }
}

#[component]
fn DetectionSkeleton() -> impl IntoView {
    view! {
        <div aria-label="Détection en cours" class="flex flex-col gap-3">
            <span class="h-3 w-28 animate-pulse rounded-sm bg-well"></span>
            <div class="flex flex-col divide-y divide-divider border-y border-divider">
                {(0..4).map(|_| view! {
                    <div class="flex items-center gap-4 px-3 py-3.5">
                        <span class="size-5 shrink-0 animate-pulse rounded-full bg-well"></span>
                        <span class="flex flex-1 flex-col gap-1.5">
                            <span class="h-3.5 w-1/3 animate-pulse rounded-sm bg-well"></span>
                            <span class="h-3 w-2/3 animate-pulse rounded-sm bg-well/60"></span>
                        </span>
                    </div>
                }).collect_view()}
            </div>
        </div>
    }
}
