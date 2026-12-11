//! Aperçu 3D du personnage (skinview3d), animation de respiration.

use leptos::html::{Canvas, Div};
use leptos::prelude::*;
use wasm_bindgen::prelude::*;

#[wasm_bindgen(module = "/src/skin_viewer.js")]
extern "C" {
    fn create_viewer(canvas: &web_sys::HtmlCanvasElement, container: &web_sys::HtmlElement) -> JsValue;
    fn set_skin(viewer: &JsValue, url: &str);
    fn set_cape(viewer: &JsValue, url: Option<String>);
    fn set_turntable(viewer: &JsValue, on: bool);
    fn dispose_viewer(viewer: &JsValue);
}

const DEFAULT_SKIN: &str = "https://mineskin.eu/skin/Steve";

#[component]
pub fn SkinViewer3D(
    #[prop(into)] skin_url: Signal<Option<String>>,
    #[prop(into)] cape_url: Signal<Option<String>>,
    #[prop(into)] turntable: Signal<bool>,
    #[prop(default = "w-full h-full")] class: &'static str,
) -> impl IntoView {
    let container = NodeRef::<Div>::new();
    let canvas = NodeRef::<Canvas>::new();
    let viewer = StoredValue::new_local(None::<JsValue>);

    Effect::new(move |_| {
        let (Some(c), Some(d)) = (canvas.get(), container.get()) else { return };
        if viewer.with_value(Option::is_none) {
            viewer.set_value(Some(create_viewer(&c, &d)));
        }
    });
    Effect::new(move |_| {
        let url = skin_url.get().unwrap_or_else(|| DEFAULT_SKIN.into());
        canvas.track();
        viewer.with_value(|v| if let Some(v) = v { set_skin(v, &url) });
    });
    Effect::new(move |_| {
        let url = cape_url.get();
        canvas.track();
        viewer.with_value(|v| if let Some(v) = v { set_cape(v, url) });
    });
    Effect::new(move |_| {
        let on = turntable.get();
        canvas.track();
        viewer.with_value(|v| if let Some(v) = v { set_turntable(v, on) });
    });
    on_cleanup(move || {
        if let Some(v) = viewer.try_update_value(Option::take).flatten() {
            dispose_viewer(&v);
        }
    });

    view! {
        <div node_ref=container class=format!("group relative overflow-hidden rounded-2xl {class}")>
            <canvas node_ref=canvas class="h-full w-full cursor-grab"></canvas>
        </div>
    }
}
