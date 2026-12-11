//! Composants et formats partagés entre écrans (en-tête, fenêtre modale, libellés).

use crate::types::Profile;
use leptos::prelude::*;

#[component]
pub fn ScreenHeader(#[prop(into)] title: Signal<String>, #[prop(into)] subtitle: Signal<String>, #[prop(optional)] children: Option<Children>) -> impl IntoView {
    view! {
        <header class="flex flex-wrap items-end justify-between gap-4">
            <div class="flex flex-col gap-1.5">
                <h1 class="m-0 text-3xl font-black tracking-tight">{title}</h1>
                <p class="m-0 text-sm text-neutral-300">{subtitle}</p>
            </div>
            {children.map(|c| c())}
        </header>
    }
}

const CLOSE_SVG: &str = r#"<path d="M18 6 6 18"/><path d="m6 6 12 12"/>"#;

/// Fenêtre modale : fond flouté, Échap ou clic hors du cadre pour fermer.
#[component]
pub fn Modal(
    #[prop(into)] open: Signal<bool>,
    on_close: Callback<()>,
    #[prop(optional, into)] title: Option<String>,
    #[prop(default = "max-w-5xl")] max_width: &'static str,
    children: ChildrenFn,
) -> impl IntoView {
    let keys = window_event_listener(leptos::ev::keydown, move |e| {
        if open.get_untracked() && e.key() == "Escape" {
            on_close.run(());
        }
    });
    on_cleanup(move || keys.remove());
    Effect::new(move |_| {
        let body = document().body();
        if let Some(b) = body {
            let _ = b.style().set_property("overflow", if open.get() { "hidden" } else { "auto" });
        }
    });
    let title = StoredValue::new(title);
    let close_button = move |class: &'static str| view! {
        <button on:click=move |_| on_close.run(()) class=class aria-label="Fermer">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="2" stroke-linecap="round" stroke-linejoin="round" inner_html=CLOSE_SVG></svg>
        </button>
    };
    view! {
        <Show when=move || open.get()>
            <div class="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-8">
                <div class="modal-fade absolute inset-0 bg-black/60 backdrop-blur-sm" on:click=move |_| on_close.run(())></div>
                <div class=format!("modal-pop relative z-10 w-full {max_width} max-h-[90vh] overflow-hidden rounded-2xl border border-divider bg-ground shadow-2xl flex flex-col")>
                    {match title.get_value() {
                        Some(t) => view! {
                            <div class="flex items-center justify-between border-b border-well p-4 bg-surface">
                                <h2 class="text-xl font-medium text-ink">{t}</h2>
                                {close_button("rounded-md p-2 hover:bg-well transition-colors focus-visible:outline-2 focus-visible:outline-accent")}
                            </div>
                        }.into_any(),
                        None => close_button("absolute top-4 right-4 z-20 rounded-md p-2 bg-surface/80 hover:bg-well transition-colors focus-visible:outline-2 focus-visible:outline-accent").into_any(),
                    }}
                    <div class="flex-1 overflow-y-auto p-6 bg-ground">{children()}</div>
                </div>
            </div>
        </Show>
    }
}

pub fn loader_label(id: &str) -> String {
    match id {
        "fabric" => "Fabric".into(),
        "vanilla" => "Vanilla".into(),
        "forge" => "Forge".into(),
        "neoforge" => "NeoForge".into(),
        "quilt" => "Quilt".into(),
        _ => {
            let mut c = id.chars();
            c.next().map(|f| f.to_uppercase().chain(c).collect()).unwrap_or_default()
        }
    }
}

fn relative(value: f64, unit: &str) -> String {
    let opts = js_sys::Object::new();
    let _ = js_sys::Reflect::set(&opts, &"numeric".into(), &"auto".into());
    let fmt = js_sys::Intl::RelativeTimeFormat::new(&js_sys::Array::of1(&"fr".into()), &opts);
    fmt.format(value, unit).into()
}

pub fn last_played_label(profile: &Profile) -> String {
    let Some(at) = profile.last_played_at.as_deref() else { return "Jamais lancée".into() };
    let elapsed = js_sys::Date::parse(at) - js_sys::Date::now();
    if elapsed.is_nan() {
        return "Jamais lancée".into();
    }
    let minutes = (elapsed / 60_000.0).round();
    if minutes.abs() < 60.0 {
        return format!("Jouée {}", relative(minutes, "minute"));
    }
    let hours = (minutes / 60.0).round();
    if hours.abs() < 48.0 {
        return format!("Jouée {}", relative(hours, "hour"));
    }
    format!("Jouée {}", relative((hours / 24.0).round(), "day"))
}

pub fn format_count(n: u64) -> String {
    match n {
        n if n >= 1_000_000 => format!("{:.1} M", n as f64 / 1_000_000.0),
        n if n >= 1_000 => format!("{:.1} k", n as f64 / 1_000.0),
        n => n.to_string(),
    }
}

pub fn format_bytes(b: u64) -> String {
    match b {
        b if b >= 1024 * 1024 => format!("{:.1} Mo", b as f64 / (1024.0 * 1024.0)),
        b if b >= 1024 => format!("{} Ko", (b as f64 / 1024.0).round()),
        b => format!("{b} o"),
    }
}

/// Lien externe ouvert dans le navigateur du système.
pub fn open_url(url: String) {
    leptos::task::spawn_local(async move {
        let _ = crate::api::open_external(&url).await;
    });
}
