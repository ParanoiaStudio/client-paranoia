//! Cosmétiques : catalogue, casier avec aperçu 3D, achat et équipement, changement de skin.

use crate::api;
use crate::icons::Icon;
use crate::skin_viewer::SkinViewer3D;
use crate::widgets::ScreenHeader;
use leptos::html::Input;
use leptos::prelude::*;
use leptos::task::spawn_local;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use wasm_bindgen::JsCast;

#[derive(Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CosmeticItem {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    name: String,
    preview_url: String,
    texture_url: Option<String>,
    rarity: String,
    price: i64,
}

impl CosmeticItem {
    fn texture(&self) -> String {
        self.texture_url.clone().unwrap_or_else(|| self.preview_url.clone())
    }
}

#[derive(Clone, PartialEq, Deserialize, Default)]
#[serde(default)]
struct CosmeticsProfile {
    username: String,
    balance: Option<i64>,
    admin: bool,
    owned: Vec<String>,
    equipped: Vec<String>,
}

fn rarity(r: &str) -> (&'static str, &'static str, &'static str) {
    match r {
        "rare" => ("Rare", "#4a9eff", "rgba(74,158,255,.35)"),
        "epic" => ("Epique", "#8b5cf6", "rgba(147,9,239,.45)"),
        "legendary" => ("Legendaire", "#ffb020", "rgba(255,176,32,.45)"),
        _ => ("Commun", "#8d84a8", "rgba(139,139,150,.35)"),
    }
}

const CATEGORIES: [(&str, &str); 7] = [("tout", "Tout"), ("cape", "Capes"), ("wings", "Ailes"), ("halo", "Aureoles"), ("hat", "Chapeaux"), ("particle", "Particules"), ("emote", "Emotes")];
const SLOTS: [(&str, &str); 4] = [("cape", "Cape"), ("wings", "Ailes"), ("halo", "Aureole"), ("hat", "Chapeau")];

fn grouped(n: i64) -> String {
    js_sys::Number::from(n as f64).to_locale_string("fr-FR").as_string().unwrap_or_else(|| n.to_string())
}

thread_local! {
    static CATALOG_CACHE: std::cell::RefCell<Option<Vec<CosmeticItem>>> = const { std::cell::RefCell::new(None) };
}

#[derive(Clone, Copy)]
struct Cosmetics {
    catalog: RwSignal<Vec<CosmeticItem>>,
    profile: RwSignal<Option<CosmeticsProfile>>,
    busy: RwSignal<Option<String>>,
    error: RwSignal<Option<String>>,
    loading: RwSignal<bool>,
    skin_url: RwSignal<Option<String>>,
}

impl Cosmetics {
    fn new() -> Self {
        let cached = CATALOG_CACHE.with(|c| c.borrow().clone());
        let c = Cosmetics {
            loading: RwSignal::new(cached.is_none()),
            catalog: RwSignal::new(cached.unwrap_or_default()),
            profile: RwSignal::new(None),
            busy: RwSignal::new(None),
            error: RwSignal::new(None),
            skin_url: RwSignal::new(None),
        };
        spawn_local(c.refresh());
        c
    }

    async fn refresh(self) {
        self.error.set(None);
        let (items, me) = futures::join!(api::get::<Vec<CosmeticItem>>("/v1/cosmetics/catalog"), api::get::<CosmeticsProfile>("/v1/cosmetics/me"));
        match (items, me) {
            (Ok(items), Ok(me)) => {
                CATALOG_CACHE.with(|c| *c.borrow_mut() = Some(items.clone()));
                self.catalog.set(items);
                self.profile.set(Some(me));
                let skin = api::accounts().await.ok().and_then(|a| a.into_iter().next()).map(|a| a.skin_url).filter(|u| !u.is_empty());
                self.skin_url.set(skin);
            }
            (Err(e), _) | (_, Err(e)) => self.error.set(Some(e.message)),
        }
        self.loading.set(false);
    }

    fn owned(self) -> HashSet<String> {
        self.profile.with(|p| p.as_ref().map(|p| p.owned.iter().cloned().collect()).unwrap_or_default())
    }
    fn equipped(self) -> HashSet<String> {
        self.profile.with(|p| p.as_ref().map(|p| p.equipped.iter().cloned().collect()).unwrap_or_default())
    }
    fn type_of(self, id: &str) -> Option<String> {
        self.catalog.with_untracked(|c| c.iter().find(|i| i.id == id).map(|i| i.kind.clone()))
    }
    fn equipped_of(self, kind: &str) -> Option<CosmeticItem> {
        let eq = self.equipped();
        self.catalog.with(|c| c.iter().filter(|i| i.kind == kind && eq.contains(&i.id)).last().cloned())
    }

    fn act(self, item: CosmeticItem) {
        self.busy.set(Some(item.id.clone()));
        self.error.set(None);
        spawn_local(async move {
            let (owned, equipped) = (self.owned(), self.equipped());
            let result = async {
                if !owned.contains(&item.id) {
                    api::post::<Value>("/v1/cosmetics/purchase", json!({ "id": item.id })).await?;
                }
                let next: Vec<String> = if owned.contains(&item.id) && equipped.contains(&item.id) {
                    equipped.into_iter().filter(|id| *id != item.id).collect()
                } else {
                    let mut v: Vec<String> = equipped.into_iter().filter(|id| self.type_of(id).as_deref() != Some(&item.kind)).collect();
                    v.push(item.id.clone());
                    v
                };
                api::call::<Value>("PUT", "/v1/cosmetics/equipped", Some(json!({ "ids": next }))).await
            }
            .await;
            match result {
                Ok(_) => self.refresh().await,
                Err(e) => self.error.set(Some(e.message)),
            }
            self.busy.set(None);
        });
    }

    fn clear_slot(self, kind: &'static str) {
        self.busy.set(Some(format!("slot-{kind}")));
        spawn_local(async move {
            let next: Vec<String> = self.equipped().into_iter().filter(|id| self.type_of(id).as_deref() != Some(kind)).collect();
            match api::call::<Value>("PUT", "/v1/cosmetics/equipped", Some(json!({ "ids": next }))).await {
                Ok(_) => self.refresh().await,
                Err(e) => self.error.set(Some(e.message)),
            }
            self.busy.set(None);
        });
    }
}

#[component]
fn CapePreview(url: String, size: u32) -> impl IntoView {
    let style = format!(
        "width: {}px; height: {}px; background-image: url(\"{}\"); background-size: {}px {}px; background-position: -{size}px -{size}px; background-repeat: no-repeat; image-rendering: pixelated",
        10 * size,
        16 * size,
        url.replace('"', "%22"),
        64 * size,
        32 * size
    );
    view! { <div class="rounded-[6px] ring-1 ring-ink/10" style=style></div> }
}

#[component]
fn Price(value: i64, owned: bool) -> impl IntoView {
    if owned {
        view! { <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-success"><Icon name="Check" class="h-3 w-3"/>" Possede"</span> }.into_any()
    } else if value == 0 {
        view! { <span class="text-[11px] font-semibold text-neutral-300">"Offert"</span> }.into_any()
    } else {
        view! {
            <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-ink">
                <span class="grid h-3 w-3 place-items-center rounded-full bg-accent text-[8px] font-black">"P"</span>
                {grouped(value)}
            </span>
        }
        .into_any()
    }
}

#[component]
pub fn CosmeticsScreen() -> impl IntoView {
    let c = Cosmetics::new();
    let category = RwSignal::new("tout");
    let selected = RwSignal::new(None::<String>);
    let preview_skin = RwSignal::new(None::<String>);

    let unlimited = Memo::new(move |_| c.profile.with(|p| p.as_ref().is_some_and(|p| p.balance.is_none())));
    let balance = Memo::new(move |_| c.profile.with(|p| p.as_ref().and_then(|p| p.balance).unwrap_or(0)));
    let visible = move || {
        let cat = category.get();
        c.catalog.with(|items| items.iter().filter(|i| cat == "tout" || i.kind == cat).cloned().collect::<Vec<_>>())
    };
    let detail = Memo::new(move |_| selected.get().and_then(|id| c.catalog.with(|items| items.iter().find(|i| i.id == id).cloned())));
    let previewing = Memo::new(move |_| detail.get().filter(|d| d.kind == "cape" && !c.equipped().contains(&d.id)));
    let shown_cape = Signal::derive(move || previewing.get().or_else(|| c.equipped_of("cape")).map(|i| i.texture()));

    view! {
        <div class="flex min-h-0 flex-1 flex-col gap-4 p-6">
            <ScreenHeader title="Cosmétiques" subtitle="Capes, ailes et effets visibles par les autres joueurs Paranoia.">
                <div class="flex items-center gap-2 rounded-md border border-divider bg-surface px-3 py-2">
                    <span class="grid size-5 place-items-center rounded-full bg-gradient-to-br from-accent-600 to-accent-500 text-[10px] font-black text-accent-100">"P"</span>
                    {move || if unlimited.get() {
                        view! { <span class="flex items-center gap-1 text-sm font-bold text-warning" title="Compte administrateur : paracoins illimites"><Icon name="Infinity" class="h-4 w-4"/></span> }.into_any()
                    } else {
                        view! { <span class="text-sm font-bold tabular-nums">{grouped(balance.get())}</span> }.into_any()
                    }}
                </div>
            </ScreenHeader>
            {move || c.error.get().map(|e| view! { <div class="shrink-0 rounded-md border border-danger/40 bg-danger/10 px-4 py-2.5 text-sm text-danger">{e}</div> })}
            <div class="flex min-h-0 flex-1 gap-4">
                <nav class="flex w-[190px] shrink-0 flex-col gap-1.5 rounded-[18px] border border-well bg-surface p-3">
                    {CATEGORIES.iter().map(|&(id, label)| view! {
                        <button type="button" on:click=move |_| category.set(id)
                            class=move || format!("flex items-center justify-between rounded-[12px] px-3.5 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent {}",
                                if category.get() == id { "bg-gradient-to-r from-accent/25 to-transparent text-ink" } else { "text-neutral-300 hover:bg-well hover:text-ink" })>
                            <span>{label}</span>
                            <span class="text-xs tabular-nums text-neutral-500">{move || c.catalog.with(|items| items.iter().filter(|i| id == "tout" || i.kind == id).count())}</span>
                        </button>
                    }).collect_view()}
                </nav>
                <section class="min-w-0 flex-1 overflow-y-auto rounded-[18px] border border-well bg-surface p-5">
                    {move || if c.loading.get() {
                        view! { <div class="grid h-full place-items-center text-neutral-500"><Icon name="CircleNotch" class="h-6 w-6 animate-spin"/></div> }.into_any()
                    } else if visible().is_empty() {
                        view! {
                            <div class="grid h-full place-items-center px-8 text-center">
                                <div class="flex flex-col items-center gap-2">
                                    <p class="text-sm font-semibold text-ink">"Rien dans cette categorie"</p>
                                    <p class="max-w-[42ch] text-xs text-neutral-500">"Les cosmetiques apparaissent ici des qu'ils sont ajoutes au catalogue."</p>
                                </div>
                            </div>
                        }.into_any()
                    } else {
                        let (owned, equipped) = (c.owned(), c.equipped());
                        view! {
                            <div class="grid grid-cols-[repeat(auto-fill,minmax(158px,1fr))] gap-4">
                                {visible().into_iter().map(|item| {
                                    let is_owned = owned.contains(&item.id);
                                    let worn = equipped.contains(&item.id);
                                    let affordable = is_owned || unlimited.get() || balance.get() >= item.price;
                                    let id = item.id.clone();
                                    let (id1, id2) = (id.clone(), id.clone());
                                    view! {
                                        <CosmeticCard item=item owned=is_owned worn=worn affordable=affordable
                                            selected=Signal::derive(move || selected.get().as_ref() == Some(&id1))
                                            working=Signal::derive(move || c.busy.get().as_ref() == Some(&id2))
                                            on_select=Callback::new(move |_| selected.update(|s| *s = if s.as_ref() == Some(&id) { None } else { Some(id.clone()) }))/>
                                    }
                                }).collect_view()}
                            </div>
                        }.into_any()
                    }}
                </section>
                <Locker c=c preview_skin=preview_skin shown_cape=shown_cape previewing_name=Signal::derive(move || previewing.get().map(|p| p.name))>
                    {move || detail.get().map(|d| {
                        let id = d.id.clone();
                        view! {
                            <DetailPanel owned=c.owned().contains(&d.id) worn=c.equipped().contains(&d.id) balance=balance.get() unlimited=unlimited.get() item=d
                                busy=Signal::derive(move || c.busy.get().as_ref() == Some(&id))
                                on_act=Callback::new(move |_| if let Some(d) = detail.get_untracked() { c.act(d) })
                                on_close=Callback::new(move |_| selected.set(None))/>
                        }
                    })}
                    {move || c.profile.with(|p| p.as_ref().is_some_and(|p| p.admin)).then(|| view! {
                        <p class="rounded-[12px] border border-[#ffb020]/25 bg-[#ffb020]/10 px-3 py-2 text-[11px] leading-relaxed text-warning">
                            "Compte administrateur : paracoins illimites, rien ne t'est facture."
                        </p>
                    })}
                </Locker>
            </div>
        </div>
    }
}

#[component]
fn CosmeticCard(item: CosmeticItem, owned: bool, worn: bool, affordable: bool, selected: Signal<bool>, working: Signal<bool>, on_select: Callback<()>) -> impl IntoView {
    let (label, color, glow) = rarity(&item.rarity);
    view! {
        <button type="button" on:click=move |_| on_select.run(()) aria-pressed=move || selected.get().to_string() disabled=move || working.get()
            class=move || format!("group relative flex flex-col overflow-hidden rounded-[18px] border-2 bg-surface p-3 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent {} {}",
                if worn { "border-accent" } else if selected.get() { "border-accent-700" } else { "border-divider hover:border-neutral-700" },
                if !affordable && !selected.get() { "opacity-60" } else { "" })>
            <span class="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full blur-2xl transition-opacity"
                style=format!("background: {glow}; opacity: {}", if worn { 0.9 } else { 0.25 })></span>
            <div class="relative mb-3 grid h-[104px] place-items-center">
                {if item.kind == "cape" {
                    view! { <CapePreview url=item.texture() size=5/> }.into_any()
                } else {
                    view! { <img src=item.preview_url.clone() alt="" class="max-h-[96px] max-w-full object-contain" style="image-rendering: pixelated"/> }.into_any()
                }}
                {move || if working.get() {
                    Some(view! { <span class="absolute inset-0 grid place-items-center rounded-[12px] bg-black/50"><Icon name="CircleNotch" class="h-5 w-5 animate-spin text-ink"/></span> }.into_any())
                } else if !affordable {
                    Some(view! { <span class="absolute inset-0 grid place-items-center rounded-[12px] bg-black/45"><Icon name="Lock" class="h-5 w-5 text-neutral-300"/></span> }.into_any())
                } else {
                    None
                }}
            </div>
            <span class="relative truncate text-sm font-semibold text-ink">{item.name.clone()}</span>
            <span class="relative mt-0.5 flex items-center justify-between gap-2">
                <Price value=item.price owned=owned/>
                <span class="text-[10px] font-bold uppercase tracking-wider" style=format!("color: {color}")>{label}</span>
            </span>
            {worn.then(|| view! { <span class="relative mt-2 rounded-[8px] bg-accent py-1 text-center text-[11px] font-bold text-on-accent">"EQUIPE"</span> })}
        </button>
    }
}

#[component]
fn DetailPanel(item: CosmeticItem, owned: bool, worn: bool, balance: i64, unlimited: bool, busy: Signal<bool>, on_act: Callback<()>, on_close: Callback<()>) -> impl IntoView {
    let (rlabel, color, _) = rarity(&item.rarity);
    let missing = !owned && !unlimited && balance < item.price;
    let label = match (owned, worn) {
        (true, true) => "Retirer".to_string(),
        (true, false) => "Équiper".to_string(),
        _ if missing => format!("Il manque {} paracoins", grouped(item.price - balance)),
        _ if item.price == 0 => "Obtenir et équiper".to_string(),
        _ => format!("Acheter pour {} paracoins", grouped(item.price)),
    };
    let text = match (item.kind.as_str(), worn) {
        ("cape", true) => "Tu portes cette cape.",
        ("cape", false) => "Aperçu sur ton personnage. Rien n'est acheté ni équipé tant que tu ne confirmes pas.",
        _ => "Pas d'aperçu 3D pour ce type d'objet : voici son image.",
    };
    view! {
        <div class="sticky bottom-0 mt-auto flex flex-col gap-3 rounded-[14px] border border-divider bg-ground p-3.5">
            <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                    <p class="m-0 truncate text-sm font-semibold text-ink">{item.name.clone()}</p>
                    <p class="m-0 mt-0.5 text-xs" style=format!("color: {color}")>{rlabel}</p>
                </div>
                <button type="button" on:click=move |_| on_close.run(()) aria-label="Fermer l'aperçu"
                    class="grid size-6 shrink-0 place-items-center rounded-sm text-neutral-400 hover:bg-well hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    <Icon name="X" class="size-3.5"/>
                </button>
            </div>
            {(item.kind != "cape").then(|| view! {
                <img src=item.preview_url.clone() alt=format!("Aperçu de {}", item.name) class="mx-auto max-h-[72px] object-contain" style="image-rendering: pixelated"/>
            })}
            <p class="m-0 text-xs leading-relaxed text-neutral-400">{text}</p>
            <button type="button" on:click=move |_| on_act.run(()) disabled=move || busy.get() || missing
                class=format!("flex items-center justify-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium transition-[background-color,transform] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent {}",
                    if owned && worn { "border border-divider hover:bg-well" } else { "bg-accent-700 text-white hover:bg-accent-600" })>
                <Show when=move || busy.get()><Icon name="CircleNotch" class="size-4 animate-spin"/></Show>
                {label}
            </button>
        </div>
    }
}

#[component]
fn Locker(c: Cosmetics, preview_skin: RwSignal<Option<String>>, shown_cape: Signal<Option<String>>, previewing_name: Signal<Option<String>>, children: Children) -> impl IntoView {
    let skin = Signal::derive(move || preview_skin.get().or_else(|| c.skin_url.get()));
    view! {
        <aside class="flex w-[264px] shrink-0 flex-col gap-4 overflow-y-auto rounded-[18px] border border-well bg-surface p-5">
            <div class="flex items-baseline justify-between">
                <h3 class="text-sm font-bold tracking-tight text-ink">"Casier"</h3>
                {move || c.profile.get().map(|p| p.username).filter(|u| !u.is_empty()).map(|u| view! { <span class="truncate text-xs text-neutral-500">{u}</span> })}
            </div>
            <div class="relative h-[210px] shrink-0 overflow-hidden rounded-[14px] border border-divider bg-surface">
                <SkinViewer3D skin_url=skin cape_url=shown_cape turntable=Signal::derive(move || shown_cape.with(Option::is_some))/>
                {move || previewing_name.get().map(|n| view! {
                    <span class="pointer-events-none absolute bottom-2 left-2 rounded-sm bg-ground/80 px-2 py-1 text-[11px] font-medium text-ink">{format!("Aperçu : {n}")}</span>
                })}
            </div>
            <SkinChanger on_preview=Callback::new(move |u| preview_skin.set(u)) on_applied=Callback::new(move |u| c.skin_url.set(u))/>
            <div class="grid grid-cols-2 gap-3">
                {SLOTS.iter().map(|&(kind, label)| {
                    let worn = Memo::new(move |_| c.equipped_of(kind));
                    let working = move || c.busy.get().as_deref() == Some(format!("slot-{kind}").as_str());
                    view! {
                        <div class=move || format!("relative flex h-[84px] flex-col items-center justify-center gap-1 rounded-[14px] border-2 p-2 transition-colors {}",
                            if worn.with(Option::is_some) { "border-accent bg-accent-900" } else { "border-dashed border-neutral-700 bg-ground" })>
                            {move || match worn.get() {
                                Some(w) => view! {
                                    {if kind == "cape" {
                                        view! { <CapePreview url=w.texture() size=3/> }.into_any()
                                    } else {
                                        view! { <img src=w.preview_url.clone() alt="" class="max-h-[48px] object-contain" style="image-rendering: pixelated"/> }.into_any()
                                    }}
                                    <span class="w-full truncate text-center text-[10px] font-medium text-ink">{w.name.clone()}</span>
                                    <button type="button" on:click=move |_| c.clear_slot(kind) disabled=working aria-label=format!("Retirer {}", w.name)
                                        class="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-neutral-300 transition-colors hover:bg-black/80 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent">
                                        {move || if working() { view! { <Icon name="CircleNotch" class="h-3 w-3 animate-spin"/> }.into_any() } else { view! { <Icon name="X" class="h-3 w-3"/> }.into_any() }}
                                    </button>
                                }.into_any(),
                                None => view! { <span class="text-[11px] font-medium text-neutral-700">{label}</span> }.into_any(),
                            }}
                        </div>
                    }
                }).collect_view()}
            </div>
            {children()}
        </aside>
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Pending {
    Png,
    Username,
}

fn valid_username(name: &str) -> bool {
    (1..=16).contains(&name.len()) && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

#[component]
fn SkinChanger(on_preview: Callback<Option<String>>, on_applied: Callback<Option<String>>) -> impl IntoView {
    let open = RwSignal::new(false);
    let variant = RwSignal::new("classic");
    let png = RwSignal::new(None::<String>);
    let username = RwSignal::new(String::new());
    let pending = RwSignal::new(None::<Pending>);
    let busy = RwSignal::new(false);
    let error = RwSignal::new(None::<String>);
    let object_url = StoredValue::new(None::<String>);
    let file_input = NodeRef::<Input>::new();

    let release = move || {
        if let Some(u) = object_url.try_update_value(Option::take).flatten() {
            let _ = web_sys::Url::revoke_object_url(&u);
        }
    };
    on_cleanup(release);
    let reset = move || {
        release();
        png.set(None);
        pending.set(None);
        error.set(None);
        on_preview.run(None);
        if let Some(i) = file_input.get_untracked() {
            i.set_value("");
        }
    };
    let on_file = move |e: leptos::ev::Event| {
        let Some(file) = e.target().and_then(|t| t.dyn_into::<web_sys::HtmlInputElement>().ok()).and_then(|i| i.files()).and_then(|f| f.get(0)) else { return };
        error.set(None);
        if file.type_() != "image/png" {
            return error.set(Some("Choisis un fichier PNG.".into()));
        }
        if file.size() > 24.0 * 1024.0 {
            return error.set(Some("Image trop lourde: un skin pese moins de 24 Ko.".into()));
        }
        spawn_local(async move {
            let Ok(buf) = wasm_bindgen_futures::JsFuture::from(file.array_buffer()).await else { return };
            let binary: String = js_sys::Uint8Array::new(&buf).to_vec().into_iter().map(char::from).collect();
            let Ok(b64) = window().btoa(&binary) else { return };
            release();
            let url = web_sys::Url::create_object_url_with_blob(&file).ok();
            object_url.set_value(url.clone());
            png.set(Some(b64));
            pending.set(Some(Pending::Png));
            on_preview.run(url);
        });
    };
    let preview_username = move || {
        let name = username.get_untracked().trim().to_string();
        if !valid_username(&name) {
            return error.set(Some("Pseudo invalide.".into()));
        }
        error.set(None);
        release();
        png.set(None);
        pending.set(Some(Pending::Username));
        on_preview.run(Some(format!("https://minotar.net/skin/{name}")));
    };
    let apply = move |_| {
        busy.set(true);
        error.set(None);
        let body = match pending.get_untracked() {
            Some(Pending::Png) => json!({ "variant": variant.get_untracked(), "png": png.get_untracked() }),
            _ => json!({ "variant": variant.get_untracked(), "username": username.get_untracked().trim() }),
        };
        spawn_local(async move {
            match api::post::<Value>("/v1/skins", body).await {
                Ok(r) => {
                    on_applied.run(r["skin"]["url"].as_str().map(str::to_string));
                    reset();
                    open.set(false);
                }
                Err(e) => error.set(Some(if e.message.is_empty() { "Changement impossible".into() } else { e.message })),
            }
            busy.set(false);
        });
    };
    let restore = move |_| {
        busy.set(true);
        error.set(None);
        spawn_local(async move {
            match api::call::<Value>("DELETE", "/v1/skins", None).await {
                Ok(_) => {
                    on_applied.run(None);
                    reset();
                    open.set(false);
                }
                Err(e) => error.set(Some(if e.message.is_empty() { "Réinitialisation impossible".into() } else { e.message })),
            }
            busy.set(false);
        });
    };

    move || {
        if !open.get() {
            return view! {
                <button type="button" on:click=move |_| open.set(true)
                    class="flex items-center justify-center gap-2 rounded-lg border border-divider bg-ground px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-accent">
                    <Icon name="TShirt" class="h-3.5 w-3.5"/>
                    "Changer de skin"
                </button>
            }
            .into_any();
        }
        view! {
            <div class="space-y-2.5 rounded-[14px] border border-divider bg-ground p-3">
                <input node_ref=file_input type="file" accept="image/png" hidden on:change=on_file/>
                <button type="button" on:click=move |_| if let Some(i) = file_input.get() { i.click() }
                    class="flex w-full items-center justify-center gap-2 rounded-lg border border-divider bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-accent">
                    <Icon name="UploadSimple" class="h-3.5 w-3.5"/>
                    "Choisir un PNG"
                </button>
                <div class="flex gap-1.5">
                    <input bind:value=username on:keydown=move |e| if e.key() == "Enter" { preview_username() } placeholder="ou le pseudo d'un joueur" maxlength="16"
                        class="min-w-0 flex-1 rounded-lg border border-divider bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent"/>
                    <button type="button" on:click=move |_| preview_username() class="rounded-lg border border-divider bg-surface px-2.5 text-xs font-semibold text-ink hover:border-accent">"Voir"</button>
                </div>
                <div role="radiogroup" aria-label="Modèle de bras" class="grid grid-cols-2 gap-1.5">
                    {[("classic", "Bras larges (Steve)"), ("slim", "Bras fins (Alex)")].into_iter().map(|(v, label)| view! {
                        <button type="button" role="radio" aria-checked=move || (variant.get() == v).to_string() on:click=move |_| variant.set(v)
                            class=move || format!("rounded-lg border px-2 py-1.5 text-[11px] font-semibold {}", if variant.get() == v { "border-accent text-ink" } else { "border-divider text-neutral-400" })>
                            {label}
                        </button>
                    }).collect_view()}
                </div>
                {move || error.get().map(|e| view! { <p class="text-[11px] text-danger">{e}</p> })}
                <div class="flex gap-1.5">
                    <button type="button" disabled=move || pending.get().is_none() || busy.get() on:click=apply
                        class="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-on-accent hover:bg-accent-600 disabled:opacity-50">
                        <Show when=move || busy.get()><Icon name="CircleNotch" class="h-3 w-3 animate-spin"/></Show>
                        "Appliquer"
                    </button>
                    <button type="button" disabled=move || busy.get() on:click=move |_| { reset(); open.set(false); }
                        class="rounded-lg border border-divider px-3 py-2 text-xs font-semibold text-neutral-400 hover:text-ink">"Annuler"</button>
                </div>
                <button type="button" disabled=move || busy.get() on:click=restore class="w-full text-center text-[11px] text-neutral-500 hover:text-danger disabled:opacity-50">
                    "Retirer mon skin personnalisé"
                </button>
            </div>
        }
        .into_any()
    }
}
