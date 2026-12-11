//! Panneau latéral des réglages d'une instance : général, touches, dossier, duplication, suppression.

use crate::api;
use crate::icons::Icon;
use crate::state::{app, Screen};
use crate::types::Profile;
use leptos::html::Button;
use leptos::prelude::*;
use leptos::task::spawn_local;
use serde_json::json;

#[component]
pub fn InstanceSettings(open: RwSignal<bool>, profile: Memo<Profile>) -> impl IntoView {
    let close_ref = NodeRef::<Button>::new();
    let keys = window_event_listener(leptos::ev::keydown, move |e| {
        if open.get_untracked() && e.key() == "Escape" {
            open.set(false);
        }
    });
    on_cleanup(move || keys.remove());
    Effect::new(move |_| {
        if open.get() {
            if let Some(b) = close_ref.get() {
                let _ = b.focus();
            }
        }
    });
    view! {
        <Show when=move || open.get()>
            <div class="fixed inset-x-0 bottom-0 top-12 z-40 flex justify-end">
                <div aria-hidden="true" class="modal-fade absolute inset-0 bg-ground/70" on:click=move |_| open.set(false)></div>
                <aside role="dialog" aria-modal="true" aria-labelledby="instance-settings-title" class="drawer-in elev-lg relative flex h-full w-full max-w-[420px] flex-col bg-surface">
                    <header class="flex items-center justify-between gap-3 border-b border-divider px-5 py-4">
                        <div class="flex min-w-0 flex-col">
                            <h2 id="instance-settings-title" class="m-0 text-[16px] font-medium">"Réglages de l'instance"</h2>
                            <p class="m-0 truncate text-[12.5px] text-neutral-400">{move || profile.get().name}</p>
                        </div>
                        <button node_ref=close_ref type="button" aria-label="Fermer les réglages" on:click=move |_| open.set(false)
                            class="grid size-8 shrink-0 place-items-center rounded-md text-neutral-400 transition-colors hover:bg-well hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                            <Icon name="X" class="size-4"/>
                        </button>
                    </header>
                    <div class="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-5 py-6">
                        <GeneralForm profile=profile open=open/>
                        <KeybindsImport profile_id=profile.get_untracked().id/>
                        <FolderAction profile_id=profile.get_untracked().id/>
                    </div>
                    <DangerZone profile=profile open=open/>
                </aside>
            </div>
        </Show>
    }
}

const FIELD: &str = "w-full rounded-md border border-divider bg-well px-3 py-2 text-[14px] text-ink outline-none transition-colors focus:border-accent";

#[component]
fn GeneralForm(profile: Memo<Profile>, open: RwSignal<bool>) -> impl IntoView {
    let state = app();
    let name = RwSignal::new(String::new());
    let version = RwSignal::new(String::new());
    let ram_mb = RwSignal::new(4096u32);
    let resolution = RwSignal::new(String::new());
    let saving = RwSignal::new(false);
    let error = RwSignal::new(None::<String>);
    Effect::new(move |_| {
        let p = profile.get();
        name.set(p.name.clone());
        version.set(p.minecraft_version.clone());
        ram_mb.set(if p.ram_mb == 0 { 4096 } else { p.ram_mb });
        resolution.set(if p.resolution.is_empty() { "1920x1080".into() } else { p.resolution.clone() });
    });
    let versions = move || {
        let p = profile.get();
        let mut list = vec![p.minecraft_version.clone()];
        for v in state.config.with(|c| c.as_ref().map(|c| c.supported_minecraft_versions.clone()).unwrap_or_default()) {
            if !list.contains(&v) {
                list.push(v);
            }
        }
        list
    };
    let dirty = move || {
        let p = profile.get();
        name.get().trim() != p.name || version.get() != p.minecraft_version || ram_mb.get() != p.ram_mb || resolution.get().trim() != p.resolution
    };
    let save = move |e: leptos::ev::SubmitEvent| {
        e.prevent_default();
        let p = profile.get_untracked();
        saving.set(true);
        error.set(None);
        let n = name.get_untracked().trim().to_string();
        let r = resolution.get_untracked().trim().to_string();
        let patch = json!({
            "name": if n.is_empty() { p.name.clone() } else { n },
            "minecraftVersion": version.get_untracked(),
            "ramMb": ram_mb.get_untracked(),
            "resolution": if r.is_empty() { p.resolution.clone() } else { r },
        });
        spawn_local(async move {
            match api::update_profile(&p.id, patch).await {
                Ok(_) => {
                    if let Ok(list) = api::profiles().await {
                        state.profiles.set(list);
                    }
                    open.set(false);
                }
                Err(e) => error.set(Some(if e.message.is_empty() { "Enregistrement impossible".into() } else { e.message })),
            }
            saving.set(false);
        });
    };
    view! {
        <form on:submit=save class="flex flex-col gap-5">
            <h3 class="m-0 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-400">"Général"</h3>
            <div class="flex flex-col gap-2">
                <label for="is-name" class="text-[13px] font-medium">"Nom"</label>
                <input id="is-name" bind:value=name class=FIELD required/>
            </div>
            <div class="flex flex-col gap-2">
                <label for="is-version" class="text-[13px] font-medium">"Version de Minecraft"</label>
                <select id="is-version" class=format!("{FIELD} cursor-pointer font-mono")
                    on:change=move |e| version.set(event_target_value(&e)) prop:value=move || version.get()>
                    {move || versions().into_iter().map(|v| view! { <option value=v.clone() selected=version.get_untracked() == v>{v.clone()}</option> }).collect_view()}
                </select>
                <Show when=move || version.get() != profile.get().minecraft_version>
                    <p class="m-0 text-[12px] text-neutral-400">
                        {move || format!("Les mods installés restent ceux de {}. Vérifie qu'ils existent pour {}.", profile.get().minecraft_version, version.get())}
                    </p>
                </Show>
            </div>
            <div class="flex flex-col gap-2">
                <div class="flex items-baseline justify-between">
                    <label for="is-ram" class="text-[13px] font-medium">"Mémoire allouée"</label>
                    <span class="font-mono text-[13px] tabular-nums text-ink">{move || format!("{} Go", (ram_mb.get() as f64 / 1024.0).round())}</span>
                </div>
                <input id="is-ram" type="range" min="1024" max="16384" step="1024" prop:value=move || ram_mb.get().to_string()
                    on:input=move |e| ram_mb.set(event_target_value(&e).parse().unwrap_or(4096)) class="w-full cursor-pointer accent-accent"/>
                <div class="flex justify-between font-mono text-[11px] text-neutral-500"><span>"1 Go"</span><span>"16 Go"</span></div>
            </div>
            <div class="flex flex-col gap-2">
                <label for="is-res" class="text-[13px] font-medium">"Résolution"</label>
                <input id="is-res" bind:value=resolution placeholder="1920x1080" class=format!("{FIELD} font-mono")/>
                <p class="m-0 text-[12px] text-neutral-400">"Largeur et hauteur, par exemple 1920x1080."</p>
            </div>
            {move || error.get().map(|e| view! { <p role="alert" class="m-0 text-[13px] text-danger">{e}</p> })}
            <button type="submit" disabled=move || !dirty() || saving.get()
                class="flex items-center justify-center gap-2 rounded-md bg-accent-700 px-4 py-2.5 text-[14px] font-medium text-on-accent transition-[background-color,transform] hover:bg-accent-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <Show when=move || saving.get()><Icon name="CircleNotch" class="size-4 animate-spin"/></Show>
                {move || if saving.get() { "Enregistrement" } else { "Enregistrer" }}
            </button>
        </form>
    }
}

#[derive(Clone, serde::Deserialize)]
struct Detected {
    id: String,
    label: String,
    options_path: String,
}

#[component]
fn KeybindsImport(profile_id: String) -> impl IntoView {
    let sources = RwSignal::new(Vec::<(String, String, serde_json::Value)>::new());
    let selected = RwSignal::new(String::new());
    let busy = RwSignal::new(false);
    let message = RwSignal::new(None::<(bool, String)>);
    {
        let profile_id = profile_id.clone();
        spawn_local(async move {
            let mut found = vec![];
            if let Ok(list) = api::profiles().await {
                for p in list.into_iter().filter(|p| p.id != profile_id) {
                    found.push((format!("p:{}", p.id), format!("Cette appli : {}", p.name), json!({ "sourceProfileId": p.id })));
                }
            }
            if let Ok(list) = crate::tauri::invoke::<Vec<Detected>>("get_detected_profiles", &json!({})).await {
                for d in list {
                    found.push((format!("d:{}", d.id), d.label, json!({ "sourceOptionsPath": d.options_path })));
                }
            }
            sources.set(found);
        });
    }
    let profile_id = StoredValue::new(profile_id);
    let run = move |body: serde_json::Value| {
        busy.set(true);
        message.set(None);
        spawn_local(async move {
            match api::import_keybinds(&profile_id.get_value(), body).await {
                Ok(r) => {
                    let applied = r["applied"].as_u64().unwrap_or(0);
                    message.set(Some((true, if applied > 0 { format!("{applied} touche(s) importée(s).") } else { "Ces touches étaient déjà identiques.".into() })));
                }
                Err(e) => message.set(Some((false, if e.message.is_empty() { "Import impossible".into() } else { e.message }))),
            }
            busy.set(false);
        });
    };
    let current = move || sources.with(|s| s.iter().find(|(k, ..)| *k == selected.get()).map(|(.., b)| b.clone()));
    let pick_file = move |_| {
        spawn_local(async move {
            let files = crate::js::open_dialog(json!({ "multiple": false, "filters": [{ "name": "options.txt", "extensions": ["txt"] }] })).await;
            if let Some(f) = files.into_iter().next() {
                run(json!({ "sourceOptionsPath": f }));
            }
        });
    };
    view! {
        <div class="flex flex-col gap-3">
            <h3 class="m-0 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-400">
                <Icon name="Keyboard" class="size-3.5"/>
                "Touches"
            </h3>
            <p class="m-0 text-[12.5px] leading-snug text-neutral-400">
                "Reprends les touches d'une autre instance. Seules les touches sont copiées, pas la langue ni les graphismes."
            </p>
            <div class="flex gap-2">
                <label class="min-w-0 flex-1">
                    <span class="sr-only">"Instance dont reprendre les touches"</span>
                    <select on:change=move |e| selected.set(event_target_value(&e))
                        class="w-full cursor-pointer truncate rounded-md border border-divider bg-well px-3 py-2 text-[13.5px] text-ink outline-none transition-colors focus:border-accent">
                        <option value="">"Choisir une instance"</option>
                        {move || sources.get().into_iter().map(|(k, label, _)| view! { <option value=k>{label}</option> }).collect_view()}
                    </select>
                </label>
                <button type="button" disabled=move || current().is_none() || busy.get() on:click=move |_| if let Some(b) = current() { run(b) }
                    class="flex items-center gap-2 rounded-md border border-divider px-3.5 py-2 text-[13.5px] font-medium transition-colors hover:border-accent-700 hover:bg-well disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    <Show when=move || busy.get()><Icon name="CircleNotch" class="size-4 animate-spin"/></Show>
                    "Importer"
                </button>
            </div>
            <button type="button" disabled=move || busy.get() on:click=pick_file
                class="self-start text-[12.5px] text-accent-300 underline-offset-2 hover:underline disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                "ou choisir un fichier options.txt"
            </button>
            <div aria-live="polite">
                {move || message.get().map(|(ok, text)| view! {
                    <p role=if ok { "status" } else { "alert" } class=format!("m-0 text-[12.5px] {}", if ok { "text-neutral-200" } else { "text-danger" })>{text}</p>
                })}
            </div>
        </div>
    }
}

#[component]
fn FolderAction(profile_id: String) -> impl IntoView {
    let error = RwSignal::new(None::<String>);
    let open = move |_| {
        let id = profile_id.clone();
        error.set(None);
        spawn_local(async move {
            if let Err(e) = api::open_instance_folder(&id).await {
                error.set(Some(if e.message.is_empty() { "Dossier introuvable. Lance l'instance une fois pour le créer.".into() } else { e.message }));
            }
        });
    };
    view! {
        <div class="flex flex-col gap-2">
            <h3 class="m-0 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-400">"Dossier"</h3>
            <button type="button" on:click=open
                class="flex items-center gap-2 self-start rounded-md border border-divider px-3 py-2 text-[13.5px] font-medium transition-colors hover:border-accent-700 hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <Icon name="FolderOpen" class="size-4"/>
                "Ouvrir le dossier de l'instance"
            </button>
            <p class="m-0 text-[12px] text-neutral-400">"Sauvegardes, captures, mods et options.txt."</p>
            {move || error.get().map(|e| view! { <p role="alert" class="m-0 text-[12px] text-danger">{e}</p> })}
        </div>
    }
}

#[component]
fn DangerZone(profile: Memo<Profile>, open: RwSignal<bool>) -> impl IntoView {
    let state = app();
    let duplicating = RwSignal::new(false);
    let confirming = RwSignal::new(false);
    let error = RwSignal::new(None::<String>);
    Effect::new(move |_| {
        if confirming.get() {
            crate::util::after(4000, move || confirming.set(false));
        }
    });
    let duplicate = move |_| {
        let id = profile.get_untracked().id;
        duplicating.set(true);
        error.set(None);
        spawn_local(async move {
            match api::duplicate_profile(&id).await {
                Ok(_) => {
                    if let Ok(list) = api::profiles().await {
                        state.profiles.set(list);
                    }
                    open.set(false);
                }
                Err(e) => error.set(Some(if e.message.is_empty() { "Duplication impossible".into() } else { e.message })),
            }
            duplicating.set(false);
        });
    };
    let delete = move |_| {
        if !confirming.get_untracked() {
            confirming.set(true);
            return;
        }
        let id = profile.get_untracked().id;
        spawn_local(async move {
            match api::delete_profile(&id).await {
                Ok(()) => {
                    if let Ok(list) = api::profiles().await {
                        state.profiles.set(list);
                    }
                }
                Err(e) => state.set_error(e.message),
            }
            open.set(false);
            state.screen.set(Screen::Versions);
        });
    };
    view! {
        <footer class="flex flex-col gap-2 border-t border-divider px-5 py-4">
            {move || error.get().map(|e| view! { <p role="alert" class="m-0 text-[12.5px] text-danger">{e}</p> })}
            <div class="flex items-center gap-2">
                <button type="button" on:click=duplicate disabled=move || duplicating.get()
                    class="flex items-center gap-2 rounded-md px-3 py-2 text-[13.5px] text-neutral-300 transition-colors hover:bg-well hover:text-ink disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    {move || if duplicating.get() { view! { <Icon name="CircleNotch" class="size-4 animate-spin"/> }.into_any() } else { view! { <Icon name="Copy" class="size-4"/> }.into_any() }}
                    "Dupliquer"
                </button>
                <button type="button" on:click=delete
                    class=move || format!("ml-auto flex items-center gap-2 rounded-md px-3 py-2 text-[13.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger {}",
                        if confirming.get() { "bg-danger-dim text-ink" } else { "text-danger hover:bg-danger-dim/40" })>
                    <Icon name="Trash" class="size-4"/>
                    {move || if confirming.get() { "Confirmer la suppression" } else { "Supprimer" }}
                </button>
            </div>
        </footer>
    }
}
