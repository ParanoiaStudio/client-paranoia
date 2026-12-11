//! Écrans d'état : chargement, erreur d'amorçage, connexion.

use crate::i18n::t;
use crate::icons::Icon;
use crate::shell::title_bar::TitleBar;
use crate::state::app;
use leptos::prelude::*;

#[component]
fn Frame(children: Children) -> impl IntoView {
    view! {
        <div class="flex h-screen w-full flex-col overflow-hidden bg-ground">
            <TitleBar/>
            <div class="flex min-h-0 flex-1 items-center justify-center p-8">{children()}</div>
        </div>
    }
}

#[component]
pub fn BootstrapErrorScreen() -> impl IntoView {
    let state = app();
    view! {
        <Frame>
            <div class="flex w-full max-w-md flex-col items-center gap-4 text-center">
                <Icon name="Warning" class="size-12 text-danger"/>
                <h1 class="text-lg font-bold">{move || t("app.error_title")}</h1>
                <p class="text-sm text-neutral-300">{move || t("app.error_hint")}</p>
                {move || state.error.get().map(|e| view! {
                    <p class="w-full break-words rounded-md border border-divider bg-surface px-3 py-2 font-mono text-xs text-neutral-500">{e}</p>
                })}
                <button type="button" on:click=move |_| state.bootstrap()
                    class="mt-2 rounded-md border-2 border-accent px-6 py-2.5 text-sm font-semibold text-accent transition-colors hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    {move || t("app.retry")}
                </button>
            </div>
        </Frame>
    }
}

#[component]
pub fn LoadingScreen() -> impl IntoView {
    view! {
        <Frame>
            <div class="flex flex-col items-center gap-4">
                <Icon name="Hammer" class="size-16 animate-bounce text-accent-600"/>
                <span class="font-display text-sm uppercase tracking-widest text-neutral-400">{move || t("app.loading")}</span>
            </div>
        </Frame>
    }
}

#[component]
pub fn LoginScreen() -> impl IntoView {
    let state = app();
    let attempted = StoredValue::new(false);
    Effect::new(move |_| {
        if state.auto_connect_allowed() && !state.connecting.get() && !attempted.get_value() {
            attempted.set_value(true);
            state.connect_microsoft();
        }
    });
    view! {
        <Frame>
            <div class="flex w-full max-w-sm flex-col items-center gap-6 text-center">
                <span class="grid size-14 place-items-center rounded-lg bg-gradient-to-br from-accent-600 to-accent-500 text-2xl font-black text-accent-100">"P"</span>
                <div class="flex flex-col gap-1.5">
                    <h1 class="m-0 text-2xl font-semibold">"Paranoia Client"</h1>
                    <p class="m-0 text-sm text-neutral-300">"Connecte-toi avec ton compte Microsoft pour jouer."</p>
                </div>
                <button type="button" on:click=move |_| state.connect_microsoft() disabled=move || state.connecting.get()
                    class="flex w-full items-center justify-center gap-2 rounded-md border-2 border-accent px-6 py-3 text-sm font-semibold text-accent shadow-[0_0_34px_-6px_var(--color-accent)] transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50">
                    <Icon name="SignIn" class="size-4"/>
                    {move || if state.connecting.get() { "Connexion…" } else { "Se connecter avec Microsoft" }}
                </button>
                <Show when=move || !state.accounts.with(Vec::is_empty)>
                    <div class="flex w-full flex-col gap-2">
                        <span class="text-xs uppercase tracking-[0.14em] text-neutral-400">"Comptes enregistrés"</span>
                        <For each=move || state.accounts.get() key=|a| a.id.clone() let:entry>
                            {
                                let name = entry.minecraft_username.clone();
                                view! {
                                    <button type="button" on:click=move |_| state.switch_account(entry.clone())
                                        class="flex items-center gap-3 rounded-md bg-surface p-2 text-left transition-colors hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                                        <span class="size-8 shrink-0 overflow-hidden rounded-sm bg-gradient-to-br from-accent-700 to-accent-500">
                                            <img alt="" class="size-full" src=format!("https://minotar.net/helm/{name}/64")/>
                                        </span>
                                        <span class="truncate text-sm font-medium">{name.clone()}</span>
                                    </button>
                                }
                            }
                        </For>
                    </div>
                </Show>
            </div>
        </Frame>
    }
}
