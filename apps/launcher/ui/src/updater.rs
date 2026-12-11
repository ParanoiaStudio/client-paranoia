//! Mises à jour du launcher (plugin updater), comme `useUpdater` : vérification toutes les 5 minutes,
//! installation dès qu'une version est disponible, puis redémarrage.

use crate::js;
use crate::state::{App, UpdateState};
use leptos::prelude::*;
use leptos::task::spawn_local;
use std::cell::RefCell;
use std::rc::Rc;
use wasm_bindgen::prelude::*;

const CHECK_EVERY_SECS: u64 = 5 * 60;

thread_local! {
    static PENDING: RefCell<Option<JsValue>> = const { RefCell::new(None) };
}

pub fn start(app: App) {
    let look = move || spawn_local(look_for_update(app));
    look();
    let _ = set_interval_with_handle(look, std::time::Duration::from_secs(CHECK_EVERY_SECS));
}

async fn look_for_update(app: App) {
    let found = match js::call(&js::tauri(&["updater"]), "check", &[]).await {
        Ok(v) if !v.is_null() && !v.is_undefined() => v,
        Ok(_) => return,
        Err(e) => {
            web_sys::console::warn_1(&format!("Verification de mise a jour impossible: {e}").into());
            return;
        }
    };
    if PENDING.with(|p| p.borrow().is_some()) || app.update.get_untracked() != UpdateState::Idle {
        return;
    }
    let version = js::get(&found, "version").as_string().unwrap_or_default();
    let notes = js::get(&found, "body").as_string().unwrap_or_default();
    PENDING.with(|p| *p.borrow_mut() = Some(found));
    app.update.set(UpdateState::Available { version, notes });
    install(app).await;
}

async fn install(app: App) {
    let Some(update) = PENDING.with(|p| p.borrow().clone()) else { return };
    let _ = crate::api::stop_all_games().await;
    let progress = Rc::new(RefCell::new((0f64, 0f64)));
    let on_event = Closure::<dyn FnMut(JsValue)>::new(move |event: JsValue| {
        let kind = js::get(&event, "event").as_string().unwrap_or_default();
        let data = js::get(&event, "data");
        let mut p = progress.borrow_mut();
        match kind.as_str() {
            "Started" => {
                p.1 = js::get(&data, "contentLength").as_f64().unwrap_or(0.0);
                app.update.set(UpdateState::Downloading { percent: 0 });
            }
            "Progress" => {
                p.0 += js::get(&data, "chunkLength").as_f64().unwrap_or(0.0);
                let percent = if p.1 > 0.0 { (p.0 / p.1 * 100.0).round() as u32 } else { 0 };
                app.update.set(UpdateState::Downloading { percent });
            }
            "Finished" => app.update.set(UpdateState::Ready),
            _ => {}
        }
    });
    let result = js::call(&update, "downloadAndInstall", &[on_event.as_ref().clone()]).await;
    on_event.forget();
    let result = match result {
        Ok(_) => js::call(&js::tauri(&["process"]), "relaunch", &[]).await.map(|_| ()),
        Err(e) => Err(e),
    };
    if let Err(raw) = result {
        let format_error = raw.to_lowercase().contains("invalid updater binary format");
        app.update.set(UpdateState::Error {
            message: if format_error {
                "Ce launcher est installe via un paquet systeme (.deb). Les mises a jour automatiques directes necessitent la version AppImage. Telechargez le nouveau paquet .deb ou lancez la version AppImage.".into()
            } else {
                raw
            },
            download_url: format_error.then(|| "https://github.com/paranoiaSMP/client-paranoia/releases/latest".into()),
        });
    }
}

pub fn dismiss(app: App) {
    PENDING.with(|p| *p.borrow_mut() = None);
    app.update.update(|s| {
        if matches!(s, UpdateState::Error { .. }) {
            *s = UpdateState::Idle;
        }
    });
}
