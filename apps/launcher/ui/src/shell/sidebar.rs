//! Barre latérale : navigation, repli, menu des comptes.

use super::decor::ToileDAraignee;
use crate::icons::Icon;
use crate::state::{app, Screen};
use crate::util;
use leptos::html::Div;
use leptos::prelude::*;

struct NavItem {
    screen: Screen,
    icon: &'static str,
    label: &'static str,
    upcoming: bool,
}

const PRIMARY: [NavItem; 6] = [
    NavItem { screen: Screen::Home, icon: "House", label: "Accueil", upcoming: false },
    NavItem { screen: Screen::Versions, icon: "Stack", label: "Profils", upcoming: false },
    NavItem { screen: Screen::Mods, icon: "PuzzlePiece", label: "Mods", upcoming: false },
    NavItem { screen: Screen::Cosmetics, icon: "TShirt", label: "Cosmétiques", upcoming: true },
    NavItem { screen: Screen::Shop, icon: "Storefront", label: "Boutique", upcoming: true },
    NavItem { screen: Screen::Accounts, icon: "UserCircle", label: "Comptes", upcoming: false },
];

const SECONDARY: [NavItem; 2] = [
    NavItem { screen: Screen::Settings, icon: "GearSix", label: "Paramètres", upcoming: false },
    NavItem { screen: Screen::Logs, icon: "TerminalWindow", label: "Journaux", upcoming: false },
];

#[component]
pub fn Sidebar() -> impl IntoView {
    let state = app();
    let collapsed = RwSignal::new(util::storage_get("paranoia.sidebarRepliee").as_deref() == Some("1"));
    let animate = RwSignal::new(false);
    let menu_open = RwSignal::new(false);
    let menu_ref = NodeRef::<Div>::new();

    let toggle = move |_| {
        animate.set(true);
        collapsed.update(|c| *c = !*c);
        util::storage_set("paranoia.sidebarRepliee", if collapsed.get_untracked() { "1" } else { "0" });
    };
    let outside = window_event_listener(leptos::ev::mousedown, move |e| {
        if !menu_open.get_untracked() {
            return;
        }
        let inside = menu_ref.get_untracked().zip(e.target()).is_some_and(|(menu, target)| {
            use wasm_bindgen::JsCast;
            target.dyn_ref::<web_sys::Node>().is_some_and(|n| menu.contains(Some(n)))
        });
        if !inside {
            menu_open.set(false);
        }
    });
    on_cleanup(move || outside.remove());

    let nav = move |items: &'static [NavItem]| {
        items
            .iter()
            .map(|item| {
                let count = move || (item.screen == Screen::Mods).then(|| state.mod_count.get()).flatten();
                view! { <NavButton item=item collapsed=collapsed count=Signal::derive(count)/> }
            })
            .collect_view()
    };

    view! {
        <nav aria-label="Navigation principale"
            class=move || format!("relative z-10 flex shrink-0 flex-col justify-between gap-4 border-r border-divider bg-ground px-3 py-5 {}",
                if animate.get() { "transition-[width] duration-[350ms] ease-[cubic-bezier(0.65,0,0.35,1)] motion-reduce:transition-none" } else { "" })
            style:width=move || if collapsed.get() { "72px" } else { "248px" }>
            <Show when=move || !collapsed.get()>
                <ToileDAraignee class="left-0 top-0 size-[140px] text-neutral-300"/>
            </Show>
            <div class="no-scrollbar flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
                <div class="mb-4 flex shrink-0 items-center gap-2 overflow-hidden">
                    <span class="grid h-8 w-12 shrink-0 place-items-center rounded-full bg-accent">
                        <img alt="" src="/assets/paranoia-emblem.png" class="h-5 w-auto brightness-0 invert"/>
                    </span>
                    <Show when=move || !collapsed.get()>
                        <span class="font-display text-sm font-bold tracking-tight">"PARANOIA"</span>
                    </Show>
                </div>
                <button type="button" on:click=toggle aria-expanded=move || (!collapsed.get()).to_string()
                    aria-label=move || if collapsed.get() { "Déplier le menu" } else { "Replier le menu" }
                    title=move || if collapsed.get() { "Déplier le menu" } else { "Replier le menu" }
                    class="mb-2 grid h-8 w-12 shrink-0 place-items-center self-end rounded-md text-neutral-400 transition-colors hover:bg-well hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
                    <Icon name="CaretLeft" weight="bold" class=Signal::derive(move || format!("size-3.5 transition-transform {}", if collapsed.get() { "rotate-180" } else { "" }))/>
                </button>
                {nav(&PRIMARY)}
            </div>
            <div class="flex shrink-0 flex-col gap-1.5">
                {nav(&SECONDARY)}
                <div node_ref=menu_ref class="relative">
                    <Show when=move || menu_open.get()>
                        <AccountMenu close=move || menu_open.set(false)/>
                    </Show>
                    <button type="button" on:click=move |_| menu_open.update(|o| *o = !*o)
                        class="elev-sm flex w-full items-center gap-2 rounded-md bg-well p-[7px] text-left transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                        <span class="size-[34px] shrink-0 overflow-hidden rounded-sm bg-gradient-to-br from-accent-700 to-accent-500">
                            {move || state.account.get().filter(|a| !a.minecraft_username.is_empty()).map(|a| view! {
                                <img alt="" class="size-full" src=format!("https://minotar.net/helm/{}/68", a.minecraft_username)/>
                            })}
                        </span>
                        <span class=move || if collapsed.get() { "sr-only" } else { "flex min-w-0 flex-1 flex-col" }>
                            <span class="truncate text-sm font-medium">
                                {move || state.account.get().map(|a| a.minecraft_username).unwrap_or_else(|| "Hors ligne".into())}
                            </span>
                            <span class="truncate text-xs text-neutral-400">
                                {move || if state.account.with(Option::is_some) { "Compte Microsoft" } else { "Aucun compte" }}
                            </span>
                        </span>
                        <Show when=move || !collapsed.get()>
                            <Icon name="CaretUpDown" weight="bold" class="size-3.5 shrink-0 text-neutral-400"/>
                        </Show>
                    </button>
                </div>
            </div>
        </nav>
    }
}

#[component]
fn AccountMenu(close: impl Fn() + Copy + Send + Sync + 'static) -> impl IntoView {
    let state = app();
    view! {
        <div class="elev-md absolute bottom-full left-0 w-56 mb-2 flex flex-col gap-1 rounded-md border border-divider bg-surface p-1.5 shadow-2xl z-50 enter-rise">
            <div class="flex items-center justify-between px-2 py-1 text-xs text-neutral-400 font-semibold">
                <span>"Comptes"</span>
                {move || { let n = state.accounts.with(Vec::len); (n > 1).then(|| view! { <span class="text-[11px] text-neutral-500 font-normal">{n}</span> }) }}
            </div>
            <div class="flex flex-col gap-1 max-h-48 overflow-y-auto no-scrollbar">
                <For each=move || state.accounts.get() key=|a| a.id.clone() let:acc>
                    {
                        let id = acc.id.clone();
                        let current = Memo::new(move |_| state.account.with(|a| a.as_ref().is_some_and(|a| a.id == id)));
                        let name = acc.minecraft_username.clone();
                        view! {
                            <button type="button"
                                on:click=move |_| { if !current.get() { state.switch_account(acc.clone()); } close(); }
                                class=move || format!("flex items-center gap-2 rounded-md p-1.5 text-left transition-colors {}",
                                    if current.get() { "bg-accent/15 text-accent-200 border border-accent/30" } else { "hover:bg-neutral-800 text-neutral-200 border border-transparent" })>
                                <span class="size-6 shrink-0 overflow-hidden rounded-sm bg-neutral-700">
                                    <img alt="" class="size-full" src=format!("https://minotar.net/helm/{name}/48")/>
                                </span>
                                <span class="flex-1 min-w-0 truncate text-xs font-medium">{name.clone()}</span>
                                <Show when=move || current.get()>
                                    <Icon name="Check" weight="bold" class="size-3.5 shrink-0 text-accent"/>
                                </Show>
                            </button>
                        }
                    }
                </For>
            </div>
            <div class="my-1 border-t border-divider"></div>
            <button type="button" on:click=move |_| { close(); state.connect_microsoft(); }
                class="flex items-center gap-2 rounded-md p-1.5 text-left text-xs font-medium text-neutral-300 hover:bg-neutral-800 hover:text-ink transition-colors">
                <Icon name="Plus" weight="bold" class="size-3.5 text-accent-300"/>
                <span>"Ajouter un compte"</span>
            </button>
            <button type="button" on:click=move |_| { close(); state.screen.set(Screen::Accounts); }
                class="flex items-center gap-2 rounded-md p-1.5 text-left text-xs font-medium text-neutral-400 hover:bg-neutral-800 hover:text-ink transition-colors">
                <Icon name="UserCircle" weight="fill" class="size-3.5"/>
                <span>"Gérer les comptes"</span>
            </button>
        </div>
    }
}

#[component]
fn NavButton(item: &'static NavItem, collapsed: RwSignal<bool>, count: Signal<Option<usize>>) -> impl IntoView {
    let state = app();
    let active = move || state.screen.get().parent() == item.screen;
    view! {
        <button type="button" on:click=move |_| state.screen.set(item.screen)
            title=move || collapsed.get().then_some(item.label)
            aria-current=move || active().then_some("page")
            class=move || format!("relative flex shrink-0 items-center gap-3 overflow-hidden rounded-md px-3.5 py-2.5 text-left text-[15px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent {}",
                if active() { "text-ink" } else { "text-neutral-200 hover:bg-well" })>
            <Show when=active>
                <span aria-hidden="true" class="nav-active pointer-events-none absolute inset-0 rounded-md"></span>
            </Show>
            <Icon name=item.icon weight="fill" class=Signal::derive(move || format!("relative size-5 shrink-0 {}", if active() { "text-accent-300" } else { "" }))/>
            <span class=move || if collapsed.get() { "sr-only" } else { "relative flex-1 truncate" }>{item.label}</span>
            <Show when=move || item.upcoming && !collapsed.get()>
                <span class="relative shrink-0 rounded-sm border border-neutral-700 bg-neutral-800/30 px-1.5 py-px text-[10px] font-medium text-neutral-400" title="À venir">"bientôt"</span>
            </Show>
            {move || count.get().filter(|_| !collapsed.get()).map(|n| view! { <span class="relative shrink-0 text-[12.5px] text-neutral-300">{n}</span> })}
        </button>
    }
}
