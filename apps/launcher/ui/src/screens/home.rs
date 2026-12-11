//! Accueil : instance active, état du lancement, bouton Jouer/Arrêter.

use crate::icons::Icon;
use crate::shell::decor::Citrouille;
use crate::state::{app, BugReportPrefill, Overlay, Screen};
use leptos::prelude::*;

fn fallback_status(state: &str) -> &'static str {
    match state {
        "downloading_java" => "Installation de Java…",
        "downloading_assets" => "Téléchargement des ressources…",
        "launching" => "Démarrage du jeu…",
        "running" => "Minecraft en cours d'exécution",
        "mod_conflict" => "Des mods ne sont pas compatibles",
        "error" => "Le lancement a échoué",
        _ => "Prêt",
    }
}

#[component]
pub fn HomeScreen() -> impl IntoView {
    let state = app();
    let profile = Memo::new(move |_| state.main_profile());
    let running = move || state.running.get();
    let status = move || state.status.get();
    let progress = move || if running() { status().progress.clamp(0.0, 100.0).round() } else { 0.0 };
    let status_text = move || {
        let s = status();
        if s.text.trim().is_empty() { fallback_status(&s.state).to_string() } else { s.text.trim().to_string() }
    };
    let busy = move || running() && status().state != "running";
    let is_error = move || status().state == "error";
    let saison = move || crate::theme::banner(state.theme.get());

    let report_crash = move |_| {
        let p = profile.get_untracked();
        let s = status();
        state.bug_report.set(Some(BugReportPrefill {
            category: Some("Crash au lancement / en jeu".into()),
            description: Some(format!(
                "Le lancement de l'instance \"{}\" (Minecraft {}) a échoué avec l'erreur :\n{}",
                p.as_ref().map(|p| p.name.as_str()).unwrap_or("Inconnue"),
                p.as_ref().map(|p| p.minecraft_version.as_str()).unwrap_or(""),
                if s.text.is_empty() { "Erreur de démarrage inattendue" } else { &s.text }
            )),
        }));
        state.overlay.set(Overlay::ReportBug);
    };

    view! {
        <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
            <div class="@container min-h-0 flex-1 overflow-auto p-4 text-ink relative text-white">
                <div class="mx-auto flex h-full max-w-6xl flex-col gap-4 [@media(max-height:560px)]:gap-2">
                    <section aria-label="Instance active" class="home-rise relative min-h-0 flex-1 gap-6 overflow-hidden rounded-3xl p-5 flex items-center justify-start px-8 @3xl:px-12 @3xl:px-8 grid-cols-[minmax(0,1fr)_minmax(7rem,26%)] [@media(max-height:560px)]:p-3 @3xl:grid-cols-[minmax(0,1fr)_minmax(10rem,34%)]">
                        <div class="relative flex min-w-0 flex-col gap-4 max-w-2xl gap-5 [text-shadow:0_2px_24px_#000] [@media(max-height:700px)]:gap-2">
                            {move || saison().map(|(libelle, compte)| view! {
                                <span class="flex flex-wrap items-center gap-1.5 self-start rounded-sm bg-surface px-2 py-1 text-[11px] font-medium text-ink">
                                    <Citrouille class="size-[15px]"/>
                                    {libelle}
                                    {compte.map(|c| view! { <span class="text-neutral-400">"· "{c}</span> })}
                                </span>
                            })}
                            <div class="flex flex-col gap-1.5">
                                <h1 class="home-title m-0 break-words font-bold leading-none text-6xl @3xl:text-8xl tracking-tight">
                                    {move || profile.get().map(|p| p.name).unwrap_or_else(|| "Aucune instance".into())}
                                </h1>
                                <p class="m-0 text-sm text-neutral-400">
                                    {move || match profile.get() {
                                        Some(p) => {
                                            let mut parts = vec![format!("Minecraft {}", p.minecraft_version), p.profile_type_id];
                                            if let Some(n) = state.mod_count.get() { parts.push(format!("{n} mods")); }
                                            parts.retain(|s| !s.is_empty());
                                            parts.join(" · ")
                                        }
                                        None => "Crée une instance pour commencer à jouer.".into(),
                                    }}
                                </p>
                            </div>
                            <div class="flex max-w-[440px] flex-col gap-1.5">
                                <div role="status" class="flex items-baseline justify-between gap-3 text-sm text-neutral-400">
                                    <span class=move || format!("min-w-0 truncate {}", if is_error() { "text-red-700 font-medium" } else { "" })>{status_text}</span>
                                    <Show when=busy>
                                        <span class="whitespace-nowrap">{progress}" %"</span>
                                    </Show>
                                </div>
                                <Show when=is_error>
                                    <button type="button" on:click=report_crash class="flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:text-red-800 transition-colors self-start mt-0.5">
                                        <Icon name="Warning" weight="fill" class="size-3.5"/>
                                        <span>"Signaler ce crash"</span>
                                    </button>
                                </Show>
                                <Show when=busy>
                                    <div class="h-1.5 overflow-hidden rounded-[3px] bg-well">
                                        <div class="h-full bg-accent transition-[width] duration-200" style:width=move || format!("{}%", progress())></div>
                                    </div>
                                </Show>
                            </div>
                            <div class="flex items-center gap-2 flex-wrap">
                                <button type="button" disabled=move || profile.with(Option::is_none)
                                    on:click=move |_| if running() { state.cancel() } else if let Some(p) = profile.get_untracked() { state.play(p) }
                                    class=move || format!("flex min-h-12 items-center rounded-full gap-2 px-6 [@media(max-height:560px)]:min-h-10 text-base font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 {}",
                                        if running() { "bg-red-700 text-white hover:bg-red-800" } else { "bg-white text-black hover:bg-white/90" })>
                                    {move || if running() {
                                        view! { <Icon name="X" weight="bold" class="size-4"/> "Arrêter" }.into_any()
                                    } else {
                                        view! { <Icon name="Play" weight="fill" class="size-4"/> "Jouer" }.into_any()
                                    }}
                                </button>
                                <button type="button" on:click=move |_| state.screen.set(Screen::Versions)
                                    class="flex items-center gap-2 whitespace-nowrap px-4 py-2 text-left rounded-full border border-white/25 text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                                    <Icon name="Stack" weight="fill" class="size-4"/>
                                    <span class="text-sm font-semibold">"Changer de version"</span>
                                </button>
                            </div>
                        </div>
                    </section>
                </div>
            </div>
        </div>
    }
}
