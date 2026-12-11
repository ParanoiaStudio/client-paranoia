//! Icônes Phosphor rendues en SVG en ligne.

use leptos::prelude::*;

#[component]
pub fn Icon(
    name: &'static str,
    #[prop(default = "regular")] weight: &'static str,
    #[prop(into, optional)] class: MaybeProp<String>,
) -> impl IntoView {
    view! {
        <svg class=move || class.get().unwrap_or_default() xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" fill="currentColor"
            viewBox="0 0 256 256" aria-hidden="true" inner_html=crate::icon_paths::svg(name, weight)></svg>
    }
}
