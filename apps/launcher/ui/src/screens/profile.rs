//! Fiche d'une instance : en-tête, favori, Jouer, contenu installé par type, réglages.

use crate::api;
use crate::icons::Icon;
use crate::overlays::instance_settings::InstanceSettings;
use crate::state::{app, Screen};
use crate::types::InstalledMod;
use crate::widgets::{format_bytes, last_played_label, loader_label};
use leptos::prelude::*;
use leptos::task::spawn_local;
use std::collections::HashMap;

struct Tab {
    kind: &'static str,
    label: &'static str,
    empty: &'static str,
}

const TABS: [Tab; 4] = [
    Tab { kind: "mod", label: "Mods", empty: "Aucun mod sur cette instance." },
    Tab { kind: "shader", label: "Shaders", empty: "Aucun shader sur cette instance." },
    Tab { kind: "resourcepack", label: "Packs de ressources", empty: "Aucun pack de ressources sur cette instance." },
    Tab { kind: "datapack", label: "Datapacks", empty: "Aucun datapack sur cette instance." },
];

#[derive(Clone, PartialEq)]
enum Status {
    Loading,
    Ready,
    Error(String),
}

pub fn locale_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    js_sys::JsString::from(a).locale_compare(b, &js_sys::Array::of1(&"fr".into()), &js_sys::Object::new()).cmp(&0)
}

#[component]
pub fn ProfileScreen() -> impl IntoView {
    let state = app();
    let profile = Memo::new(move |_| state.main_profile().unwrap_or_default());
    let id = profile.get_untracked().id;
    let tab = RwSignal::new("mod");
    let settings_open = RwSignal::new(false);
    let content = RwSignal::new(HashMap::<&'static str, Vec<InstalledMod>>::new());
    let status = RwSignal::new(Status::Loading);
    let query = RwSignal::new(String::new());

    let load = {
        let id = id.clone();
        move || {
            let id = id.clone();
            status.set(Status::Loading);
            spawn_local(async move {
                let (a, b, c, d) = futures::join!(
                    api::installed_mods(&id, "mod"),
                    api::installed_mods(&id, "shader"),
                    api::installed_mods(&id, "resourcepack"),
                    api::installed_mods(&id, "datapack")
                );
                match (a, b, c, d) {
                    (Ok(a), Ok(b), Ok(c), Ok(d)) => {
                        content.set(HashMap::from([("mod", a), ("shader", b), ("resourcepack", c), ("datapack", d)]));
                        status.set(Status::Ready);
                    }
                    (Err(e), ..) | (_, Err(e), ..) | (_, _, Err(e), _) | (.., Err(e)) => {
                        status.set(Status::Error(if e.message.is_empty() { "Lecture du contenu impossible".into() } else { e.message }));
                    }
                }
            });
        }
    };
    load();
    let load = StoredValue::new(load);

    let items = move || content.with(|c| c.get(tab.get()).cloned().unwrap_or_default());
    let visible = move || {
        let q = query.get().trim().to_lowercase();
        let mut list: Vec<InstalledMod> = items()
            .into_iter()
            .filter(|m| q.is_empty() || m.name.as_deref().unwrap_or(&m.file_name).to_lowercase().contains(&q) || m.file_name.to_lowercase().contains(&q))
            .collect();
        list.sort_by(|a, b| locale_cmp(a.name.as_deref().unwrap_or(&a.file_name), b.name.as_deref().unwrap_or(&b.file_name)));
        list
    };
    let current = move || TABS.iter().find(|t| t.kind == tab.get()).unwrap_or(&TABS[0]);
    let browse = move || {
        state.mods_kind.set(tab.get_untracked().to_string());
        state.screen.set(Screen::Mods);
    };

    view! {
        <div class="flex min-h-0 flex-1 flex-col overflow-auto">
            <div class="flex items-center justify-between gap-3 px-6 pt-5">
                <button type="button" on:click=move |_| state.screen.set(Screen::Versions)
                    class="-ml-2 flex items-center gap-2 rounded-md px-2 py-1.5 text-[13.5px] text-neutral-300 transition-colors hover:bg-well hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    <Icon name="ArrowLeft" class="size-4"/>
                    "Profils"
                </button>
                <button type="button" aria-label="Réglages de l'instance" aria-haspopup="dialog" aria-expanded=move || settings_open.get().to_string()
                    on:click=move |_| settings_open.set(true)
                    class="group grid size-10 place-items-center rounded-md text-neutral-300 transition-colors hover:bg-well hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    <Icon name="GearSix" class="size-[22px] transition-transform duration-500 ease-out group-hover:rotate-90"/>
                </button>
            </div>
            <header class="grid grid-cols-1 gap-6 border-b border-divider px-6 pb-7 pt-4 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-end md:gap-8">
                <span class="font-mono text-[48px] font-medium leading-none tracking-tighter tabular-nums md:text-[64px]">{move || profile.get().minecraft_version}</span>
                <div class="flex min-w-0 flex-col gap-1.5">
                    <h1 class="m-0 flex items-center gap-2 truncate text-[24px] font-medium tracking-[-0.01em]">{move || profile.get().name}</h1>
                    <p class="m-0 text-[13px] text-neutral-400">
                        {move || { let p = profile.get(); format!("{} · {} Go · {} · {}", loader_label(&p.profile_type_id), (p.ram_mb as f64 / 1024.0).round(), p.resolution, last_played_label(&p).to_lowercase()) }}
                    </p>
                </div>
                <div class="flex items-center gap-2">
                    <button type="button" on:click=move |_| state.favorite_profile(profile.get_untracked().id)
                        aria-pressed=move || profile.get().favorite.to_string()
                        aria-label=move || if profile.get().favorite { "Retirer des favoris" } else { "Mettre en favori" }
                        class="grid size-10 place-items-center rounded-md border border-divider text-neutral-300 transition-colors hover:bg-well hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                        {move || if profile.get().favorite {
                            view! { <Icon name="Star" weight="fill" class="size-4 text-accent-300"/> }.into_any()
                        } else {
                            view! { <Icon name="Star" class="size-4"/> }.into_any()
                        }}
                    </button>
                    <button type="button" on:click=move |_| state.play(profile.get_untracked()) disabled=move || state.running.get()
                        class="flex h-10 items-center gap-2 rounded-md bg-accent-700 px-5 text-[14px] font-medium text-on-accent transition-[background-color,transform] hover:bg-accent-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                        {move || if state.running.get() {
                            view! { <Icon name="CircleNotch" class="size-4 animate-spin"/> "En cours" }.into_any()
                        } else {
                            view! { <Icon name="Play" weight="fill" class="size-4"/> "Jouer" }.into_any()
                        }}
                    </button>
                </div>
            </header>
            <section aria-label="Contenu de l'instance" class="flex flex-col gap-4 px-6 py-5">
                <div class="flex flex-wrap items-end justify-between gap-3 border-b border-divider">
                    <div role="tablist" aria-label="Type de contenu" class="flex flex-wrap gap-1">
                        {TABS.iter().map(|t| {
                            let selected = move || tab.get() == t.kind;
                            view! {
                                <button type="button" role="tab" aria-selected=move || selected().to_string() on:click=move |_| tab.set(t.kind)
                                    class=move || format!("relative flex items-baseline gap-1.5 px-3 py-2.5 text-[13.5px] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent {}",
                                        if selected() { "text-ink" } else { "text-neutral-400 hover:text-ink" })>
                                    {t.label}
                                    <span class="font-mono text-[11.5px] tabular-nums text-neutral-500">
                                        {move || if status.get() == Status::Ready { content.with(|c| c.get(t.kind).map_or(0, Vec::len)).to_string() } else { String::new() }}
                                    </span>
                                    <Show when=selected>
                                        <span class="absolute inset-x-0 -bottom-px h-[2px] bg-accent"></span>
                                    </Show>
                                </button>
                            }
                        }).collect_view()}
                    </div>
                    <div class="flex items-center gap-2 pb-2">
                        <label class="relative">
                            <span class="sr-only">"Filtrer le contenu installé"</span>
                            <span aria-hidden="true" class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-500"><Icon name="MagnifyingGlass" class="size-3.5"/></span>
                            <input bind:value=query placeholder="Filtrer"
                                class="w-[180px] rounded-md border border-divider bg-well py-1.5 pl-8 pr-3 text-[13px] outline-none transition-colors focus:border-accent"/>
                        </label>
                        <button type="button" on:click=move |_| browse()
                            class="flex items-center gap-1.5 rounded-md border border-divider px-3 py-1.5 text-[13px] font-medium transition-colors hover:border-accent-700 hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                            <Icon name="Plus" class="size-3.5"/>
                            "Ajouter"
                        </button>
                    </div>
                </div>
                <div role="tabpanel" aria-label=move || current().label>
                    {move || match status.get() {
                        Status::Loading => view! { <ContentSkeleton/> }.into_any(),
                        Status::Error(text) => view! {
                            <div role="alert" class="flex flex-col items-start gap-3 py-8">
                                <p class="m-0 text-[14px] text-danger">{text}</p>
                                <button type="button" on:click=move |_| load.with_value(|l| l())
                                    class="flex items-center gap-2 rounded-md border border-divider px-3 py-2 text-[13.5px] hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                                    <Icon name="ArrowsClockwise" class="size-4"/>
                                    "Réessayer"
                                </button>
                            </div>
                        }.into_any(),
                        Status::Ready if items().is_empty() => view! {
                            <div class="flex flex-col items-start gap-3 py-10">
                                <p class="m-0 text-[15px] font-medium">{current().empty}</p>
                                <p class="m-0 max-w-[52ch] text-[13.5px] leading-relaxed text-neutral-400">
                                    {if tab.get() == "mod" {
                                        format!("Ajoute des mods compatibles avec {} depuis Modrinth. Les dépendances sont installées avec eux.", profile.get().minecraft_version)
                                    } else {
                                        "Ajoute-en depuis Modrinth : ils seront rangés dans le bon dossier de l'instance.".to_string()
                                    }}
                                </p>
                                <button type="button" on:click=move |_| browse()
                                    class="flex items-center gap-2 rounded-md bg-accent-700 px-4 py-2 text-[13.5px] font-medium text-on-accent transition-colors hover:bg-accent-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                                    <Icon name="Plus" class="size-4"/>
                                    "Parcourir le catalogue"
                                </button>
                            </div>
                        }.into_any(),
                        Status::Ready if visible().is_empty() => view! {
                            <p class="m-0 py-10 text-[13.5px] text-neutral-400">{format!("Rien ne correspond à « {} ».", query.get())}</p>
                        }.into_any(),
                        Status::Ready => {
                            let kind = tab.get();
                            let id = id.clone();
                            view! {
                                <ul class="m-0 flex list-none flex-col divide-y divide-divider p-0">
                                    <For each=visible key=|m| (m.file_name.clone(), m.enabled) let:item>
                                        <ContentRow item=item kind=kind profile_id=id.clone() content=content/>
                                    </For>
                                </ul>
                            }.into_any()
                        }
                    }}
                </div>
            </section>
            <InstanceSettings open=settings_open profile=profile/>
        </div>
    }
}

#[component]
fn ContentRow(item: InstalledMod, kind: &'static str, profile_id: String, content: RwSignal<HashMap<&'static str, Vec<InstalledMod>>>) -> impl IntoView {
    let busy = RwSignal::new(false);
    let confirming = RwSignal::new(false);
    let error = RwSignal::new(None::<String>);
    Effect::new(move |_| {
        if confirming.get() {
            crate::util::after(3500, move || confirming.set(false));
        }
    });
    let file = item.file_name.clone();
    let title = item.name.clone().unwrap_or_else(|| {
        let lower = file.to_lowercase();
        let mut t = file.clone();
        for ext in [".jar.disabled", ".zip.disabled", ".jar", ".zip"] {
            if lower.ends_with(ext) {
                t.truncate(file.len() - ext.len());
                break;
            }
        }
        t
    });
    let enabled = item.enabled;
    let (pid, f) = (profile_id.clone(), file.clone());
    let toggle = move |_| {
        let (pid, f) = (pid.clone(), f.clone());
        busy.set(true);
        error.set(None);
        spawn_local(async move {
            match api::toggle_mod(&pid, &f, kind).await {
                Ok(next) => content.update(|c| {
                    if let Some(list) = c.get_mut(kind) {
                        for i in list.iter_mut().filter(|i| i.file_name == f) {
                            *i = next.clone();
                        }
                    }
                }),
                Err(e) => error.set(Some(if e.message.is_empty() { "Changement impossible".into() } else { e.message })),
            }
            busy.set(false);
        });
    };
    let (pid, f) = (profile_id, file.clone());
    let remove = move |_| {
        if !confirming.get_untracked() {
            confirming.set(true);
            return;
        }
        let (pid, f) = (pid.clone(), f.clone());
        busy.set(true);
        error.set(None);
        spawn_local(async move {
            match api::remove_mod(&pid, &f, kind).await {
                Ok(()) => content.update(|c| {
                    if let Some(list) = c.get_mut(kind) {
                        list.retain(|i| i.file_name != f);
                    }
                }),
                Err(e) => {
                    error.set(Some(if e.message.is_empty() { "Suppression impossible".into() } else { e.message }));
                    busy.set(false);
                }
            }
        });
    };
    let t1 = title.clone();
    let t2 = title.clone();
    view! {
        <li class=format!("flex items-center gap-4 py-3 transition-opacity {}", if enabled { "" } else { "opacity-55" })>
            <span class="grid size-10 shrink-0 place-items-center overflow-hidden rounded-sm bg-well text-neutral-400">
                {match item.icon_url.clone() {
                    Some(url) => view! { <img src=url alt="" loading="lazy" class="size-full object-cover"/> }.into_any(),
                    None => view! { <Icon name="Package" class="size-[18px]"/> }.into_any(),
                }}
            </span>
            <span class="flex min-w-0 flex-1 flex-col gap-px">
                <span class="truncate text-[14px] font-medium">{title.clone()}</span>
                <span class="truncate font-mono text-[11.5px] text-neutral-500">{file}</span>
                {move || error.get().map(|e| view! { <span role="alert" class="text-[12px] text-danger">{e}</span> })}
            </span>
            <span class="hidden shrink-0 font-mono text-[12px] tabular-nums text-neutral-400 sm:block">{format_bytes(item.size)}</span>
            <button type="button" role="switch" aria-checked=enabled.to_string()
                aria-label=format!("{} {t1}", if enabled { "Désactiver" } else { "Activer" })
                disabled=move || busy.get() on:click=toggle
                class=format!("relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent {}", if enabled { "bg-accent-600" } else { "bg-neutral-700" })>
                <span class=format!("absolute left-0.5 top-0.5 size-4 rounded-full bg-ink transition-transform {}", if enabled { "translate-x-4" } else { "" })></span>
            </button>
            <button type="button" disabled=move || busy.get() on:click=remove
                aria-label=move || if confirming.get() { format!("Confirmer la suppression de {t2}") } else { format!("Supprimer {t2}") }
                class=move || format!("grid h-8 shrink-0 place-items-center rounded-md px-2 text-[12.5px] transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger {}",
                    if confirming.get() { "bg-danger-dim text-ink" } else { "w-8 text-neutral-500 hover:bg-well hover:text-danger" })>
                {move || if confirming.get() { "Supprimer ?".into_any() } else { view! { <Icon name="Trash" class="size-4"/> }.into_any() }}
            </button>
        </li>
    }
}

#[component]
fn ContentSkeleton() -> impl IntoView {
    view! {
        <ul aria-label="Chargement" class="m-0 flex list-none flex-col divide-y divide-divider p-0">
            {(0..6).map(|_| view! {
                <li class="flex items-center gap-4 py-3">
                    <span class="size-10 shrink-0 animate-pulse rounded-sm bg-well"></span>
                    <span class="flex flex-1 flex-col gap-1.5">
                        <span class="h-3.5 w-1/3 animate-pulse rounded-sm bg-well"></span>
                        <span class="h-3 w-1/2 animate-pulse rounded-sm bg-well/60"></span>
                    </span>
                </li>
            }).collect_view()}
        </ul>
    }
}
