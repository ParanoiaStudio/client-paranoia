//! Journaux du lancement et du jeu, rafraîchis chaque seconde.

use crate::api;
use crate::icons::Icon;
use crate::widgets::ScreenHeader;
use leptos::html::Div;
use leptos::prelude::*;
use leptos::task::spawn_local;
use std::time::Duration;

fn line_color(line: &str) -> &'static str {
    let upper = line.to_uppercase();
    if ["ERROR", "ERR", "EXCEPTION", "FATAL"].iter().any(|k| upper.contains(k)) {
        "text-danger font-medium"
    } else if upper.contains("WARN") {
        "text-warning font-medium"
    } else if ["[LAUNCHER]", "STARTING", "LAUNCHING"].iter().any(|k| upper.contains(k)) {
        "text-purple-400 font-medium"
    } else if upper.contains("DEBUG") {
        "text-zinc-500 text-xs"
    } else {
        "text-neutral-300"
    }
}

#[component]
pub fn LogsScreen() -> impl IntoView {
    view! {
        <div class="flex min-h-0 flex-1 flex-col gap-4 p-6">
            <ScreenHeader title="Journaux" subtitle="Sortie du service de lancement et du jeu."/>
            <div class="flex min-h-0 flex-1 flex-col"><LogsTab/></div>
        </div>
    }
}

#[component]
fn LogsTab() -> impl IntoView {
    let logs = RwSignal::new(Vec::<String>::new());
    let auto_scroll = RwSignal::new(true);
    let copied = RwSignal::new(false);
    let refreshing = RwSignal::new(false);
    let container = NodeRef::<Div>::new();

    let fetch = move |spinner: bool| {
        if spinner {
            refreshing.set(true);
        }
        spawn_local(async move {
            match api::game_logs().await {
                Ok(l) => {
                    if logs.with_untracked(|cur| *cur != l) {
                        logs.set(l);
                    }
                }
                Err(e) => web_sys::console::error_1(&format!("Failed to fetch logs: {}", e.message).into()),
            }
            if spinner {
                refreshing.set(false);
            }
        });
    };
    fetch(false);
    if let Ok(handle) = set_interval_with_handle(move || fetch(false), Duration::from_secs(1)) {
        on_cleanup(move || handle.clear());
    }
    Effect::new(move |_| {
        logs.track();
        if auto_scroll.get() {
            if let Some(el) = container.get() {
                el.set_scroll_top(el.scroll_height());
            }
        }
    });

    let copy = move |_| {
        let text = logs.with_untracked(|l| l.join("\n"));
        if text.is_empty() {
            return;
        }
        spawn_local(async move {
            if crate::js::copy_text(&text).await {
                copied.set(true);
                crate::util::after(2000, move || copied.set(false));
            }
        });
    };
    let clear = move |_| {
        spawn_local(async move {
            match api::clear_logs().await {
                Ok(_) => logs.set(vec![]),
                Err(e) => web_sys::console::error_1(&format!("Failed to clear logs: {}", e.message).into()),
            }
        });
    };

    view! {
        <div class="flex h-[420px] w-full flex-col text-sm">
            <div class="mb-3 flex shrink-0 items-center justify-between border-b border-zinc-800 pb-3">
                <div class="flex items-center gap-4">
                    <label class="flex cursor-pointer select-none items-center gap-2 text-xs text-zinc-400 hover:text-ink">
                        <input type="checkbox" bind:checked=auto_scroll
                            class="size-3.5 rounded border-divider bg-surface text-accent transition-colors hover:border-accent focus:ring-accent focus:ring-offset-surface"/>
                        "Défilement automatique"
                    </label>
                    <button type="button" on:click=move |_| fetch(true) title="Actualiser" aria-label="Actualiser" class="flex items-center gap-1 text-xs text-zinc-400 transition-colors hover:text-ink">
                        <Icon name="ArrowsClockwise" class=Signal::derive(move || format!("size-3.5 {}", if refreshing.get() { "animate-spin text-purple-400" } else { "" }))/>
                    </button>
                </div>
                <div class="flex items-center gap-2">
                    <button type="button" on:click=copy disabled=move || logs.with(Vec::is_empty)
                        class="flex items-center gap-1.5 rounded-md border border-divider bg-surface px-3 py-1.5 text-xs font-medium text-neutral-300 transition-all hover:bg-well hover:text-ink disabled:cursor-not-allowed disabled:opacity-40">
                        {move || if copied.get() {
                            view! { <Icon name="Check" class="size-3.5 text-success"/> <span class="text-success">"Copié !"</span> }.into_any()
                        } else {
                            view! { <Icon name="Copy" class="size-3.5"/> <span>"Copier"</span> }.into_any()
                        }}
                    </button>
                    <button type="button" on:click=clear disabled=move || logs.with(Vec::is_empty)
                        class="flex items-center gap-1.5 rounded-md border border-divider/60 bg-danger/10 px-3 py-1.5 text-xs font-medium text-danger transition-all hover:bg-danger/20 hover:text-danger disabled:cursor-not-allowed disabled:opacity-40">
                        <Icon name="Trash" class="size-3.5"/>
                        <span>"Effacer"</span>
                    </button>
                </div>
            </div>
            <div node_ref=container class="no-scrollbar relative min-h-0 flex-1 overflow-y-auto scroll-smooth rounded-lg border border-zinc-800 bg-black/75 p-4 font-mono">
                {move || if logs.with(Vec::is_empty) {
                    view! {
                        <div class="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-zinc-500">
                            <div class="flex size-8 animate-pulse items-center justify-center rounded-full border border-dashed border-divider">"$"</div>
                            <p class="text-xs">"Aucun log pour le moment."</p>
                            <p class="max-w-[250px] text-[10px] text-zinc-600">"Lancez le jeu ou effectuez une action pour voir les messages de diagnostic s'afficher ici."</p>
                        </div>
                    }.into_any()
                } else {
                    view! {
                        <div class="select-text space-y-1 text-xs">
                            {logs.get().into_iter().map(|line| { let color = line_color(&line); view! {
                                <div class=format!("whitespace-pre-wrap break-all leading-relaxed {color}")>{line}</div>
                            }}).collect_view()}
                        </div>
                    }.into_any()
                }}
            </div>
        </div>
    }
}
