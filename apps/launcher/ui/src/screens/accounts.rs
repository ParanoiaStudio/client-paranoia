//! Comptes Microsoft enregistrés : activer, supprimer, ajouter.

use crate::api::enc;
use crate::icons::Icon;
use crate::state::app;
use crate::widgets::ScreenHeader;
use leptos::prelude::*;

#[component]
pub fn AccountsScreen() -> impl IntoView {
    let state = app();
    view! {
        <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-6">
            <ScreenHeader title="Comptes" subtitle="Un seul compte peut être actif à la fois."/>
            {move || {
                let accounts = state.accounts.get();
                if accounts.is_empty() {
                    return view! { <p class="m-0 text-sm text-neutral-400">"Aucun compte enregistré."</p> }.into_any();
                }
                let active_id = state.account.with(|a| a.as_ref().map(|a| a.id.clone()));
                view! {
                    <div class="grid max-w-[780px] grid-cols-[repeat(auto-fit,minmax(270px,1fr))] gap-4">
                        {accounts.into_iter().map(|entry| {
                            let active = active_id.as_ref() == Some(&entry.id);
                            let (target, id) = (entry.clone(), entry.id.clone());
                            view! {
                                <div class=format!("flex items-center gap-2 rounded-md bg-surface p-3 transition-colors {}",
                                    if active { "border-2 border-accent-700 shadow-[0_0_22px_-10px_var(--color-accent)]" } else { "border-2 border-transparent hover:bg-well" })>
                                    <button type="button" disabled=active on:click=move |_| state.switch_account(target.clone())
                                        class="flex flex-1 items-center gap-3 text-left focus-visible:outline-none disabled:cursor-default">
                                        <span class="size-12 shrink-0 overflow-hidden rounded-sm bg-gradient-to-br from-accent-700 to-accent-500">
                                            <img alt="" class="size-full" src=format!("https://minotar.net/helm/{}/96", enc(&entry.minecraft_username))/>
                                        </span>
                                        <span class="flex min-w-0 flex-1 flex-col gap-px">
                                            <span class="truncate text-[15px] font-medium">{entry.minecraft_username.clone()}</span>
                                            <span class="truncate text-[12.5px] text-neutral-400">"Compte Microsoft"</span>
                                        </span>
                                        <span class="shrink-0 whitespace-nowrap text-[13px]">
                                            {if active {
                                                view! { <span class="rounded-[6px] bg-accent-800 px-2.5 py-0.5 text-[12px] text-accent-100">"Actif"</span> }.into_any()
                                            } else {
                                                view! { <span class="text-accent-300">"Activer"</span> }.into_any()
                                            }}
                                        </span>
                                    </button>
                                    <button type="button" title="Supprimer ce compte" aria-label="Supprimer ce compte"
                                        on:click=move |e| { e.stop_propagation(); state.delete_account(id.clone()); }
                                        class="shrink-0 rounded p-1.5 text-neutral-500 transition-colors hover:bg-danger/10 hover:text-danger">
                                        <Icon name="Trash" class="size-4"/>
                                    </button>
                                </div>
                            }
                        }).collect_view()}
                    </div>
                }.into_any()
            }}
            <button type="button" on:click=move |_| state.connect_microsoft() disabled=move || state.connecting.get()
                class="flex items-center gap-1.5 self-start whitespace-nowrap rounded-md border border-divider px-3 py-2 text-[13.5px] font-medium transition-colors hover:border-accent-700 hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50">
                <Icon name="Plus" class="size-3.5"/>
                {move || if state.connecting.get() { "Connexion…" } else { "Ajouter un compte" }}
            </button>
        </div>
    }
}
