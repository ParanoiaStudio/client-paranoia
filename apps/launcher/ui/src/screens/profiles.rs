//! Liste des profils : instance courante, autres instances, ajout (zéro, modpack, autre launcher).

use crate::api;
use crate::icons::Icon;
use crate::state::{app, Screen};
use crate::types::Profile;
use crate::widgets::{last_played_label, loader_label, ScreenHeader};
use leptos::prelude::*;
use leptos::task::spawn_local;
use std::collections::HashMap;

/// Nombre de mods par profil ; `None` dans la table = échec, absent = en cours.
fn mod_counts(profiles: Memo<Vec<Profile>>) -> RwSignal<HashMap<String, Option<usize>>> {
    let counts = RwSignal::new(HashMap::new());
    Effect::new(move |_| {
        for p in profiles.get() {
            spawn_local(async move {
                let n = api::installed_mods(&p.id, "mod").await.ok().map(|m| m.len());
                counts.update(|c| {
                    c.insert(p.id, n);
                });
            });
        }
    });
    counts
}

fn count_text(c: Option<Option<usize>>, plural: bool) -> String {
    match c {
        None => String::new(),
        Some(None) => "--".into(),
        Some(Some(n)) if plural => format!("{n} mod{}", if n > 1 { "s" } else { "" }),
        Some(Some(n)) => n.to_string(),
    }
}

#[component]
pub fn ProfilesScreen() -> impl IntoView {
    let state = app();
    let profiles = Memo::new(move |_| state.profiles.get());
    let counts = mod_counts(profiles);
    let active = Memo::new(move |_| state.main_profile());
    let others = move || {
        let id = active.get().map(|p| p.id);
        profiles.get().into_iter().filter(|p| Some(&p.id) != id.as_ref()).collect::<Vec<_>>()
    };
    let subtitle = Signal::derive(move || match profiles.with(Vec::len) {
        0 => "Aucune instance pour le moment.".to_string(),
        n => format!("{n} instance{} sur cette machine, la dernière jouée en premier.", if n > 1 { "s" } else { "" }),
    });

    view! {
        <div class="flex min-h-0 flex-1 flex-col gap-8 overflow-auto p-6">
            <ScreenHeader title="Profils" subtitle=subtitle/>
            <div class="grid min-h-0 grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
                <div class="flex min-w-0 flex-col gap-8">
                    {move || match active.get() {
                        Some(p) => view! { <ActiveProfile profile=p counts=counts/> }.into_any(),
                        None => view! { <EmptyProfiles/> }.into_any(),
                    }}
                    <Show when=move || !others().is_empty()>
                        <section aria-label="Autres instances">
                            <h2 class="m-0 mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-400">"Autres instances"</h2>
                            <ul class="m-0 flex list-none flex-col divide-y divide-divider border-y border-divider p-0">
                                <For each=move || others().into_iter().enumerate() key=|(_, p)| (p.id.clone(), p.updated_at.clone(), p.favorite, p.last_played_at.clone()) let:((index, profile))>
                                    <li class="list-in" style=format!("animation-delay: {}ms", index * 40)>
                                        <ProfileRow profile=profile counts=counts/>
                                    </li>
                                </For>
                            </ul>
                        </section>
                    </Show>
                </div>
                <aside aria-label="Ajouter une instance" class="flex flex-col lg:sticky lg:top-0 lg:self-start">
                    <h2 class="m-0 mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-400">"Ajouter une instance"</h2>
                    <div class="flex flex-col divide-y divide-divider border-y border-divider">
                        <AddAction icon="Plus" title="Partir de zéro" text="Choisis une version de Minecraft et un loader."
                            on_click=Callback::new(move |_| crate::overlays::open_creation())/>
                        <AddAction icon="Package" title="Un modpack Modrinth" text="Installe un pack complet, mods compris."
                            on_click=Callback::new(move |_| { state.mods_kind.set("modpack".into()); state.screen.set(Screen::Mods); })/>
                        <AddAction icon="FolderSimplePlus" title="Un autre launcher" text="Reprends tes instances de Prism, Lunar, CurseForge et d'autres."
                            on_click=Callback::new(move |_| state.screen.set(Screen::Import))/>
                    </div>
                </aside>
            </div>
        </div>
    }
}

#[component]
fn ActiveProfile(profile: Profile, counts: RwSignal<HashMap<String, Option<usize>>>) -> impl IntoView {
    let state = app();
    let id = profile.id.clone();
    let count = Memo::new(move |_| counts.with(|c| c.get(&id).cloned()));
    let p = profile.clone();
    let play = move |_| state.play(p.clone());
    let open_id = profile.id.clone();
    view! {
        <section aria-label="Instance courante" class="grid grid-cols-1 gap-6 border-b border-divider pb-8 md:grid-cols-[auto_minmax(0,1fr)] md:gap-8">
            <div class="flex flex-col justify-between gap-2">
                <span class="text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-400">"Instance courante"</span>
                <span class="font-mono text-[56px] font-medium leading-none tracking-tighter tabular-nums text-ink md:text-[72px]">{profile.minecraft_version.clone()}</span>
            </div>
            <div class="flex min-w-0 flex-col justify-end gap-5">
                <div class="flex min-w-0 flex-col gap-1.5">
                    <h2 class="m-0 flex items-center gap-2 truncate text-[22px] font-medium">
                        {profile.name.clone()}
                        {profile.favorite.then(|| view! { <span aria-label="Favori"><Icon name="Star" weight="fill" class="size-4 shrink-0 text-accent-300"/></span> })}
                    </h2>
                    <p class="m-0 text-[13px] text-neutral-400">{format!("{} · {}", loader_label(&profile.profile_type_id), last_played_label(&profile).to_lowercase())}</p>
                </div>
                <dl class="m-0 flex flex-wrap gap-x-8 gap-y-3">
                    <Stat label="Mods" value=Signal::derive(move || count_text(count.get(), false)) loading=Signal::derive(move || count.get().is_none())/>
                    <Stat label="Mémoire" value=format!("{} Go", (profile.ram_mb as f64 / 1024.0).round())/>
                    <Stat label="Graphismes" value=profile.graphics_mode_id.clone()/>
                    <Stat label="Résolution" value=profile.resolution.clone()/>
                </dl>
                <div class="flex flex-wrap gap-3">
                    <button type="button" on:click=play disabled=move || state.running.get()
                        class="flex items-center gap-2 rounded-md bg-accent-700 px-5 py-2.5 text-[14px] font-medium text-on-accent transition-[background-color,transform] hover:bg-accent-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                        {move || if state.running.get() {
                            view! { <Icon name="CircleNotch" class="size-4 animate-spin"/> "En cours" }.into_any()
                        } else {
                            view! { <Icon name="Play" weight="fill" class="size-4"/> "Jouer" }.into_any()
                        }}
                    </button>
                    <button type="button" on:click=move |_| state.open_profile(open_id.clone())
                        class="flex items-center gap-2 rounded-md border border-divider px-4 py-2.5 text-[14px] font-medium transition-colors hover:border-accent-700 hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                        "Ouvrir la fiche"
                        <Icon name="ArrowUpRight" class="size-4 text-neutral-400"/>
                    </button>
                </div>
            </div>
        </section>
    }
}

#[component]
fn Stat(label: &'static str, #[prop(into)] value: Signal<String>, #[prop(into, optional)] loading: Signal<bool>) -> impl IntoView {
    view! {
        <div class="flex flex-col gap-0.5">
            <dt class="text-[11px] uppercase tracking-[0.12em] text-neutral-500">{label}</dt>
            <dd class="m-0 font-mono text-[14px] tabular-nums capitalize text-ink">
                {move || if loading.get() {
                    view! { <span aria-label="Chargement" class="block h-[18px] w-8 animate-pulse rounded-sm bg-well"></span> }.into_any()
                } else {
                    value.get().into_any()
                }}
            </dd>
        </div>
    }
}

#[component]
fn ProfileRow(profile: Profile, counts: RwSignal<HashMap<String, Option<usize>>>) -> impl IntoView {
    let state = app();
    let id = profile.id.clone();
    let open_id = profile.id.clone();
    let p = profile.clone();
    view! {
        <div class="group flex items-center gap-2 transition-colors hover:bg-well">
            <button type="button" on:click=move |_| state.open_profile(open_id.clone())
                class="flex min-w-0 flex-1 items-center gap-4 px-3 py-3.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
                <span class="grid size-10 shrink-0 place-items-center rounded-sm bg-well text-neutral-300 group-hover:bg-surface">
                    <Icon name="Cube" class="size-[18px]"/>
                </span>
                <span class="flex min-w-0 flex-1 flex-col gap-px">
                    <span class="flex items-center gap-2 truncate text-[14.5px] font-medium">
                        {profile.name.clone()}
                        {profile.favorite.then(|| view! { <span aria-label="Favori"><Icon name="Star" weight="fill" class="size-3.5 shrink-0 text-accent-300"/></span> })}
                    </span>
                    <span class="truncate text-[12.5px] text-neutral-400">
                        <span class="font-mono tabular-nums">{profile.minecraft_version.clone()}</span>
                        {format!(" · {} · {}", loader_label(&profile.profile_type_id), last_played_label(&profile).to_lowercase())}
                    </span>
                </span>
                <span class="hidden shrink-0 font-mono text-[12.5px] tabular-nums text-neutral-400 sm:block">
                    {move || count_text(counts.with(|c| c.get(&id).cloned()), true)}
                </span>
            </button>
            <button type="button" aria-label=format!("Lancer {}", profile.name) on:click=move |_| state.play(p.clone()) disabled=move || state.running.get()
                class="mr-2 grid size-9 shrink-0 place-items-center rounded-md text-neutral-400 transition-colors hover:bg-accent-700 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <Icon name="Play" weight="fill" class="size-4"/>
            </button>
        </div>
    }
}

#[component]
fn AddAction(icon: &'static str, title: &'static str, text: &'static str, on_click: Callback<()>) -> impl IntoView {
    view! {
        <button type="button" on:click=move |_| on_click.run(())
            class="flex items-start gap-3 px-1 py-4 text-left transition-colors hover:bg-well focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
            <span class="mt-0.5 text-neutral-300"><Icon name=icon class="size-4"/></span>
            <span class="flex flex-col gap-0.5">
                <span class="text-[14px] font-medium">{title}</span>
                <span class="text-[12.5px] leading-snug text-neutral-400">{text}</span>
            </span>
        </button>
    }
}

#[component]
fn EmptyProfiles() -> impl IntoView {
    view! {
        <section class="flex flex-col gap-2 border-b border-divider pb-8">
            <h2 class="m-0 text-[22px] font-medium">"Aucune instance"</h2>
            <p class="m-0 max-w-[48ch] text-[14px] leading-relaxed text-neutral-300">
                "Une instance est un dossier de jeu avec sa version, ses mods et ses options. Crée la première, installe un modpack ou reprends une instance d'un autre launcher : le choix est à droite."
            </p>
        </section>
    }
}
