//! Interface du launcher Paranoia en Rust (Leptos, WebAssembly), servie par Tauri.

mod api;
mod app;
mod i18n;
mod icon_paths;
mod html;
mod icons;
mod js;
mod overlays;
mod screens;
mod shell;
mod skin_viewer;
mod state;
mod tauri;
mod theme;
mod types;
mod updater;
mod util;
mod widgets;

fn main() {
    console_error_panic_hook::set_once();
    // shortcut: échelle fixe ; en faire un réglage si un petit écran la trouve trop grosse.
    wasm_bindgen_futures::spawn_local(js::set_zoom(1.25));
    leptos::mount::mount_to_body(app::App);
}
