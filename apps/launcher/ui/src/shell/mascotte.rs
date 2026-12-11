//! Mascotte de l'écran d'ouverture : flottement, clignement et regard qui suit le pointeur (CSS + Rust).

use leptos::html::Span;
use leptos::prelude::*;

#[component]
pub fn Mascotte(#[prop(into)] class: String) -> impl IntoView {
    let root = NodeRef::<Span>::new();
    let eyes = RwSignal::new((0.0f64, 0.0f64));
    let follow = window_event_listener(leptos::ev::pointermove, move |e| {
        let Some(el) = root.get_untracked() else { return };
        let r = el.get_bounding_client_rect();
        let clamp = |v: f64| v.clamp(-3.0, 3.0);
        eyes.set((
            clamp((e.client_x() as f64 - r.left() - r.width() / 2.0) / 80.0),
            clamp((e.client_y() as f64 - r.top() - r.height() / 2.0) / 80.0),
        ));
    });
    on_cleanup(move || follow.remove());
    view! {
        <span node_ref=root aria-hidden="true" class=format!("mascotte pointer-events-none absolute {class}")>
            <svg viewBox="0 0 100 100" class="size-full overflow-visible">
                <g class="corps">
                    <path d="M10 68Q22 50 28 30Q48 0 72 26L94 70Q98 82 80 80Q72 100 58 86Q48 77 38 87Q22 99 20 80Q0 80 10 68Z" fill="#ffffff"/>
                    <g class="yeux" fill="#111111" style=move || { let (x, y) = eyes.get(); format!("transform: translate({x}px, {y}px)") }>
                        <g class="oeil"><ellipse cx="49" cy="43" rx="6" ry="12" transform="rotate(-15 49 43)"/></g>
                        <g class="oeil"><ellipse cx="67" cy="40" rx="6" ry="12" transform="rotate(-15 67 40)"/></g>
                    </g>
                </g>
            </svg>
        </span>
    }
}
