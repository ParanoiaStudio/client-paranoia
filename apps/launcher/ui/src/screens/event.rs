//! Mode événement : modpack de l'événement installé et lancé en un clic.

use crate::api;
use crate::icons::Icon;
use crate::shell::mascotte::Mascotte;
use crate::state::app;
use crate::util;
use leptos::prelude::*;
use leptos::task::spawn_local;

fn reduced_motion() -> bool {
    window().match_media("(prefers-reduced-motion: reduce)").ok().flatten().is_some_and(|m| m.matches())
}

#[component]
pub fn EventScreen() -> impl IntoView {
    let state = app();
    let event = Memo::new(move |_| state.config.with(|c| c.as_ref().and_then(|c| c.event.clone())));
    let installing = RwSignal::new(false);
    let failure = RwSignal::new(None::<String>);
    let intro = RwSignal::new(!reduced_motion());

    util::after(10_000, move || intro.set(false));
    let keys = window_event_listener(leptos::ev::keydown, move |e| {
        if intro.get_untracked() && (e.key() == "Escape" || e.key() == "Enter") {
            intro.set(false);
        }
    });
    on_cleanup(move || keys.remove());

    let play = move || {
        let Some(ev) = event.get_untracked() else { return };
        failure.set(None);
        spawn_local(async move {
            let key = format!("paranoia.event.profile:{}", ev.version);
            let known = util::storage_get(&key);
            let mut profile = state.profiles.with_untracked(|ps| ps.iter().find(|p| Some(&p.id) == known.as_ref()).cloned());
            if profile.is_none() {
                installing.set(true);
                match api::import_url(&ev.mrpack_url).await {
                    Ok(p) => {
                        util::storage_set(&key, &p.id);
                        if let Ok(list) = api::profiles().await {
                            state.profiles.set(list);
                        }
                        profile = Some(p);
                    }
                    Err(e) => failure.set(Some(if e.message.is_empty() { "Installation impossible".into() } else { e.message })),
                }
                installing.set(false);
            }
            if let Some(p) = profile {
                state.play(p);
            }
        });
    };

    move || {
        let Some(ev) = event.get() else {
            return view! {
                <div class="flex min-h-0 flex-1 bg-ground p-4 text-ink">
                    <div class="relative mx-auto flex w-full max-w-6xl flex-col justify-center gap-3 overflow-hidden rounded-3xl bg-surface p-8">
                        <h1 class="m-0 text-5xl font-bold leading-none">"Événement"</h1>
                        <p class="m-0 text-base">"Aucun événement en cours."</p>
                        <p class="m-0 max-w-[420px] text-sm text-neutral-400">
                            "Quand un événement sera publié, son modpack apparaîtra ici et tu pourras le lancer en un clic. Désactive « Événement » en haut à droite pour revenir au launcher."
                        </p>
                        <Mascotte class="bottom-0 -right-8 translate-y-[36%] hidden aspect-square h-1/2 max-h-72 sm:block"/>
                    </div>
                </div>
            }
            .into_any();
        };
        if intro.get() {
            return view! {
                <div role="button" tabindex="0" aria-label="Passer l'introduction" on:click=move |_| intro.set(false)
                    class="event-intro relative flex min-h-0 flex-1 cursor-pointer flex-col items-center justify-center gap-4 overflow-hidden bg-ground">
                    <p class="event-intro-title relative m-0 text-sm text-neutral-400">"Événement"</p>
                    <h1 class="event-intro-title relative m-0 text-7xl font-bold">{ev.name.clone()}</h1>
                    <span class="absolute bottom-6 text-[12px] text-neutral-500">"Clique pour passer"</span>
                </div>
            }
            .into_any();
        }
        let mods = ev.mods.clone();
        let banner = ev.banner_url.clone().filter(|u| !u.is_empty());
        view! {
            <div class="flex min-h-0 flex-1 flex-col bg-ground p-4 text-ink">
                <div class="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-4">
                    <section aria-label="Événement en cours" class="home-rise relative flex min-h-0 flex-[3] flex-col justify-center gap-4 overflow-hidden rounded-3xl bg-surface px-8 py-5">
                        {match banner {
                            Some(url) => view! {
                                <img src=url alt="" draggable="false" class="pointer-events-none absolute inset-0 size-full object-cover"/>
                                <div aria-hidden="true" class="pointer-events-none absolute inset-0 bg-gradient-to-r from-ground via-ground/60 to-transparent"></div>
                            }.into_any(),
                            None => view! { <Mascotte class="bottom-0 -right-8 translate-y-[36%] hidden aspect-square h-2/3 max-h-64 sm:block"/> }.into_any(),
                        }}
                        <h1 class="home-title relative m-0 break-words text-5xl font-bold leading-none">{ev.name.clone()}</h1>
                        <div class="relative flex flex-col items-start gap-2">
                            <button type="button" on:click=move |_| if state.running.get_untracked() { state.cancel() } else { play() }
                                disabled=move || !state.running.get() && installing.get()
                                class=move || format!("flex min-h-12 items-center gap-2 rounded-full px-8 text-base font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60 {}",
                                    if state.running.get() { "bg-red-700 text-white hover:bg-red-800" } else { "bg-ink text-ground hover:opacity-85" })>
                                {move || match (state.running.get(), installing.get()) {
                                    (true, _) => view! { <Icon name="Square" weight="fill" class="size-4"/> "Arrêter" }.into_any(),
                                    (false, true) => view! { <Icon name="CircleNotch" class="size-4 animate-spin"/> "Téléchargement du pack" }.into_any(),
                                    (false, false) => view! { <Icon name="Play" weight="fill" class="size-4"/> "Jouer" }.into_any(),
                                }}
                            </button>
                            {move || (state.running.get()).then(|| state.status.get().text).filter(|t| !t.is_empty()).map(|t| view! { <p role="status" class="m-0 text-sm text-neutral-300">{t}</p> })}
                            {move || failure.get().map(|f| view! { <p role="alert" class="m-0 text-sm text-danger">{f}</p> })}
                        </div>
                    </section>
                    <div class="home-rise grid min-h-0 flex-[2] grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] gap-3" style="animation-delay: 90ms">
                        <section class="min-h-0 overflow-y-auto rounded-2xl bg-surface p-4">
                            <h2 class="m-0 mb-2 text-lg">"À propos"</h2>
                            <p class="m-0 whitespace-pre-line text-sm leading-relaxed text-neutral-300">{ev.description.clone().filter(|d| !d.is_empty()).unwrap_or_else(|| "Aucune description.".into())}</p>
                        </section>
                        <section class="flex min-h-0 flex-col rounded-2xl bg-surface p-4">
                            <h2 class="m-0 mb-2 text-lg">{format!("Mods ({})", mods.len())}</h2>
                            <ul class="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0">
                                {mods.into_iter().map(|m| view! { <li class="truncate py-1 text-sm text-neutral-400">{m}</li> }).collect_view()}
                            </ul>
                        </section>
                    </div>
                </div>
            </div>
        }
        .into_any()
    }
}
