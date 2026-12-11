//! Fenêtres superposées : création de profil, rapport de bug, erreurs, glisser-déposer, conflits, mises à jour.

pub mod bug_report;
pub mod creation;
pub mod instance_settings;

use crate::api;
use crate::i18n::t;
use crate::icons::Icon;
use crate::state::{app, ignore_mod_issues, ConflictState, Overlay, UpdateState};
use crate::types::ConflictIssue;
use crate::widgets::Modal;
use leptos::prelude::*;
use leptos::task::spawn_local;
use serde_json::json;
use std::collections::HashMap;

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

const SKIP: &str = "__skip";

fn initial_choices(issues: &[ConflictIssue]) -> HashMap<String, Option<String>> {
    issues.iter().map(|i| (i.id.clone(), i.recommended.clone().or_else(|| (!i.blocking).then(|| SKIP.to_string())))).collect()
}

#[component]
pub fn ModConflictModal() -> impl IntoView {
    let state = app();
    move || state.conflict.get().map(|c| view! { <ConflictBody conflict=c/> })
}

#[component]
fn ConflictBody(conflict: ConflictState) -> impl IntoView {
    let state = app();
    let report = RwSignal::new(conflict.report.clone());
    let choices = RwSignal::new(initial_choices(&conflict.report.as_ref().map(|r| r.issues.clone()).unwrap_or_default()));
    let busy = RwSignal::new(false);
    let failures = RwSignal::new(Vec::<String>::new());
    let conflict = StoredValue::new(conflict);

    let issues = move || report.with(|r| r.as_ref().map(|r| r.issues.clone()).unwrap_or_default());
    let missing_choice = move || choices.with(|c| issues().iter().any(|i| c.get(&i.id).cloned().flatten().is_none()));
    let blocking = move || issues().iter().any(|i| i.blocking);
    let chosen = move |i: &ConflictIssue| choices.with(|c| c.get(&i.id).cloned().flatten()).and_then(|id| i.options.iter().find(|o| o.id == id).cloned());
    let to_delete = move || {
        let mut files: Vec<String> = vec![];
        for issue in issues() {
            for a in chosen(&issue).map(|o| o.actions).unwrap_or_default() {
                if let crate::types::ConflictAction::Delete { file } = a {
                    if !files.contains(&file) {
                        files.push(file);
                    }
                }
            }
        }
        files
    };
    let close = move || {
        if !busy.get_untracked() {
            state.conflict.set(None);
        }
    };
    let resolved = move || {
        let c = conflict.get_value();
        state.conflict.set(None);
        state.launch(c.profile, true);
    };
    let fix = move |_| {
        busy.set(true);
        failures.set(vec![]);
        let id = conflict.get_value().profile.id;
        let groups: Vec<_> = issues().iter().filter_map(|i| chosen(i)).map(|o| json!({ "label": o.label, "actions": o.actions })).collect();
        spawn_local(async move {
            let result = async {
                let fixed = if groups.is_empty() { Default::default() } else { api::fix_conflicts(&id, json!(groups)).await? };
                let next = api::mod_conflicts(&id).await?;
                Ok::<_, crate::tauri::CommandError>((fixed, next))
            }
            .await;
            match result {
                Ok((fixed, next)) if fixed.failed.is_empty() && !next.issues.iter().any(|i| i.blocking) => {
                    busy.set(false);
                    resolved();
                    return;
                }
                Ok((fixed, next)) => {
                    failures.set(fixed.failed.iter().map(|f| format!("{} : {}", f.label, f.error)).collect());
                    choices.set(initial_choices(&next.issues));
                    report.set(Some(next));
                }
                Err(e) => failures.set(vec![e.message]),
            }
            busy.set(false);
        });
    };

    let intro = move || {
        let c = conflict.get_value();
        let list = issues();
        let lead = if c.after_crash { "Minecraft n'a pas pu démarrer : " } else { "Avant de lancer, " };
        let body = if list.is_empty() {
            "Fabric a refusé les mods de cette instance, mais la cause n'a pas pu être identifiée automatiquement. Le détail est dans l'onglet Logs.".to_string()
        } else {
            format!(
                "{} dans les mods de « {} » (Minecraft {}). {} Choisis comment les régler.",
                if list.len() == 1 { "un problème a été trouvé".to_string() } else { format!("{} problèmes ont été trouvés", list.len()) },
                c.profile.name,
                report.with(|r| r.as_ref().map(|r| r.minecraft_version.clone()).unwrap_or_default()),
                if blocking() { "Le jeu ne démarrera pas sans correction." } else { "Le jeu peut démarrer, mais mieux vaut faire le ménage." }
            )
        };
        format!("{lead}{body}")
    };
    let secondary = "rounded-xl border border-divider bg-well px-5 py-2 text-sm font-medium text-neutral-300 transition-colors hover:text-ink disabled:opacity-50";

    view! {
        <Modal open=Signal::derive(|| true) on_close=Callback::new(move |_| close()) title="Conflits de mods".to_string() max_width="max-w-2xl">
            <div class="flex flex-col gap-5 text-sm">
                <p class="leading-relaxed text-neutral-300">{intro}</p>
                {move || issues().into_iter().map(|issue| {
                    let mut options = issue.options.clone();
                    if !issue.blocking {
                        options.push(crate::types::ConflictOption { id: SKIP.into(), label: "Ne rien changer".into(), actions: vec![] });
                    }
                    let (iid, title) = (issue.id.clone(), issue.title.clone());
                    view! {
                        <section class="flex flex-col gap-3 rounded-xl bg-surface p-4">
                            <div class="flex flex-col gap-1">
                                <h3 class="font-semibold text-ink">{issue.title.clone()}</h3>
                                <p class="leading-relaxed text-neutral-400">{issue.explanation.clone()}</p>
                            </div>
                            <div class="flex flex-col gap-1" role="radiogroup" aria-label=title>
                                {options.into_iter().map(|option| {
                                    let (iid, oid) = (iid.clone(), option.id.clone());
                                    let (iid2, oid2) = (iid.clone(), oid.clone());
                                    let selected = move || choices.with(|c| c.get(&iid).cloned().flatten()) == Some(oid.clone());
                                    let selected2 = selected.clone();
                                    view! {
                                        <label class=move || format!("flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors {}", if selected() { "bg-well text-ink" } else { "text-neutral-300 hover:bg-well/60" })>
                                            <input type="radio" name=iid2.clone() class="accent-[var(--color-accent)]" prop:checked=selected2 disabled=move || busy.get()
                                                on:change=move |_| choices.update(|c| { c.insert(iid2.clone(), Some(oid2.clone())); })/>
                                            <span class="flex-1">{option.label.clone()}</span>
                                            {(Some(&option.id) == issue.recommended.as_ref()).then(|| view! { <span class="text-xs font-medium text-accent">"Conseillé"</span> })}
                                        </label>
                                    }
                                }).collect_view()}
                            </div>
                        </section>
                    }
                }).collect_view()}
                <Show when=move || !failures.with(Vec::is_empty)>
                    <div class="flex items-start gap-3 rounded-xl bg-surface p-4 text-danger">
                        <Icon name="Warning" class="mt-0.5 h-5 w-5 shrink-0"/>
                        <ul class="flex flex-col gap-1 text-neutral-300">
                            {move || failures.get().into_iter().map(|f| view! { <li>{f}</li> }).collect_view()}
                        </ul>
                    </div>
                </Show>
                <Show when=move || !issues().is_empty()>
                    <p class="text-xs text-neutral-500">
                        {move || { let d = to_delete(); if d.is_empty() { "Aucun fichier ne sera supprimé.".to_string() } else { format!("Fichiers supprimés définitivement : {}.", d.join(", ")) } }}
                    </p>
                </Show>
            </div>
            <div class="sticky -bottom-6 -mx-6 -mb-6 mt-5 flex items-center justify-end gap-3 border-t border-divider bg-surface px-6 py-4">
                <button type="button" on:click=move |_| close() disabled=move || busy.get() class=secondary>
                    {move || if issues().is_empty() { "Fermer" } else { "Annuler" }}
                </button>
                <Show when=move || !issues().is_empty() && !blocking() && !conflict.get_value().after_crash>
                    <button type="button" disabled=move || busy.get() class=secondary
                        on:click=move |_| {
                            if let Some(r) = report.get_untracked() {
                                ignore_mod_issues(&conflict.get_value().profile.id, &r);
                            }
                            resolved();
                        }>
                        "Lancer quand même"
                    </button>
                </Show>
                <Show when=move || !issues().is_empty()>
                    <button type="button" on:click=fix disabled=move || busy.get() || missing_choice()
                        class="flex items-center gap-2 rounded-xl bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent/90 disabled:opacity-50">
                        <Show when=move || busy.get()><Icon name="CircleNotch" class="h-4 w-4 animate-spin"/></Show>
                        {move || if busy.get() { "Correction..." } else if missing_choice() { "Choisis une option pour chaque problème" } else { "Corriger et lancer" }}
                    </button>
                </Show>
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
