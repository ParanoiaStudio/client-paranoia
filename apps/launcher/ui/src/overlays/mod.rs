//! Fenêtres superposées : création de profil, rapport de bug, erreurs, glisser-déposer, mises à jour.

pub mod bug_report;
pub mod creation;
pub mod instance_settings;

use crate::i18n::t;
use crate::icons::Icon;
use crate::state::{app, Overlay, UpdateState};
use crate::widgets::Modal;
use leptos::prelude::*;

pub fn open_creation() {
    let state = app();
    state.error.set(None);
    state.overlay.set(Overlay::CreateProfile);
}

const WARNING_SVG: &str = r#"<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>"#;

#[component]
pub fn AppOverlays() -> impl IntoView {
    let state = app();
    let close = Callback::new(move |_| {
        state.overlay.set(Overlay::None);
        state.bug_report.set(None);
    });
    view! {
        <Modal open=Signal::derive(move || state.overlay.get() == Overlay::CreateProfile) on_close=close title="Nouvelle instance".to_string()>
            <creation::ProfileCreation/>
        </Modal>
        <Show when=move || state.dragging.get() && !state.processing.get()>
            <div class="fixed inset-0 z-50 flex items-center justify-center bg-accent/20 backdrop-blur-md">
                <div class="rounded-lg border-2 border-accent bg-surface px-8 py-6">
                    <h2 class="text-2xl font-bold">"Relâcher pour importer le profil"</h2>
                </div>
            </div>
        </Show>
        <Show when=move || state.processing.get()>
            <div class="fixed inset-0 z-50 flex items-center justify-center bg-ground/70 backdrop-blur-md">
                <div class="flex flex-col items-center gap-4 rounded-lg border border-divider bg-surface px-8 py-6">
                    <div class="size-12 animate-spin rounded-full border-4 border-accent border-t-transparent"></div>
                    <h2 class="text-xl font-bold">"Importation en cours..."</h2>
                </div>
            </div>
        </Show>
        <Show when=move || state.overlay.get() == Overlay::ReportBug>
            <bug_report::BugReportModal/>
        </Show>
        <Modal open=Signal::derive(move || state.error.with(Option::is_some) && state.overlay.get() == Overlay::None)
            on_close=Callback::new(move |_| state.error.set(None)) title="Erreur".to_string()>
            <div class="flex w-[400px] flex-col items-center gap-6 p-6">
                <div class="flex size-16 shrink-0 items-center justify-center rounded-full bg-red-500/20 text-red-500 ring-1 ring-red-500/30">
                    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                        stroke-linecap="round" stroke-linejoin="round" inner_html=WARNING_SVG></svg>
                </div>
                <div class="text-center">
                    <h3 class="mb-2 text-xl font-bold text-ink">"Action impossible"</h3>
                    <p class="text-sm text-neutral-300">{move || state.error.get()}</p>
                </div>
                <button type="button" on:click=move |_| state.error.set(None)
                    class="w-full rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-600 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface">
                    "Fermer"
                </button>
            </div>
        </Modal>
    }
}

#[component]
pub fn UpdateModal() -> impl IntoView {
    let state = app();
    let keys = window_event_listener(leptos::ev::keydown, move |e| {
        if e.key() == "Escape" && matches!(state.update.get_untracked(), UpdateState::Error { .. }) {
            crate::updater::dismiss(state);
        }
    });
    on_cleanup(move || keys.remove());
    move || {
        let s = state.update.get();
        if s == UpdateState::Idle {
            return None;
        }
        let version = if let UpdateState::Available { version, .. } = &s { version.clone() } else { String::new() };
        let body = match s.clone() {
            UpdateState::Available { notes, .. } => view! {
                <div class="whitespace-pre-wrap font-medium leading-relaxed text-neutral-300">
                    {if notes.is_empty() { t("update.description_fallback") } else { notes }}
                </div>
            }.into_any(),
            UpdateState::Downloading { percent } => view! {
                <div class="flex items-center gap-3 py-4 text-accent">
                    <Icon name="CircleNotch" class="h-5 w-5 animate-spin"/>
                    <span>{format!("{} {percent}%", t("update.downloading"))}</span>
                </div>
            }.into_any(),
            UpdateState::Ready => view! { <div class="py-4 font-medium text-ink">{t("update.ready")}</div> }.into_any(),
            UpdateState::Error { message, .. } => view! {
                <div class="flex items-start gap-3 py-1 text-danger">
                    <Icon name="Warning" class="mt-0.5 h-5 w-5 shrink-0 text-danger"/>
                    <div class="flex flex-col gap-1 text-xs sm:text-sm">
                        <span class="font-semibold text-danger">{t("update.failed")}</span>
                        <span class="leading-relaxed text-neutral-300">{message}</span>
                    </div>
                </div>
            }.into_any(),
            UpdateState::Idle => ().into_any(),
        };
        let actions = match s {
            UpdateState::Error { download_url, .. } => Some(view! {
                <button type="button" on:click=move |_| crate::updater::dismiss(state)
                    class="rounded-xl border border-divider bg-well px-5 py-2 text-xs font-medium text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-ink sm:text-sm">
                    {t("update.close")}
                </button>
                {download_url.map(|url| view! {
                    <button type="button" on:click=move |_| crate::widgets::open_url(url.clone())
                        class="flex items-center gap-2 rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-on-accent shadow-sm transition-all hover:bg-accent/90 sm:text-sm">
                        <Icon name="ArrowSquareOut" class="h-4 w-4"/>
                        <span>{t("update.download_manual")}</span>
                    </button>
                })}
            }),
            _ => None,
        };
        Some(view! {
            <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
                <div class="relative flex w-full max-w-[500px] flex-col gap-6 rounded-2xl border border-divider bg-surface p-7 text-neutral-200 shadow-2xl">
                    <div class="flex flex-col gap-2.5">
                        <h2 class="font-mono text-lg font-bold uppercase tracking-wider text-ink">{format!("UPDATE {version}")}</h2>
                        <div class="max-h-[180px] min-h-[60px] overflow-y-auto pr-1 text-sm">{body}</div>
                    </div>
                    <div class="flex items-center justify-end gap-3 border-t border-divider pt-2">{actions}</div>
                </div>
            </div>
        })
    }
}
