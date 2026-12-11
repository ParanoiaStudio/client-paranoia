//! Premier lancement : langue, thème et version préférée.

use crate::api;
use crate::i18n::{set_lang, t};
use crate::overlays::creation::{VersionPicker, VERSION_KEY};
use crate::shell::mascotte::Mascotte;
use crate::state::app;
use crate::util;
use leptos::prelude::*;
use leptos::task::spawn_local;

const THEMES: [&str; 3] = ["auto", "nocturne", "halloween"];

fn choice(active: bool) -> String {
    format!(
        "rounded-xl px-4 py-2.5 text-sm font-black uppercase transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white {}",
        if active { "bg-white text-[#7a2bd9]" } else { "bg-white/15 text-white hover:bg-white/25" }
    )
}

#[component]
pub fn FirstRunSetup() -> impl IntoView {
    let state = app();
    let settings = state.settings.get_untracked();
    let step = RwSignal::new(0usize);
    let lang = RwSignal::new(settings.as_ref().map(|s| if s.language == "en" { "en" } else { "fr" }).unwrap_or("fr").to_string());
    let version = RwSignal::new(state.config.with_untracked(|c| c.as_ref().and_then(|c| c.supported_minecraft_versions.first().cloned())).unwrap_or_default());
    let theme = RwSignal::new(settings.as_ref().map(|s| s.theme.clone()).filter(|t| !t.is_empty()).unwrap_or_else(|| "auto".into()));

    let finish = move || {
        spawn_local(async move {
            if let Some(mut s) = state.settings.get_untracked() {
                s.language = lang.get_untracked();
                s.theme = theme.get_untracked();
                let _ = api::save_settings(&s).await;
            }
            let v = version.get_untracked();
            if !v.is_empty() {
                util::storage_set(VERSION_KEY, &v);
            }
            util::storage_set("paranoia.setupDone", "1");
            state.needs_setup.set(false);
            state.reload_settings();
        });
    };

    view! {
        <div class="fixed inset-0 z-50 grid place-items-center bg-ground p-8">
            {move || {
                let s = step.get();
                view! {
                    <div class="enter-rise relative flex min-h-80 w-full max-w-lg flex-col items-start gap-4 overflow-hidden rounded-2xl bg-[#7a2bd9] p-8 pb-10 text-left text-white">
                        <Mascotte class="bottom-0 -right-16 translate-y-[36%] aspect-square h-72"/>
                        <span class="relative text-xs font-black uppercase opacity-70">{format!("{} / 4", s + 1)}</span>
                        <h1 class="relative m-0 text-3xl font-black uppercase">{t(&format!("setup.title{s}"))}</h1>
                        <p class="relative m-0 max-w-[16rem] text-sm">{t(&format!("setup.desc{s}"))}</p>
                        {(s == 1).then(|| view! {
                            <div class="relative flex gap-2">
                                {["fr", "en"].into_iter().map(|l| view! {
                                    <button type="button" class=move || choice(lang.get() == l) on:click=move |_| { lang.set(l.into()); set_lang(l); }>
                                        {if l == "fr" { "Français" } else { "English" }}
                                    </button>
                                }).collect_view()}
                            </div>
                        })}
                        {(s == 2).then(|| view! {
                            <div class="relative flex flex-wrap gap-2">
                                {THEMES.into_iter().map(|p| view! {
                                    <button type="button" class=move || choice(theme.get() == p) on:click=move |_| theme.set(p.into())>{t(&format!("setup.theme_{p}"))}</button>
                                }).collect_view()}
                            </div>
                        })}
                        {(s == 3 && state.config.with(Option::is_some)).then(|| view! {
                            <div class="relative max-h-48 w-full overflow-y-auto pr-1"><VersionPicker value=version/></div>
                        })}
                        <button type="button" on:click=move |_| if step.get_untracked() < 3 { step.update(|s| *s += 1) } else { finish() }
                            class="relative mt-auto rounded-xl bg-white px-6 py-3 text-sm font-black uppercase text-[#7a2bd9] transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                            {if s < 3 { t("setup.next") } else { t("setup.finish") }}
                        </button>
                    </div>
                }
            }}
        </div>
    }
}
