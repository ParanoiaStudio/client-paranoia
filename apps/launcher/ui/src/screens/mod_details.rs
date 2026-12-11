//! Fiche Modrinth d'un projet : description, galerie, versions, liens.

use crate::api;
use crate::html;
use crate::i18n::t;
use crate::icons::Icon;
use crate::types::{ModProject, ModSearchHit, ModVersion};
use crate::widgets::{open_url, Modal};
use leptos::prelude::*;
use leptos::task::spawn_local;

pub const MARKDOWN_CLASS: &str = "text-neutral-200 text-sm leading-relaxed space-y-4 \
  [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-ink [&_h1]:mt-6 [&_h1]:mb-3 [&_h1]:pb-2 [&_h1]:border-b [&_h1]:border-divider \
  [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink [&_h2]:mt-5 [&_h2]:mb-2.5 \
  [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-ink [&_h3]:mt-4 [&_h3]:mb-2 \
  [&_p]:text-neutral-300 [&_p]:leading-relaxed [&_p]:mb-3 \
  [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-4 [&_ul]:text-neutral-300 [&_ul]:space-y-1 \
  [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-4 [&_ol]:text-neutral-300 [&_ol]:space-y-1 \
  [&_li]:text-neutral-300 \
  [&_code]:bg-well [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded-md [&_code]:text-accent-300 [&_code]:font-mono [&_code]:text-xs \
  [&_pre]:bg-ground [&_pre]:border [&_pre]:border-divider [&_pre]:rounded-xl [&_pre]:p-4 [&_pre]:overflow-x-auto [&_pre]:my-4 \
  [&_pre_code]:bg-transparent [&_pre_code]:p-0 \
  [&_a]:text-accent [&_a]:underline hover:[&_a]:text-accent-300 \
  [&_blockquote]:border-l-4 [&_blockquote]:border-accent/60 [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-neutral-400 [&_blockquote]:my-4 \
  [&_img]:rounded-xl [&_img]:max-w-full [&_img]:h-auto [&_img]:my-4 [&_img]:shadow-md [&_img]:border [&_img]:border-divider \
  [&_table]:w-full [&_table]:border-collapse [&_table]:my-4 [&_table]:text-xs \
  [&_th]:border [&_th]:border-divider [&_th]:bg-surface [&_th]:p-2.5 [&_th]:text-left [&_th]:font-semibold [&_th]:text-ink \
  [&_td]:border [&_td]:border-divider [&_td]:p-2.5 [&_td]:text-neutral-300";

#[derive(Clone, Copy, PartialEq)]
enum Tab {
    Description,
    Gallery,
    Versions,
    Info,
}

fn grouped(n: u64) -> String {
    js_sys::Number::from(n as f64).to_locale_string("fr").as_string().unwrap_or_else(|| n.to_string())
}

#[component]
pub fn ModDetailsModal(
    hit: ModSearchHit,
    on_close: Callback<()>,
    on_install: Callback<ModSearchHit>,
    installing: Signal<bool>,
    installed: Signal<bool>,
    game_version: Option<String>,
    loader: Option<String>,
) -> impl IntoView {
    let project = RwSignal::new(None::<ModProject>);
    let versions = RwSignal::new(Vec::<ModVersion>::new());
    let loading = RwSignal::new(false);
    let error = RwSignal::new(None::<String>);
    let tab = RwSignal::new(Tab::Description);
    let zoomed = RwSignal::new(None::<(String, Option<String>)>);

    let (pid, gv, ld) = (hit.project_id.clone(), game_version.clone(), loader);
    let game_version = StoredValue::new(game_version);
    let load = move || {
        let (pid, gv, ld) = (pid.clone(), gv.clone(), ld.clone());
        loading.set(true);
        error.set(None);
        spawn_local(async move {
            let (p, v) = futures::join!(api::project(&pid), api::project_versions(&pid, gv, ld));
            match p {
                Ok(p) => {
                    project.set(Some(p));
                    versions.set(v.unwrap_or_default());
                }
                Err(e) => {
                    web_sys::console::error_1(&format!("Failed to load mod details: {}", e.message).into());
                    error.set(Some("Impossible de charger les informations complètes du mod.".into()));
                }
            }
            loading.set(false);
        });
    };
    load();
    let load = StoredValue::new(load);

    let fallback = hit.description.clone();
    let rendered = Memo::new(move |_| {
        let raw = project.with(|p| {
            p.as_ref()
                .and_then(|p| p.body.clone().filter(|b| !b.trim().is_empty()).or_else(|| Some(p.description.clone()).filter(|d| !d.trim().is_empty())))
                .unwrap_or_else(|| fallback.clone())
        });
        if raw.trim().is_empty() { String::new() } else { html::markdown(raw.trim()) }
    });
    let hit = StoredValue::new(hit);

    view! {
        <Modal open=Signal::derive(|| true) on_close=on_close title=hit.get_value().title max_width="max-w-5xl">
            <div class="flex h-full max-h-[80vh] flex-col overflow-hidden">
                <ModHeader hit=hit.get_value() project=project versions=versions tab=tab on_install=Callback::new(move |_| on_install.run(hit.get_value())) installing=installing installed=installed/>
                <div class="flex-1 overflow-y-auto p-6">
                    {move || {
                        if loading.get() {
                            return view! {
                                <div class="flex flex-col items-center justify-center gap-3 py-20 text-neutral-400">
                                    <Icon name="CircleNotch" class="h-8 w-8 animate-spin text-accent"/>
                                    <p class="text-sm font-medium">"Chargement des détails depuis Modrinth..."</p>
                                </div>
                            }.into_any();
                        }
                        if let Some(e) = error.get() {
                            return view! {
                                <div class="flex flex-col items-center justify-center gap-4 py-16 text-center">
                                    <p class="text-sm font-medium text-danger">{e}</p>
                                    <button type="button" on:click=move |_| load.with_value(|l| l())
                                        class="flex items-center gap-2 rounded-lg border border-divider bg-well px-4 py-2 text-xs font-semibold text-neutral-200 transition-colors hover:bg-neutral-800">
                                        <Icon name="ArrowsClockwise" class="h-3.5 w-3.5"/>
                                        <span>"Réessayer"</span>
                                    </button>
                                </div>
                            }.into_any();
                        }
                        match tab.get() {
                            Tab::Description => view! {
                                <div class="mx-auto max-w-4xl">
                                    {move || { let r = rendered.get(); if r.is_empty() {
                                        view! { <p class="py-10 text-center text-neutral-400">"Aucune description disponible pour ce mod."</p> }.into_any()
                                    } else {
                                        view! { <div class=MARKDOWN_CLASS inner_html=r on:click=html::intercept_links></div> }.into_any()
                                    }}}
                                </div>
                            }.into_any(),
                            Tab::Gallery => view! {
                                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    {project.get().map(|p| p.gallery).unwrap_or_default().into_iter().enumerate().map(|(i, img)| {
                                        let (url, title) = (img.url.clone(), img.title.clone());
                                        view! {
                                            <button type="button" on:click=move |_| zoomed.set(Some((url.clone(), title.clone())))
                                                class="group relative cursor-pointer overflow-hidden rounded-xl border border-divider bg-surface text-left transition-all hover:border-accent hover:shadow-lg">
                                                <img src=img.url.clone() alt=img.title.clone().unwrap_or_else(|| "Capture d'écran du mod".into()) loading="lazy"
                                                    class="h-52 w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"/>
                                                <div class="border-t border-divider bg-ground/90 p-3">
                                                    <h4 class="truncate text-xs font-semibold text-ink">{img.title.clone().unwrap_or_else(|| format!("Capture #{}", i + 1))}</h4>
                                                    {img.description.clone().filter(|d| !d.is_empty()).map(|d| view! { <p class="mt-0.5 truncate text-[11px] text-neutral-400">{d}</p> })}
                                                </div>
                                            </button>
                                        }
                                    }).collect_view()}
                                </div>
                            }.into_any(),
                            Tab::Versions => view! { <VersionsTab versions=versions.get() game_version=game_version.get_value()/> }.into_any(),
                            Tab::Info => view! { <InfoTab hit=hit.get_value() project=project.get()/> }.into_any(),
                        }
                    }}
                </div>
            </div>
        </Modal>
        {move || zoomed.get().map(|(url, title)| view! {
            <div class="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md" on:click=move |_| zoomed.set(None)>
                <div class="relative flex max-h-[90vh] max-w-5xl flex-col items-center">
                    <button type="button" on:click=move |_| zoomed.set(None) aria-label="Fermer la vue agrandie" class="absolute -top-12 right-0 p-2 text-white/80 transition-colors hover:text-white">
                        <Icon name="X" class="h-6 w-6"/>
                    </button>
                    <img src=url alt=title.clone().unwrap_or_else(|| "Image agrandie".into()) on:click=|e| e.stop_propagation()
                        class="max-h-[80vh] max-w-full rounded-xl border border-white/10 object-contain shadow-2xl"/>
                    {title.filter(|t| !t.is_empty()).map(|t| view! { <p class="mt-3 text-center text-sm font-medium text-neutral-200">{t}</p> })}
                </div>
            </div>
        })}
    }
}

#[component]
fn ModHeader(hit: ModSearchHit, project: RwSignal<Option<ModProject>>, versions: RwSignal<Vec<ModVersion>>, tab: RwSignal<Tab>, on_install: Callback<()>, installing: Signal<bool>, installed: Signal<bool>) -> impl IntoView {
    let hit_categories = hit.categories.clone();
    let categories = move || project.with(|p| p.as_ref().map(|p| p.categories.clone()).filter(|c| !c.is_empty())).unwrap_or_else(|| hit_categories.clone());
    let hit_description = hit.description.clone();
    let gallery_count = move || project.with(|p| p.as_ref().map_or(0, |p| p.gallery.len()));
    let tabs = move || {
        let vc = versions.with(Vec::len);
        vec![
            (Tab::Description, "FileText", "Description".to_string(), false),
            (Tab::Gallery, "Images", format!("Galerie ({})", gallery_count()), gallery_count() == 0),
            (Tab::Versions, "ClockCounterClockwise", format!("Versions {}", if vc > 0 { format!("({vc})") } else { String::new() }), false),
            (Tab::Info, "Info", "Liens & Détails".to_string(), false),
        ]
    };
    view! {
        <div class="shrink-0 border-b border-divider bg-surface/50 p-6">
            <div class="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
                {match hit.icon_url.clone() {
                    Some(url) => view! { <img src=url alt="" class="h-16 w-16 shrink-0 rounded-xl border border-divider bg-ground object-cover shadow-md sm:h-20 sm:w-20"/> }.into_any(),
                    None => view! { <div class="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-divider bg-well sm:h-20 sm:w-20"><span class="text-3xl font-bold text-neutral-500">"?"</span></div> }.into_any(),
                }}
                <div class="min-w-0 flex-1">
                    <div class="mb-1 flex flex-wrap items-center gap-2">
                        <h2 class="truncate text-xl font-bold text-ink sm:text-2xl">{hit.title.clone()}</h2>
                        {move || categories().into_iter().take(3).map(|c| view! {
                            <span class="rounded-md border border-accent-700/50 bg-accent-900/60 px-2 py-0.5 text-[11px] font-semibold capitalize text-accent-300">{c}</span>
                        }).collect_view()}
                    </div>
                    <div class="mb-3 flex flex-wrap items-center gap-3 text-xs text-neutral-400 sm:text-sm">
                        <span>{t("mods.by")} " " <strong class="text-neutral-200">{hit.author.clone()}</strong></span>
                        <span>"•"</span>
                        <span class="flex items-center gap-1">
                            <Icon name="DownloadSimple" class="h-3.5 w-3.5 text-accent"/>
                            {format!("{} téléchargements", grouped(hit.downloads))}
                        </span>
                        {move || project.with(|p| p.as_ref().and_then(|p| p.license.as_ref()).and_then(|l| l.name.clone())).filter(|n| !n.is_empty()).map(|name| view! {
                            <span>"•"</span>
                            <span class="flex items-center gap-1"><Icon name="Shield" class="h-3.5 w-3.5 text-neutral-400"/>{name}</span>
                        })}
                    </div>
                    <p class="line-clamp-2 text-xs text-neutral-300 sm:text-sm">
                        {move || project.with(|p| p.as_ref().map(|p| p.description.clone()).filter(|d| !d.is_empty())).unwrap_or_else(|| hit_description.clone())}
                    </p>
                </div>
                <div class="mt-2 flex w-full shrink-0 gap-2 sm:mt-0 sm:w-auto sm:flex-col">
                    <button type="button" on:click=move |_| on_install.run(()) disabled=move || installing.get() || installed.get()
                        class="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent shadow-sm transition-all hover:brightness-110 disabled:bg-well disabled:text-neutral-500 disabled:opacity-50 sm:w-auto">
                        {move || if installing.get() {
                            view! { <Icon name="CircleNotch" class="h-4 w-4 animate-spin"/> }.into_any()
                        } else if installed.get() {
                            view! { <Icon name="Check" class="h-4 w-4"/> }.into_any()
                        } else {
                            view! { <Icon name="Plus" class="h-4 w-4"/> }.into_any()
                        }}
                        <span>{move || if installed.get() { "Déjà installé" } else { "Installer dans le profil" }}</span>
                    </button>
                    {move || project.with(|p| p.as_ref().and_then(|p| p.source_url.clone())).filter(|u| !u.is_empty()).map(|url| view! {
                        <button type="button" on:click=move |_| open_url(url.clone())
                            class="hidden items-center justify-center gap-1.5 rounded-lg border border-divider px-3 py-1.5 text-xs text-neutral-300 transition-colors hover:border-neutral-600 hover:text-ink sm:flex">
                            <Icon name="Code" class="h-3.5 w-3.5"/>
                            <span>"Code source"</span>
                        </button>
                    })}
                </div>
            </div>
            <div class="mt-5 flex items-center gap-2 border-t border-divider pt-3">
                {move || tabs().into_iter().filter(|(.., hidden)| !hidden).map(|(id, icon, label, _)| view! {
                    <button type="button" on:click=move |_| tab.set(id)
                        class=move || format!("flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm {}",
                            if tab.get() == id { "border border-accent bg-accent/20 text-ink" } else { "border border-transparent text-neutral-400 hover:bg-well hover:text-ink" })>
                        <Icon name=icon class="h-4 w-4"/>
                        <span>{label}</span>
                    </button>
                }).collect_view()}
            </div>
        </div>
    }
}

#[component]
fn VersionsTab(versions: Vec<ModVersion>, game_version: Option<String>) -> impl IntoView {
    let count = versions.len();
    view! {
        <div class="space-y-3">
            <div class="flex items-center justify-between border-b border-divider pb-2 text-xs text-neutral-400">
                <span>{format!("Fichiers récents compatibles avec Minecraft {}", game_version.unwrap_or_else(|| "actuel".into()))}</span>
                <span>{format!("{count} versions disponibles")}</span>
            </div>
            {if versions.is_empty() {
                view! { <p class="py-12 text-center text-sm text-neutral-400">"Aucune version répertoriée pour cette configuration de jeu."</p> }.into_any()
            } else {
                view! {
                    <div class="divide-y divide-divider/50 overflow-hidden rounded-xl border border-divider bg-surface/30">
                        {versions.into_iter().map(|v| {
                            let url = v.download_url.clone();
                            view! {
                                <div class="flex flex-col items-start justify-between gap-3 p-3.5 transition-colors hover:bg-well/50 sm:flex-row sm:items-center">
                                    <div class="min-w-0">
                                        <div class="flex items-center gap-2">
                                            <span class="truncate text-sm font-semibold text-ink">{v.name.clone()}</span>
                                            <span class="rounded border border-accent/40 bg-accent-900/50 px-1.5 py-0.5 font-mono text-[10px] text-accent-300">{v.version_number.clone()}</span>
                                        </div>
                                        <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-400">
                                            <span>{v.game_versions.join(", ")}</span>
                                            <span>"•"</span>
                                            <span class="capitalize">{v.loaders.join(", ")}</span>
                                            <span>"•"</span>
                                            <span>{format!("{:.2} Mo", v.size as f64 / 1024.0 / 1024.0)}</span>
                                        </div>
                                    </div>
                                    <div class="flex shrink-0 items-center gap-2 self-end sm:self-center">
                                        <button type="button" on:click=move |_| open_url(url.clone()) title="Télécharger le fichier .jar" aria-label="Télécharger le fichier .jar"
                                            class="rounded-lg border border-divider p-2 text-neutral-300 transition-colors hover:border-accent hover:text-ink">
                                            <Icon name="DownloadSimple" class="h-4 w-4"/>
                                        </button>
                                    </div>
                                </div>
                            }
                        }).collect_view()}
                    </div>
                }.into_any()
            }}
        </div>
    }
}

#[component]
fn Row(label: &'static str, #[prop(optional)] last: bool, children: Children) -> impl IntoView {
    view! {
        <div class=format!("flex justify-between py-1 {}", if last { "" } else { "border-b border-divider/40" })>
            <span class="text-neutral-400">{label}</span>
            {children()}
        </div>
    }
}

#[component]
fn LinkButton(icon: &'static str, icon_class: &'static str, label: &'static str, url: String) -> impl IntoView {
    view! {
        <button type="button" on:click=move |_| open_url(url.clone())
            class="flex w-full items-center justify-between rounded-lg border border-divider p-3 text-xs font-medium text-neutral-200 transition-colors hover:border-accent hover:bg-well/50 sm:text-sm">
            <span class="flex items-center gap-2.5"><Icon name=icon class=format!("h-4 w-4 {icon_class}")/>{label}</span>
            <Icon name="ArrowSquareOut" class="h-3.5 w-3.5 text-neutral-400"/>
        </button>
    }
}

#[component]
fn InfoTab(hit: ModSearchHit, project: Option<ModProject>) -> impl IntoView {
    let p = project.unwrap_or_default();
    let slug = if p.slug.is_empty() { hit.slug.clone() } else { p.slug.clone() };
    let modrinth = format!("https://modrinth.com/mod/{slug}");
    let some = |v: &Option<String>| v.clone().filter(|s| !s.is_empty());
    view! {
        <div class="mx-auto grid max-w-4xl grid-cols-1 gap-6 md:grid-cols-2">
            <div class="space-y-4 rounded-xl border border-divider bg-surface p-5">
                <h3 class="flex items-center gap-2 border-b border-divider pb-3 text-base font-bold text-ink"><Icon name="Info" class="h-4 w-4 text-accent"/>"Informations générales"</h3>
                <div class="space-y-3 text-xs sm:text-sm">
                    <Row label="Auteur"><span class="font-semibold text-ink">{hit.author.clone()}</span></Row>
                    <Row label="Identifiant Modrinth"><span class="font-mono text-neutral-300">{slug.clone()}</span></Row>
                    <Row label="Téléchargements"><span class="font-semibold text-ink">{grouped(hit.downloads)}</span></Row>
                    <Row label="Côté client"><span class="capitalize text-neutral-200">{some(&p.client_side).unwrap_or_else(|| "Supporté".into())}</span></Row>
                    <Row label="Côté serveur"><span class="capitalize text-neutral-200">{some(&p.server_side).unwrap_or_else(|| "Supporté".into())}</span></Row>
                    <Row label="Licence" last=true><span class="font-semibold text-accent-300">{p.license.as_ref().and_then(|l| some(&l.name)).unwrap_or_else(|| "Non spécifiée".into())}</span></Row>
                </div>
            </div>
            <div class="space-y-4 rounded-xl border border-divider bg-surface p-5">
                <h3 class="flex items-center gap-2 border-b border-divider pb-3 text-base font-bold text-ink"><Icon name="ArrowSquareOut" class="h-4 w-4 text-accent"/>"Liens externes"</h3>
                <div class="space-y-2">
                    <LinkButton icon="Globe" icon_class="text-accent" label="Page officielle sur Modrinth" url=modrinth/>
                    {some(&p.source_url).map(|u| view! { <LinkButton icon="Code" icon_class="text-neutral-300" label="Dépôt du code source" url=u/> })}
                    {some(&p.issues_url).map(|u| view! { <LinkButton icon="Info" icon_class="text-warning" label="Signaler un bug (Issue Tracker)" url=u/> })}
                    {some(&p.discord_url).map(|u| view! { <LinkButton icon="ChatCircle" icon_class="text-[#5865F2]" label="Serveur Discord communautaire" url=u/> })}
                    {some(&p.wiki_url).map(|u| view! { <LinkButton icon="Stack" icon_class="text-success" label="Documentation & Wiki" url=u/> })}
                </div>
            </div>
        </div>
    }
}
