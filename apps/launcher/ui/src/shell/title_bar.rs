//! Barre de titre personnalisée : version, interrupteur du mode événement, boutons de fenêtre.

use crate::icons::Icon;
use crate::js;
use crate::state::app;
use leptos::prelude::*;
use leptos::task::spawn_local;

#[component]
pub fn TitleBar(#[prop(optional)] event_switch: bool) -> impl IntoView {
    let state = app();
    let maximized = RwSignal::new(false);
    let sync = move || {
        spawn_local(async move {
            if let Ok(v) = js::window_action("isMaximized").await {
                maximized.set(v.as_bool().unwrap_or(false));
            }
        })
    };
    sync();
    let on_resize = window_event_listener(leptos::ev::resize, move |_| sync());
    on_cleanup(move || on_resize.remove());
    let action = |name: &'static str| move |_| spawn_local(async move {
        let _ = js::window_action(name).await;
    });

    view! {
        <div data-tauri-drag-region="" class="flex h-12 shrink-0 items-center justify-between border-b border-divider bg-ground px-3">
            <div data-tauri-drag-region="" class="flex min-w-0 items-center gap-3">
                <span class="truncate text-xs uppercase tracking-[0.08em] text-neutral-300">
                    "Paranoia Launcher " {move || state.version.get()}
                </span>
            </div>
            <div class="flex shrink-0 items-center gap-1.5 text-neutral-300">
                <Show when=move || event_switch>
                    <button type="button" role="switch" aria-checked=move || state.event_mode.get().to_string()
                        on:click=move |_| state.toggle_event() title="Mode événement"
                        class="mr-2 flex items-center gap-2 text-xs uppercase tracking-[0.08em] transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                        "Événement"
                        <span class=move || format!("flex h-[18px] w-8 items-center rounded-full p-0.5 transition-colors duration-200 {}", if state.event_mode.get() { "bg-accent-600" } else { "bg-well" })>
                            <span class=move || format!("size-3.5 rounded-full bg-on-accent shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] {}", if state.event_mode.get() { "translate-x-3.5" } else { "" })></span>
                        </span>
                    </button>
                </Show>
                <WindowButton label=Signal::derive(|| "Réduire".to_string()) on_click=action("minimize")>
                    <Icon name="Minus" weight="bold" class="size-3.5"/>
                </WindowButton>
                <WindowButton label=Signal::derive(move || if maximized.get() { "Restaurer".into() } else { "Agrandir".into() }) on_click=action("toggleMaximize")>
                    {move || if maximized.get() {
                        view! { <Icon name="Copy" weight="bold" class="size-3.5"/> }
                    } else {
                        view! { <Icon name="Square" weight="bold" class="size-3.5"/> }
                    }}
                </WindowButton>
                <WindowButton label=Signal::derive(|| "Fermer".to_string()) danger=true on_click=action("close")>
                    <Icon name="X" weight="bold" class="size-3.5"/>
                </WindowButton>
            </div>
        </div>
    }
}

#[component]
fn WindowButton(
    label: Signal<String>,
    #[prop(optional)] danger: bool,
    on_click: impl Fn(leptos::ev::MouseEvent) + 'static,
    children: Children,
) -> impl IntoView {
    let hover = if danger { "hover:bg-accent-800 hover:text-white" } else { "hover:bg-well hover:text-ink" };
    view! {
        <button aria-label=label title=label type="button" on:click=on_click
            class=format!("grid size-7 place-items-center rounded-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent {hover}")>
            {children()}
        </button>
    }
}
