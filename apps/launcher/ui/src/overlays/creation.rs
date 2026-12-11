//! Assistant de création d'instance en quatre étapes et choix de version illustré.

use crate::api;
use crate::i18n::t;
use crate::icons::Icon;
use crate::state::{app, Overlay};
use crate::util;
use leptos::prelude::*;
use leptos::task::spawn_local;
use serde_json::json;
use std::collections::HashMap;

pub const VERSION_KEY: &str = "paranoia.versionPreferee";
const FOCUS: &str = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const EASE: &str = "ease-[cubic-bezier(0.23,1,0.32,1)]";
const STEPS: [&str; 4] = ["Nom", "Style de jeu", "Version", "Options"];

#[derive(Clone, PartialEq, serde::Deserialize)]
pub struct Detected {
    pub id: String,
    pub label: String,
    pub options_path: String,
    #[serde(default)]
    pub launcher: String,
}

#[component]
fn Label(children: Children) -> impl IntoView {
    view! { <div class="mb-2 text-sm font-bold text-neutral-400">{children()}</div> }
}

#[component]
pub fn ProfileCreation() -> impl IntoView {
    let state = app();
    let installing = RwSignal::new(false);
    let step = RwSignal::new(0usize);
    let version = RwSignal::new("1.21.1".to_string());
    let profile_type = RwSignal::new("pvp".to_string());
    let graphics = RwSignal::new("performance".to_string());
    let name = RwSignal::new("Mon profil".to_string());
    let import_settings = RwSignal::new(false);
    let keybind_source = RwSignal::new("auto".to_string());
    let detected = RwSignal::new(Vec::<Detected>::new());

    Effect::new(move |_| {
        let Some(c) = state.config.get() else { return };
        let saved = util::storage_get(VERSION_KEY).filter(|v| c.supported_minecraft_versions.contains(v));
        if let Some(v) = saved.or_else(|| c.supported_minecraft_versions.first().cloned()) {
            version.set(v);
        }
        if let Some(p) = c.profile_types.first() {
            profile_type.set(p.id.clone());
        }
        if let Some(g) = c.graphics_modes.first() {
            graphics.set(g.id.clone());
        }
    });
    Effect::new(move |_| {
        if !import_settings.get() || !detected.with_untracked(Vec::is_empty) {
            return;
        }
        spawn_local(async move {
            match crate::tauri::invoke::<Vec<Detected>>("get_detected_profiles", &json!({})).await {
                Ok(list) => detected.set(list),
                Err(e) => web_sys::console::error_1(&format!("Erreur de detection des profils : {}", e.message).into()),
            }
        });
    });

    let selected_type = move || state.config.with(|c| c.as_ref().and_then(|c| c.profile_types.iter().find(|x| x.id == profile_type.get()).cloned()));
    let selected_graphics = move || state.config.with(|c| c.as_ref().and_then(|c| c.graphics_modes.iter().find(|x| x.id == graphics.get()).cloned()));
    let last = move || step.get() == STEPS.len() - 1;
    let can_next = move || step.get() != 0 || !name.get().trim().is_empty();
    let can_create = move || state.connected.get() && !name.get().trim().is_empty() && !installing.get();
    let no_client_mod = move || {
        state.config.with(|c| c.as_ref().is_some_and(|c| !c.client_mod_versions.is_empty() && !c.client_mod_versions.contains(&version.get())))
    };

    let install = move || {
        if installing.get_untracked() || name.get_untracked().trim().is_empty() {
            return;
        }
        state.error.set(None);
        installing.set(true);
        let (v, ty, gr, n) = (version.get_untracked(), profile_type.get_untracked(), graphics.get_untracked(), name.get_untracked().trim().to_string());
        let source = keybind_source.get_untracked();
        let own_source = import_settings.get_untracked().then(|| source.strip_prefix("p:").map(str::to_string)).flatten();
        let options_path = if !import_settings.get_untracked() || own_source.is_some() {
            None
        } else if source == "auto" {
            detected.with_untracked(|d| d.first().map(|p| p.options_path.clone()))
        } else {
            detected.with_untracked(|d| d.iter().find(|p| p.id == source).map(|p| p.options_path.clone()))
        };
        spawn_local(async move {
            let result = async {
                api::post::<serde_json::Value>("/v1/catalog/manifest", json!({ "minecraftVersion": v, "profileTypeId": ty, "graphicsModeId": gr, "locale": "fr-FR" })).await?;
                let mut body = json!({ "name": n, "minecraftVersion": v, "profileTypeId": ty, "graphicsModeId": gr, "ramMb": 4096 });
                if let Some(p) = options_path {
                    body["optionsTxtPath"] = json!(p);
                }
                api::create_profile(body).await
            }
            .await;
            match result {
                Ok(created) => {
                    let mut keybind_error = None;
                    if let Some(src) = own_source {
                        if let Err(e) = api::import_keybinds(&created.id, json!({ "sourceProfileId": src })).await {
                            keybind_error = Some(if e.message.is_empty() { "Import des touches impossible".into() } else { e.message });
                        }
                    }
                    if let Ok(list) = api::profiles().await {
                        state.profiles.set(list);
                    }
                    installing.set(false);
                    state.overlay.set(Overlay::None);
                    if let Some(e) = keybind_error {
                        state.set_error(format!("Instance créée, mais touches non importées : {e}"));
                    }
                }
                Err(e) => {
                    installing.set(false);
                    state.set_error(if e.message.is_empty() { t("wizard.install_fail") } else { e.message });
                }
            }
        });
    };

    let submit = move |e: leptos::ev::SubmitEvent| {
        e.prevent_default();
        if !last() {
            if can_next() {
                step.update(|s| *s += 1);
            }
        } else if can_create() {
            install();
        }
    };
    let select_class = format!("w-full appearance-none rounded-md border border-divider bg-ground px-3 py-2.5 font-bold text-ink {FOCUS}");

    view! {
        <form class="flex min-h-0 flex-col" on:submit=submit>
            <fieldset disabled=move || installing.get() class="flex min-h-[26rem] flex-1 flex-col gap-6 p-6">
                <p class="m-0 text-xs font-black uppercase text-neutral-400">{move || format!("{} / {} · {}", step.get() + 1, STEPS.len(), STEPS[step.get()])}</p>
                {move || {
                    let select_class = select_class.clone();
                    let body = match step.get() {
                        0 => view! {
                            <div>
                                <label for="profile-name" class="sr-only">{t("wizard.name_label")}</label>
                                <input id="profile-name" type="text" bind:value=name maxlength="48" autofocus placeholder=t("wizard.name_placeholder")
                                    class=format!("w-full border-0 border-b-2 border-divider bg-transparent pb-2 text-3xl font-black text-ink placeholder:text-neutral-500 transition-colors duration-150 focus:border-accent {FOCUS}")/>
                            </div>
                        }.into_any(),
                        1 => view! {
                            <div>
                                <Label>{t("wizard.step3")}</Label>
                                <div role="radiogroup" class="divide-y divide-divider overflow-hidden rounded-md border border-divider">
                                    {move || state.config.get().map(|c| c.profile_types).unwrap_or_default().into_iter().map(|p| {
                                        let id = p.id.clone();
                                        let on = profile_type.get() == p.id;
                                        view! {
                                            <button type="button" role="radio" aria-checked=on.to_string() on:click=move |_| profile_type.set(id.clone())
                                                class=format!("flex w-full items-start gap-3 px-4 py-3 text-left transition-colors duration-150 {FOCUS} {}", if on { "bg-accent/15" } else { "bg-ground hover:bg-well" })>
                                                <span class=format!("mt-1 size-3.5 shrink-0 rounded-full border-2 transition-colors duration-150 {}", if on { "border-accent bg-accent" } else { "border-neutral-600" })></span>
                                                <span>
                                                    <span class="block font-black text-ink">{p.label}</span>
                                                    <span class="text-sm text-neutral-400">{p.description}</span>
                                                </span>
                                            </button>
                                        }
                                    }).collect_view()}
                                </div>
                            </div>
                            <div>
                                <Label>{t("wizard.step4")}</Label>
                                <div role="radiogroup" class="flex rounded-md border border-divider bg-ground p-1">
                                    {move || state.config.get().map(|c| c.graphics_modes).unwrap_or_default().into_iter().map(|g| {
                                        let id = g.id.clone();
                                        let on = graphics.get() == g.id;
                                        view! {
                                            <button type="button" role="radio" aria-checked=on.to_string() on:click=move |_| graphics.set(id.clone())
                                                class=format!("flex-1 rounded px-3 py-2 text-sm font-black transition-[background-color,color,transform] duration-150 {EASE} active:scale-[0.97] {FOCUS} {}",
                                                    if on { "bg-accent text-on-accent" } else { "text-neutral-400 hover:text-ink" })>
                                                {g.label}
                                            </button>
                                        }
                                    }).collect_view()}
                                </div>
                                {move || selected_graphics().map(|g| view! { <p class="mt-2 text-sm text-neutral-400">{g.description}</p> })}
                            </div>
                        }.into_any(),
                        2 => view! {
                            <div>
                                <Label>{t("wizard.version_label")}</Label>
                                <VersionPicker value=version/>
                                <Show when=no_client_mod>
                                    <p class="mt-2 text-xs text-warning/90">
                                        {move || format!("Pas de client Paranoia pour cette version : l'instance se lancera en Minecraft normal. Versions couvertes : {}.",
                                            state.config.with(|c| c.as_ref().map(|c| c.client_mod_versions.join(", ")).unwrap_or_default()))}
                                    </p>
                                </Show>
                                <Show when=move || state.config.with(|c| c.as_ref().and_then(|c| c.latest_snapshot.clone())) == Some(version.get())>
                                    <p class="mt-2 text-xs text-warning/90">
                                        "Version de test de Mojang. Fabric et les mods d'optimisation manquent parfois, et un monde ouvert dans une snapshot ne se rouvre pas toujours avant. À réserver à un profil dédié."
                                    </p>
                                </Show>
                            </div>
                        }.into_any(),
                        _ => view! {
                            <div>
                                <label class="flex cursor-pointer items-start gap-3">
                                    <input type="checkbox" class=format!("mt-1 size-4 accent-accent {FOCUS}") bind:checked=import_settings/>
                                    <span>
                                        <span class="block font-bold text-ink">{t("wizard.import_settings")}</span>
                                        <span class="text-xs text-neutral-400">{t("wizard.import_settings_desc")}</span>
                                    </span>
                                </label>
                                <Show when=move || import_settings.get()>
                                    <select on:change=move |e| keybind_source.set(event_target_value(&e)) prop:value=move || keybind_source.get()
                                        class=format!("{select_class} mt-3") aria-label=t("wizard.which_profile")>
                                        {move || {
                                            let own = state.profiles.get();
                                            (!own.is_empty()).then(|| view! {
                                                <optgroup label="Mes instances">
                                                    {own.into_iter().map(|p| view! { <option value=format!("p:{}", p.id)>{p.name}</option> }).collect_view()}
                                                </optgroup>
                                            })
                                        }}
                                        <option value="auto">{t("wizard.auto")}</option>
                                        <optgroup label=t("wizard.detected")>
                                            {move || {
                                                let list = detected.get();
                                                if list.is_empty() {
                                                    view! { <option disabled>{t("wizard.searching")}</option> }.into_any()
                                                } else {
                                                    list.into_iter().map(|p| view! { <option value=p.id>{p.label}</option> }).collect_view().into_any()
                                                }
                                            }}
                                        </optgroup>
                                    </select>
                                </Show>
                            </div>
                        }.into_any(),
                    };
                    view! { <div class="enter-rise min-h-0 flex-1 space-y-6 overflow-y-auto">{body}</div> }
                }}
            </fieldset>
            <div class="border-t border-divider bg-surface px-6 py-3">
                {move || state.error.get().map(|e| view! {
                    <p role="alert" class="mb-3 rounded-md border border-red-500 bg-danger/10 px-3 py-2 text-sm font-bold text-danger">{e}</p>
                })}
                <Show when=move || !state.connected.get()>
                    <p class="mb-3 text-sm font-bold text-warning">{t("wizard.step1_error")}</p>
                </Show>
                <div class="flex items-center justify-between gap-4">
                    <button type="button" on:click=move |_| step.update(|s| *s = s.saturating_sub(1)) disabled=move || step.get() == 0 || installing.get()
                        class=format!("rounded-md px-4 py-2.5 font-black text-neutral-400 transition-colors hover:text-ink disabled:invisible {FOCUS}")>
                        "Retour"
                    </button>
                    <p class="min-w-0 truncate text-sm text-neutral-400">
                        {move || format!("{} · ", version.get())}
                        <span class="font-bold text-ink">{move || selected_type().map(|t| t.label)}</span>
                        {move || format!(" · {}", selected_graphics().map(|g| g.label).unwrap_or_default())}
                    </p>
                    <button type="submit" disabled=move || if last() { !can_create() } else { !can_next() }
                        class=format!("inline-flex shrink-0 items-center gap-2 rounded-md bg-accent px-6 py-2.5 font-black text-ground transition-[opacity,transform] duration-150 {EASE} active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 {FOCUS}")>
                        <Show when=move || installing.get()><span aria-hidden="true"><Icon name="CircleNotch" class="size-4 animate-spin"/></span></Show>
                        {move || if last() { if installing.get() { t("wizard.preparing") } else { t("wizard.forge") } } else { "Suivant".into() }}
                    </button>
                </div>
            </div>
        </form>
    }
}

const MOJANG: &str = "https://launchercontent.mojang.com";
thread_local! {
    // Arc : un RwSignal appartiendrait à la première carte et mourrait avec elle.
    static IMAGES: ArcRwSignal<Option<HashMap<String, String>>> = ArcRwSignal::new(None);
    static REQUESTED: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// Illustrations des notes de version Mojang, chargées une seule fois.
fn mojang_images() -> ArcRwSignal<Option<HashMap<String, String>>> {
    let images = IMAGES.with(Clone::clone);
    if !REQUESTED.with(|r| r.replace(true)) {
        let target = images.clone();
        spawn_local(async move {
            let map = fetch_images().await.unwrap_or_default();
            target.set(Some(map));
        });
    }
    images
}

async fn fetch_images() -> Option<HashMap<String, String>> {
    use wasm_bindgen::JsCast;
    let resp = wasm_bindgen_futures::JsFuture::from(window().fetch_with_str(&format!("{MOJANG}/v2/javaPatchNotes.json"))).await.ok()?;
    let resp: web_sys::Response = resp.dyn_into().ok()?;
    let data = wasm_bindgen_futures::JsFuture::from(resp.json().ok()?).await.ok()?;
    let data: serde_json::Value = serde_wasm_bindgen::from_value(data).ok()?;
    Some(
        data["entries"]
            .as_array()?
            .iter()
            .filter_map(|e| Some((e["version"].as_str()?.to_string(), format!("{MOJANG}{}", e["image"]["url"].as_str()?))))
            .collect(),
    )
}

#[component]
fn Card(label: String, image_of: Vec<String>, tag: Option<String>, #[prop(into)] active: Signal<bool>, on_pick: Callback<()>) -> impl IntoView {
    let images = mojang_images();
    let src = move || images.with(|m| m.as_ref().and_then(|m| image_of.iter().find_map(|v| m.get(v).cloned())));
    view! {
        <button type="button" on:click=move |_| on_pick.run(()) aria-pressed=move || active.get().to_string()
            class=move || format!("relative aspect-[4/3] overflow-hidden rounded-xl bg-gradient-to-br from-[#7a2bd9] to-[#4a1a8c] text-left text-white transition {FOCUS} {}",
                if active.get() { "ring-4 ring-accent" } else { "opacity-80 hover:opacity-100" })>
            {move || src().map(|s| view! { <img src=s alt="" class="absolute inset-0 size-full object-cover"/> })}
            <span class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2 pt-6">
                <span class="block text-base font-black">{label}</span>
                {tag.map(|t| view! { <span class="block text-[10px] font-bold uppercase opacity-80">{t}</span> })}
            </span>
        </button>
    }
}

#[component]
pub fn VersionPicker(value: RwSignal<String>) -> impl IntoView {
    let state = app();
    let open = RwSignal::new(None::<String>);
    let groups = Memo::new(move |_| {
        let c = state.config.get().unwrap_or_default();
        let snapshot = c.latest_snapshot.clone();
        let mut all = c.supported_minecraft_versions.clone();
        all.extend(snapshot.clone());
        let mut groups: Vec<(String, Vec<String>)> = vec![];
        for v in all {
            let g = if Some(&v) == snapshot.as_ref() { "Snapshot".to_string() } else { v.split('.').take(2).collect::<Vec<_>>().join(".") };
            match groups.iter_mut().find(|(k, _)| *k == g) {
                Some((_, vs)) => vs.push(v),
                None => groups.push((g, vec![v])),
            }
        }
        groups
    });
    let tag_of = move |v: &str| {
        state.config.with_untracked(|c| {
            let c = c.as_ref()?;
            if c.latest_snapshot.as_deref() == Some(v) {
                Some("Snapshot".to_string())
            } else if c.client_mod_versions.iter().any(|x| x == v) {
                Some("Client Paranoia".to_string())
            } else {
                None
            }
        })
    };
    move || {
        let gs = groups.get();
        if let Some((g, vs)) = open.get().and_then(|o| gs.iter().find(|(k, _)| *k == o).cloned()) {
            return view! {
                <div class="flex flex-col gap-2">
                    <button type="button" on:click=move |_| open.set(None) class="self-start text-xs font-black uppercase opacity-80 hover:opacity-100">{format!("← {g}")}</button>
                    <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {vs.into_iter().map(|v| {
                            let (a, p) = (v.clone(), v.clone());
                            view! { <Card label=v.clone() image_of=vec![v.clone()] tag=tag_of(&v) active=Signal::derive(move || value.get() == a) on_pick=Callback::new(move |_| value.set(p.clone()))/> }
                        }).collect_view()}
                    </div>
                </div>
            }
            .into_any();
        }
        view! {
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {gs.into_iter().map(|(g, vs)| {
                    let mut image_of = vec![g.clone()];
                    image_of.extend(vs.iter().cloned());
                    let tag = if vs.len() > 1 { Some(format!("{} versions", vs.len())) } else { tag_of(&vs[0]) };
                    let all = vs.clone();
                    let (gk, first, many) = (g.clone(), vs[0].clone(), vs.len() > 1);
                    view! {
                        <Card label=g image_of=image_of tag=tag active=Signal::derive(move || all.contains(&value.get()))
                            on_pick=Callback::new(move |_| if many { open.set(Some(gk.clone())) } else { value.set(first.clone()) })/>
                    }
                }).collect_view()}
            </div>
        }
        .into_any()
    }
}
