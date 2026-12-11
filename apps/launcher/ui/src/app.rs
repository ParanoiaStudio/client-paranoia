//! Racine : amorçage, connexion, navigation entre écrans et fenêtres superposées (comme `App.tsx`).

use crate::overlays::{AppOverlays, ModConflictModal, UpdateModal};
use crate::screens::*;
use crate::shell::{mascotte::Mascotte, sidebar::Sidebar, title_bar::TitleBar};
use crate::state::{App as AppState, Screen};
use leptos::prelude::*;

#[component]
pub fn App() -> impl IntoView {
    crate::i18n::provide();
    let state = AppState::new();
    provide_context(state);
    state.start();

    move || {
        if state.failed.get() && state.config.with(Option::is_none) {
            return view! { <status::BootstrapErrorScreen/> }.into_any();
        }
        if state.loading.get() || state.restoring.get() || state.config.with(Option::is_none) {
            return view! { <status::LoadingScreen/> }.into_any();
        }
        if state.needs_setup.get() {
            return view! { <first_run::FirstRunSetup/> }.into_any();
        }
        if !state.connected.get() {
            return view! { <status::LoginScreen/> }.into_any();
        }
        view! { <Shell/> }.into_any()
    }
}

#[component]
fn Shell() -> impl IntoView {
    let state = crate::state::app();
    let event_on = move || state.event_mode.get();
    // Re-rendu seulement quand l'écran ou l'identifiant du profil principal change.
    let current = Memo::new(move |_| (state.screen.get(), state.main_profile().map(|p| p.id)));
    view! {
        <div class="flex h-dvh w-full flex-col overflow-hidden bg-ground">
            <div class="splash fixed inset-0 z-[60] overflow-hidden bg-[#7a2bd9]" aria-hidden="true">
                <h1 class="splash-logo absolute inset-x-0 top-1/3 m-0 text-center text-6xl font-black uppercase text-white">"Paranoia"</h1>
                <Mascotte class="bottom-0 left-1/2 translate-y-[36%] aspect-square h-72 -translate-x-1/2"/>
            </div>
            <TitleBar event_switch=true/>
            <div class="flex min-h-0 flex-1">
                <Show when=move || !event_on()>
                    <Sidebar/>
                </Show>
                {move || {
                    let on = event_on();
                    view! {
                        <main class=if on { "flex min-w-0 flex-1 flex-col" } else { "flex min-w-0 flex-1 flex-col enter-rise" }>
                            {move || if on {
                                view! { <event::EventScreen/> }.into_any()
                            } else {
                                match current.get().0 {
                                    Screen::Home => view! { <home::HomeScreen/> }.into_any(),
                                    Screen::Versions => view! { <profiles::ProfilesScreen/> }.into_any(),
                                    Screen::Profile => match current.get().1 {
                                        Some(_) => view! { <profile::ProfileScreen/> }.into_any(),
                                        None => view! { <profiles::ProfilesScreen/> }.into_any(),
                                    },
                                    Screen::Import => view! { <import::ImportScreen/> }.into_any(),
                                    Screen::Mods => view! { <mods::ModsScreen/> }.into_any(),
                                    Screen::Cosmetics => view! { <cosmetics::CosmeticsScreen/> }.into_any(),
                                    Screen::Shop => view! { <shop::ShopScreen/> }.into_any(),
                                    Screen::Accounts => view! { <accounts::AccountsScreen/> }.into_any(),
                                    Screen::Settings => view! { <settings::SettingsScreen/> }.into_any(),
                                    Screen::Logs => view! { <logs::LogsScreen/> }.into_any(),
                                }
                            }}
                        </main>
                    }
                }}
            </div>
            <UpdateModal/>
            <ModConflictModal/>
            <AppOverlays/>
        </div>
    }
}
