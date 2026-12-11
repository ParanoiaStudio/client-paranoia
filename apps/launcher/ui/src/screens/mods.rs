//! Catalogue Modrinth : mods, modpacks, shaders, packs de ressources et datapacks.

use crate::api;
use crate::icons::Icon;
use crate::state::{app, Screen};
use crate::types::ModSearchHit;
use crate::widgets::{format_count, ScreenHeader};
use leptos::prelude::*;
use leptos::task::spawn_local;
use serde_json::json;
use std::collections::HashSet;

struct Kind {
    kind: &'static str,
    label: &'static str,
    hint: &'static str,
}

const KINDS: [Kind; 5] = [
    Kind { kind: "mod", label: "Mods", hint: "Ajoutés à l'instance choisie, avec leurs dépendances." },
    Kind { kind: "modpack", label: "Modpacks", hint: "Chaque modpack crée sa propre instance, mods compris." },
    Kind { kind: "shader", label: "Shaders", hint: "Rangés dans le dossier shaderpacks de l'instance." },
    Kind { kind: "resourcepack", label: "Packs de ressources", hint: "Rangés dans le dossier resourcepacks de l'instance." },
    Kind { kind: "datapack", label: "Datapacks", hint: "Rangés dans le dossier datapacks de l'instance." },
];
const PAGE_SIZE: u32 = 20;

#[derive(Clone, PartialEq)]
enum Status {
    Loading,
    Ready,
    Error(String),
}

#[derive(Clone)]
struct Notice {
    ok: bool,
    text: String,
    open_profile_id: Option<String>,
}

fn message(e: crate::tauri::CommandError, fallback: &str) -> String {
    if e.message.is_empty() { fallback.into() } else { e.message }
}

#[component]
pub fn ModsScreen() -> impl IntoView {
    let state = app();
    let kind = state.mods_kind;
    let profile = Memo::new(move |_| state.main_profile());
    let is_modpack = move || kind.get() == "modpack";
    let needs_profile = move || !is_modpack();
    let query = RwSignal::new(String::new());
    let hits = RwSignal::new(Vec::<ModSearchHit>::new());
    let total = RwSignal::new(0u64);
    let status = RwSignal::new(Status::Loading);
    let loading_more = RwSignal::new(false);
    let installed = RwSignal::new(HashSet::<String>::new());
    let busy_id = RwSignal::new(None::<String>);
    let notice = RwSignal::new(None::<Notice>);
    let details = RwSignal::new(None::<ModSearchHit>);
    let request_id = StoredValue::new(0u32);

    let game_version = move || needs_profile().then(|| profile.get().map(|p| p.minecraft_version)).flatten();
    let search_loader = move || (kind.get() == "mod").then(|| "fabric".to_string());

    let run_search = move || {
        let id = request_id.get_value() + 1;
        request_id.set_value(id);
        status.set(Status::Loading);
        let (q, gv, loader, k) = (query.get_untracked(), game_version(), search_loader(), kind.get_untracked());
        spawn_local(async move {
            let result = api::search_mods(&q, gv, loader, &k, PAGE_SIZE, 0).await;
            if request_id.get_value() != id {
                return;
            }
            match result {
                Ok(r) => {
                    hits.set(r.hits);
                    total.set(r.total);
                    status.set(Status::Ready);
                }
                Err(e) => status.set(Status::Error(message(e, "Recherche Modrinth impossible"))),
            }
        });
    };

    let debounce = StoredValue::new(0u32);
    Effect::new(move |_| {
        query.track();
        game_version();
        if needs_profile() && profile.with(Option::is_none) {
            return;
        }
        let id = debounce.get_value() + 1;
        debounce.set_value(id);
        crate::util::after(260, move || {
            if debounce.get_value() == id {
                run_search();
            }
        });
    });

    Effect::new(move |_| {
        installed.set(HashSet::new());
        let (Some(p), k) = (profile.get(), kind.get()) else { return };
        if k == "modpack" {
            return;
        }
        spawn_local(async move {
            if let Ok(items) = api::installed_mods(&p.id, &k).await {
                if kind.get_untracked() == k {
                    installed.set(items.into_iter().filter_map(|i| i.project_id).collect());
                }
            }
        });
    });

    let load_more = move |_| {
        loading_more.set(true);
        let (q, gv, loader, k, offset) = (query.get_untracked(), game_version(), search_loader(), kind.get_untracked(), hits.with_untracked(Vec::len) as u32);
        spawn_local(async move {
            match api::search_mods(&q, gv, loader, &k, PAGE_SIZE, offset).await {
                Ok(r) => hits.update(|current| {
                    for h in r.hits {
                        if !current.iter().any(|c| c.project_id == h.project_id) {
                            current.push(h);
                        }
                    }
                }),
                Err(e) => notice.set(Some(Notice { ok: false, text: message(e, "Chargement impossible"), open_profile_id: None })),
            }
            loading_more.set(false);
        });
    };

    let install = move |hit: ModSearchHit| {
        busy_id.set(Some(hit.project_id.clone()));
        notice.set(None);
        let k = kind.get_untracked();
        let target = profile.get_untracked();
        spawn_local(async move {
            let result: Result<Notice, String> = async {
                if k == "modpack" {
                    let created = api::install_modpack(&hit.project_id, None, Some(hit.title.clone())).await.map_err(|e| message(e, "Installation impossible"))?;
                    if let Ok(list) = api::profiles().await {
                        state.profiles.set(list);
                    }
                    let warnings = if created.warnings.is_empty() { String::new() } else { format!(" {}", created.warnings.join(" ")) };
                    return Ok(Notice { ok: true, text: format!("« {} » est installée.{warnings}", created.name), open_profile_id: Some(created.id) });
                }
                let p = target.ok_or("Crée d'abord une instance pour y installer du contenu.")?;
                let loader = (k == "mod").then(|| "fabric".to_string());
                let fail = |e| message(e, "Installation impossible");
                let mut versions = api::project_versions(&hit.project_id, Some(p.minecraft_version.clone()), loader.clone()).await.map_err(fail)?;
                if versions.is_empty() && k == "mod" {
                    versions = api::project_versions(&hit.project_id, None, loader.clone()).await.map_err(fail)?;
                }
                if versions.is_empty() {
                    versions = api::project_versions(&hit.project_id, None, None).await.map_err(fail)?;
                }
                let version = versions.into_iter().next().ok_or_else(|| format!("Aucune version téléchargeable pour « {} ».", hit.title))?;
                let result = api::install_mod(json!({
                    "profileId": p.id, "projectId": hit.project_id, "versionId": version.version_id,
                    "gameVersion": p.minecraft_version, "loader": loader, "projectType": k,
                }))
                .await
                .map_err(fail)?;
                installed.update(|s| {
                    s.insert(hit.project_id.clone());
                });
                let deps = result["dependencies"].as_array().map_or(0, Vec::len);
                let deps = if deps > 0 { format!(", avec {deps} dépendance{}", if deps > 1 { "s" } else { "" }) } else { String::new() };
                Ok(Notice { ok: true, text: format!("{} est installé sur « {} »{deps}.", hit.title, p.name), open_profile_id: Some(p.id) })
            }
            .await;
            match result {
                Ok(n) => notice.set(Some(n)),
                Err(text) => {
                    notice.set(Some(Notice { ok: false, text: text.clone(), open_profile_id: None }));
                    state.set_error(text);
                }
            }
            busy_id.set(None);
        });
    };

    let current = move || KINDS.iter().find(|k| k.kind == kind.get()).unwrap_or(&KINDS[0]);
    let remaining = move || total.get().saturating_sub(hits.with(Vec::len) as u64);
    let open_profile = move |id: String| state.open_profile(id);

    view! {
        <div class="flex min-h-0 flex-1 flex-col gap-5 overflow-auto p-6">
            <ScreenHeader title="Mods et modpacks" subtitle="Le catalogue Modrinth. Le contenu déjà installé se gère sur la fiche de chaque profil."/>
            <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-divider">
                <div role="tablist" aria-label="Type de contenu" class="flex flex-wrap gap-1">
                    {KINDS.iter().map(|k| {
                        let selected = move || kind.get() == k.kind;
                        view! {
                            <button type="button" role="tab" aria-selected=move || selected().to_string()
                                on:click=move |_| { kind.set(k.kind.into()); notice.set(None); }
                                class=move || format!("relative px-3 py-2.5 text-[13.5px] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent {}",
                                    if selected() { "text-ink" } else { "text-neutral-400 hover:text-ink" })>
                                {k.label}
                                <Show when=selected><span class="absolute inset-x-0 -bottom-px h-[2px] bg-accent"></span></Show>
                            </button>
                        }
                    }).collect_view()}
                </div>
                <Show when=move || needs_profile() && !state.profiles.with(Vec::is_empty)>
                    <label class="flex items-center gap-2 pb-2 text-[13px] text-neutral-300">
                        "Installer dans"
                        <select prop:value=move || profile.get().map(|p| p.id).unwrap_or_default() on:change=move |e| state.selected.set(event_target_value(&e))
                            class="max-w-[220px] cursor-pointer truncate rounded-md border border-divider bg-well px-2.5 py-1.5 text-[13px] text-ink outline-none transition-colors focus:border-accent">
                            {move || state.profiles.get().into_iter().map(|p| {
                                let sel = profile.with_untracked(|c| c.as_ref().map(|c| c.id.clone())) == Some(p.id.clone());
                                view! { <option value=p.id selected=sel>{format!("{} ({})", p.name, p.minecraft_version)}</option> }
                            }).collect_view()}
                        </select>
                    </label>
                </Show>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-3">
                <label class="relative min-w-[240px] flex-1 sm:max-w-[420px]">
                    <span class="sr-only">"Rechercher dans le catalogue"</span>
                    <span aria-hidden="true" class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"><Icon name="MagnifyingGlass" class="size-4"/></span>
                    <input bind:value=query placeholder=move || format!("Chercher parmi les {}", current().label.to_lowercase())
                        class="w-full rounded-md border border-divider bg-well py-2 pl-9 pr-3 text-[14px] outline-none transition-colors focus:border-accent"/>
                </label>
                <p class="m-0 text-[12.5px] text-neutral-400">
                    {move || current().hint}
                    {move || needs_profile().then(|| profile.get()).flatten().map(|p| view! { <span class="font-mono tabular-nums">{format!(" Compatible {}.", p.minecraft_version)}</span> })}
                </p>
            </div>
            <div aria-live="polite">
                {move || notice.get().map(|n| {
                    let open_id = n.open_profile_id.clone();
                    view! {
                        <div role=if n.ok { "status" } else { "alert" }
                            class=format!("flex flex-wrap items-center gap-x-4 gap-y-2 py-1 text-[13.5px] {}", if n.ok { "text-neutral-200" } else { "text-danger" })>
                            <span class="flex items-center gap-2">
                                {if n.ok { view! { <Icon name="Check" class="size-4 shrink-0 text-accent-300"/> }.into_any() } else { view! { <Icon name="Warning" class="size-4 shrink-0"/> }.into_any() }}
                                {n.text}
                            </span>
                            {open_id.map(|id| view! {
                                <button type="button" on:click=move |_| open_profile(id.clone())
                                    class="rounded-md border border-divider px-2.5 py-1 text-[12.5px] font-medium text-ink hover:border-accent-700 hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                                    "Ouvrir la fiche"
                                </button>
                            })}
                        </div>
                    }
                })}
            </div>
            {move || if needs_profile() && state.profiles.with(Vec::is_empty) {
                view! {
                    <div class="flex flex-col items-start gap-3 py-10">
                        <p class="m-0 text-[15px] font-medium">"Aucune instance pour recevoir du contenu."</p>
                        <p class="m-0 max-w-[52ch] text-[13.5px] leading-relaxed text-neutral-400">"Crée une instance, ou installe un modpack : il arrive avec sa propre instance."</p>
                        <div class="flex gap-3">
                            <button type="button" on:click=move |_| kind.set("modpack".into())
                                class="rounded-md bg-accent-700 px-4 py-2 text-[13.5px] font-medium text-accent-100 hover:bg-accent-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                                "Voir les modpacks"
                            </button>
                            <button type="button" on:click=move |_| state.screen.set(Screen::Versions)
                                class="rounded-md border border-divider px-4 py-2 text-[13.5px] font-medium hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                                "Aller aux profils"
                            </button>
                        </div>
                    </div>
                }.into_any()
            } else {
                match status.get() {
                    Status::Loading => view! { <ResultsSkeleton/> }.into_any(),
                    Status::Error(text) => view! {
                        <div role="alert" class="flex flex-col items-start gap-3 py-8">
                            <p class="m-0 text-[14px] text-danger">{text}</p>
                            <button type="button" on:click=move |_| run_search()
                                class="flex items-center gap-2 rounded-md border border-divider px-3 py-2 text-[13.5px] hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                                <Icon name="ArrowsClockwise" class="size-4"/>
                                "Réessayer"
                            </button>
                        </div>
                    }.into_any(),
                    Status::Ready if hits.with(Vec::is_empty) => view! {
                        <div class="flex flex-col gap-1 py-10">
                            <p class="m-0 text-[15px] font-medium">{move || { let q = query.get(); if q.is_empty() { "Aucun résultat.".to_string() } else { format!("Aucun résultat pour « {q} ».") } }}</p>
                            <p class="m-0 text-[13.5px] text-neutral-400">
                                {move || match needs_profile().then(|| profile.get()).flatten() {
                                    Some(p) => format!("Rien n'existe pour la {} avec ces mots. Essaie une autre instance ou un terme plus court.", p.minecraft_version),
                                    None => "Essaie un terme plus court.".to_string(),
                                }}
                            </p>
                        </div>
                    }.into_any(),
                    Status::Ready => view! {
                        <ul class="m-0 flex list-none flex-col divide-y divide-divider p-0">
                            <For each=move || hits.get() key=|h| h.project_id.clone() let:hit>
                                <ResultRow hit=hit installed=installed busy_id=busy_id is_modpack=Signal::derive(is_modpack)
                                    on_install=Callback::new(install) on_details=Callback::new(move |h| details.set(Some(h)))/>
                            </For>
                        </ul>
                        <Show when=move || { remaining() > 0 }>
                            <button type="button" on:click=load_more disabled=move || loading_more.get()
                                class="flex items-center gap-2 self-start rounded-md border border-divider px-4 py-2 text-[13.5px] font-medium transition-colors hover:bg-well disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                                <Show when=move || loading_more.get()><Icon name="CircleNotch" class="size-4 animate-spin"/></Show>
                                "Afficher la suite"
                                <span class="font-mono tabular-nums text-neutral-400">{move || format!("{} restants", format_count(remaining()))}</span>
                            </button>
                        </Show>
                    }.into_any(),
                }
            }}
            {move || details.get().map(|hit| {
                let id = hit.project_id.clone();
                let (id1, id2) = (id.clone(), id);
                view! {
                    <crate::screens::mod_details::ModDetailsModal hit=hit on_close=Callback::new(move |_| details.set(None))
                        on_install=Callback::new(install)
                        installing=Signal::derive(move || busy_id.get().as_ref() == Some(&id1))
                        installed=Signal::derive(move || installed.with(|s| s.contains(&id2)))
                        game_version=game_version() loader=search_loader()/>
                }
            })}
        </div>
    }
}

#[component]
fn ResultRow(
    hit: ModSearchHit,
    installed: RwSignal<HashSet<String>>,
    busy_id: RwSignal<Option<String>>,
    is_modpack: Signal<bool>,
    on_install: Callback<ModSearchHit>,
    on_details: Callback<ModSearchHit>,
) -> impl IntoView {
    let id = hit.project_id.clone();
    let id2 = id.clone();
    let is_installed = Memo::new(move |_| installed.with(|s| s.contains(&id)));
    let busy = Memo::new(move |_| busy_id.get().as_ref() == Some(&id2));
    let (h1, h2) = (hit.clone(), hit.clone());
    view! {
        <li class="flex items-start gap-4 py-4">
            <button type="button" on:click=move |_| on_details.run(h1.clone()) aria-label=format!("Détails de {}", hit.title)
                class="flex min-w-0 flex-1 items-start gap-4 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
                <span class="grid size-12 shrink-0 place-items-center overflow-hidden rounded-sm bg-well text-neutral-400">
                    {match hit.icon_url.clone() {
                        Some(url) => view! { <img src=url alt="" loading="lazy" class="size-full object-cover"/> }.into_any(),
                        None => view! { <Icon name="Package" class="size-5"/> }.into_any(),
                    }}
                </span>
                <span class="flex min-w-0 flex-col gap-1">
                    <span class="flex flex-wrap items-baseline gap-x-2">
                        <span class="text-[14.5px] font-medium">{hit.title.clone()}</span>
                        <span class="text-[12.5px] text-neutral-400">{format!("par {}", hit.author)}</span>
                    </span>
                    <span class="line-clamp-2 max-w-[70ch] text-[13px] leading-snug text-neutral-300">{hit.description.clone()}</span>
                    <span class="flex flex-wrap gap-x-3 text-[12px] text-neutral-500">
                        <span class="font-mono tabular-nums">{format!("{} téléchargements", format_count(hit.downloads))}</span>
                        {hit.categories.iter().take(3).map(|c| view! { <span>{c.clone()}</span> }).collect_view()}
                    </span>
                </span>
            </button>
            <button type="button" on:click=move |_| on_install.run(h2.clone()) disabled=move || busy_id.with(Option::is_some) || is_installed.get()
                class=move || format!("flex h-9 shrink-0 items-center gap-2 rounded-md border px-3.5 text-[13px] font-medium transition-[background-color,border-color,transform] active:scale-[0.98] disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent {}",
                    if is_installed.get() { "border-transparent text-neutral-400" } else { "border-divider hover:border-accent-700 hover:bg-well disabled:opacity-50" })>
                {move || if busy.get() {
                    view! { <Icon name="CircleNotch" class="size-4 animate-spin"/> }.into_any()
                } else if is_installed.get() {
                    view! { <Icon name="Check" class="size-4 text-accent-300"/> }.into_any()
                } else {
                    view! { <Icon name="DownloadSimple" class="size-4"/> }.into_any()
                }}
                {move || match (busy.get(), is_installed.get(), is_modpack.get()) {
                    (true, _, true) => "Installation du pack",
                    (true, _, false) => "Installation",
                    (false, true, _) => "Installé",
                    (false, false, true) => "Créer l'instance",
                    (false, false, false) => "Installer",
                }}
            </button>
        </li>
    }
}

#[component]
fn ResultsSkeleton() -> impl IntoView {
    view! {
        <ul aria-label="Chargement des résultats" class="m-0 flex list-none flex-col divide-y divide-divider p-0">
            {(0..6).map(|_| view! {
                <li class="flex items-start gap-4 py-4">
                    <span class="size-12 shrink-0 animate-pulse rounded-sm bg-well"></span>
                    <span class="flex flex-1 flex-col gap-2">
                        <span class="h-3.5 w-1/4 animate-pulse rounded-sm bg-well"></span>
                        <span class="h-3 w-3/5 animate-pulse rounded-sm bg-well/60"></span>
                        <span class="h-3 w-1/3 animate-pulse rounded-sm bg-well/40"></span>
                    </span>
                </li>
            }).collect_view()}
        </ul>
    }
}
