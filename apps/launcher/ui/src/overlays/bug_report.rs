//! Signalement de bug : catégorie, description, log du jeu et infos système joints.

use crate::api;
use crate::icons::Icon;
use crate::state::{app, Overlay};
use crate::types::LogFile;
use leptos::prelude::*;
use leptos::task::spawn_local;
use serde_json::json;
use wasm_bindgen::{JsCast, JsValue};

const CATEGORIES: [&str; 4] = ["Crash au lancement / en jeu", "Problème visuel / Interface", "Performance / Lags", "Autre problème"];
const UNKNOWN: &str = "Inconnu";

fn method(obj: &JsValue, name: &str, args: &[JsValue]) -> Option<JsValue> {
    let f: js_sys::Function = js_sys::Reflect::get(obj, &name.into()).ok()?.dyn_into().ok()?;
    let r = f.apply(obj, &args.iter().collect::<js_sys::Array>()).ok()?;
    (!r.is_null() && !r.is_undefined()).then_some(r)
}

fn gpu_info() -> String {
    let probe = || {
        let canvas: JsValue = document().create_element("canvas").ok()?.into();
        let gl = method(&canvas, "getContext", &["webgl".into()]).or_else(|| method(&canvas, "getContext", &["experimental-webgl".into()]))?;
        let ext = method(&gl, "getExtension", &["WEBGL_debug_renderer_info".into()])?;
        let param = js_sys::Reflect::get(&ext, &"UNMASKED_RENDERER_WEBGL".into()).ok()?;
        method(&gl, "getParameter", &[param])?.as_string().filter(|s| !s.is_empty())
    };
    probe().unwrap_or_else(|| UNKNOWN.into())
}

const INPUT: &str = "w-full rounded-lg border border-divider bg-ground px-3 py-2 text-xs font-medium text-ink placeholder:text-neutral-500 outline-none transition-colors hover:border-neutral-700 focus:border-accent";

#[component]
pub fn BugReportModal() -> impl IntoView {
    let state = app();
    let prefill = state.bug_report.get_untracked().unwrap_or_default();
    let close = move || state.overlay.set(Overlay::None);
    let category = RwSignal::new(prefill.category.clone().unwrap_or_else(|| CATEGORIES[0].into()));
    let title = RwSignal::new(if prefill.category.as_deref() == Some("Crash") { "Crash détecté au lancement".to_string() } else { String::new() });
    let description = RwSignal::new(prefill.description.clone().unwrap_or_default());
    let attach_logs = RwSignal::new(true);
    let detected_logs = RwSignal::new(Vec::<String>::new());
    let literal = RwSignal::new(None::<LogFile>);
    let gpu = gpu_info();
    let loading = RwSignal::new(false);
    let error = RwSignal::new(None::<String>);
    let success = RwSignal::new(None::<String>);
    let profile = state.main_profile();
    let account = state.account.get_untracked();
    let ram_max_mb = state.settings.with_untracked(|s| s.as_ref().map(|s| s.ram_max_mb));

    let pid = profile.as_ref().map(|p| p.id.clone());
    spawn_local(async move {
        match api::log_file(pid).await {
            Ok(info) => {
                if !info.content.is_empty() {
                    detected_logs.set(info.content.split('\n').map(str::to_string).collect());
                }
                literal.set(Some(info));
            }
            Err(_) => detected_logs.set(api::game_logs().await.unwrap_or_default()),
        }
    });

    let (p, a, g) = (profile.clone(), account.clone(), gpu.clone());
    let submit = move |e: leptos::ev::SubmitEvent| {
        e.prevent_default();
        let (t, d) = (title.get_untracked().trim().to_string(), description.get_untracked().trim().to_string());
        if t.is_empty() || d.is_empty() {
            error.set(Some("Merci de remplir le titre et la description.".into()));
            return;
        }
        loading.set(true);
        error.set(None);
        let (p, a, g) = (p.clone(), a.clone(), g.clone());
        spawn_local(async move {
            let (mut logs, mut log_file_name) = (None, None);
            if attach_logs.get_untracked() {
                match literal.get_untracked().filter(|l| !l.content.is_empty()) {
                    Some(l) => (logs, log_file_name) = (Some(l.content), Some(l.file_name)),
                    None => {
                        let latest = api::game_logs().await.unwrap_or_else(|_| detected_logs.get_untracked());
                        (logs, log_file_name) = (Some(latest.join("\n")), Some("latest.log".to_string()));
                    }
                }
            }
            let screen = window().screen().ok().map(|s| format!("{}x{}", s.width().unwrap_or(0), s.height().unwrap_or(0)));
            let body = json!({
                "title": t,
                "description": d,
                "category": category.get_untracked(),
                "accountName": a.as_ref().map(|a| a.minecraft_username.clone()),
                "profileId": p.as_ref().map(|p| p.id.clone()),
                "logFileName": log_file_name,
                "systemInfo": {
                    "ramMaxMb": ram_max_mb,
                    "launcherVersion": state.version.get_untracked(),
                    "minecraftVersion": p.as_ref().map(|p| p.minecraft_version.clone()),
                    "profileName": p.as_ref().map(|p| p.name.clone()),
                    "profileType": p.as_ref().map(|p| p.profile_type_id.clone()),
                    "graphicsMode": p.as_ref().map(|p| p.graphics_mode_id.clone()),
                    "gpu": (g != UNKNOWN).then_some(g),
                    "screenResolution": screen,
                },
                "logs": logs,
            });
            match api::bug_report(body).await {
                Ok(res) => {
                    success.set(Some(res["warning"].as_str().map(str::to_string).unwrap_or_else(|| "Signalement envoyé avec succès ! Merci de ton aide.".into())));
                    crate::util::after(2200, close);
                }
                Err(e) => error.set(Some(if e.message.is_empty() { "Erreur lors de l'envoi du signalement.".into() } else { e.message })),
            }
            loading.set(false);
        });
    };

    let player = account.map(|a| a.minecraft_username).unwrap_or_else(|| "Anonyme".into());
    let instance = format!(
        "Instance : {} ({})",
        profile.as_ref().map(|p| p.name.clone()).unwrap_or_else(|| "Défaut".into()),
        profile.as_ref().map(|p| p.minecraft_version.clone()).unwrap_or_else(|| "—".into())
    );
    let ram = ram_max_mb.filter(|r| *r > 0).map(|r| format!("{} Go", (r as f64 / 1024.0).round())).unwrap_or_else(|| "Défaut".into());

    view! {
        <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div class="modal-fade absolute inset-0 bg-black/70 backdrop-blur-sm" on:click=move |_| close()></div>
            <div class="modal-pop relative z-10 w-full max-w-lg rounded-2xl border border-divider bg-surface p-6 shadow-2xl">
                <div class="mb-4 flex items-center justify-between border-b border-divider pb-3">
                    <div class="flex items-center gap-2 text-ink">
                        <Icon name="BugBeetle" class="size-5 text-accent-400"/>
                        <h2 class="text-lg font-bold">"Signaler un bug"</h2>
                    </div>
                    <button type="button" aria-label="Fermer" on:click=move |_| close() class="rounded-md p-1 text-neutral-400 transition-colors hover:text-ink">
                        <Icon name="X" class="size-4"/>
                    </button>
                </div>
                {move || match success.get() {
                    Some(msg) => view! {
                        <div class="flex flex-col items-center justify-center gap-3 py-8 text-center">
                            <span class="modal-pop"><Icon name="CheckCircle" class="size-12 text-success"/></span>
                            <p class="text-sm font-semibold text-ink">{msg}</p>
                        </div>
                    }.into_any(),
                    None => view! {
                        <form on:submit=submit.clone() class="flex flex-col gap-4">
                            {move || error.get().map(|e| view! {
                                <div class="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 p-2.5 text-xs text-danger">
                                    <Icon name="Warning" class="size-4 shrink-0"/>
                                    <span>{e}</span>
                                </div>
                            })}
                            <div>
                                <label for="bug-category" class="mb-1.5 block text-xs font-semibold text-neutral-300">"Catégorie"</label>
                                <select id="bug-category" on:change=move |e| category.set(event_target_value(&e)) prop:value=move || category.get() class=INPUT>
                                    {CATEGORIES.iter().map(|c| view! { <option value=*c>{*c}</option> }).collect_view()}
                                </select>
                            </div>
                            <div>
                                <label for="bug-title" class="mb-1.5 block text-xs font-semibold text-neutral-300">"Titre court"</label>
                                <input id="bug-title" type="text" bind:value=title placeholder="Ex: Le jeu plante dès que j'appuie sur Jouer" class=INPUT maxlength="120" required/>
                            </div>
                            <div>
                                <label for="bug-description" class="mb-1.5 block text-xs font-semibold text-neutral-300">"Description détaillée"</label>
                                <textarea id="bug-description" bind:value=description placeholder="Que s'est-il passé ? Comment reproduire le problème ?" rows="4" maxlength="2000" required
                                    class="w-full resize-none rounded-lg border border-divider bg-ground p-3 text-xs font-medium text-ink placeholder:text-neutral-500 outline-none transition-colors hover:border-neutral-700 focus:border-accent"></textarea>
                            </div>
                            <div class="flex flex-col gap-2 rounded-xl border border-divider bg-ground/50 p-3">
                                <label class="flex cursor-pointer select-none items-center gap-2">
                                    <input type="checkbox" bind:checked=attach_logs class="size-3.5 rounded border-divider bg-surface text-accent"/>
                                    <span class="flex flex-wrap items-center gap-1.5 text-xs font-medium text-neutral-300">
                                        <span>"Joindre le fichier de log"</span>
                                        {move || match literal.get() {
                                            Some(l) => view! { <span class="rounded bg-accent/20 px-1.5 py-0.5 font-mono text-[11px] text-accent">{format!("{} ({} lignes)", l.file_name, l.lines_count)}</span> }.into_any(),
                                            None => view! { <span>{format!("({} lignes)", detected_logs.with(Vec::len))}</span> }.into_any(),
                                        }}
                                        <span>"et infos système"</span>
                                    </span>
                                </label>
                                <div class="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-neutral-500">
                                    <span>{format!("Joueur : {player}")}</span>
                                    <span>{instance.clone()}</span>
                                    <span>{format!("RAM allouée : {ram}")}</span>
                                    {(gpu != UNKNOWN).then(|| view! { <span>{format!("GPU : {gpu}")}</span> })}
                                </div>
                            </div>
                            <div class="flex items-center justify-end gap-2 border-t border-divider pt-2">
                                <button type="button" on:click=move |_| close() disabled=move || loading.get()
                                    class="rounded-lg px-4 py-2 text-xs font-semibold text-neutral-400 transition-colors hover:text-ink">"Annuler"</button>
                                <button type="submit" disabled=move || loading.get()
                                    class="flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50">
                                    {move || if loading.get() { view! { <Icon name="CircleNotch" class="size-3.5 animate-spin"/> }.into_any() } else { view! { <Icon name="PaperPlaneTilt" class="size-3.5"/> }.into_any() }}
                                    <span>"Envoyer le signalement"</span>
                                </button>
                            </div>
                        </form>
                    }.into_any(),
                }}
            </div>
        </div>
    }
}
