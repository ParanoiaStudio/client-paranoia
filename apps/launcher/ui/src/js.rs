//! Accès aux API JavaScript de Tauri exposées sur `window.__TAURI__` (plugins, fenêtre, webview).

use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use wasm_bindgen_futures::JsFuture;

/// `window.__TAURI__.<a>.<b>...`
pub fn tauri(path: &[&str]) -> JsValue {
    let mut v: JsValue = js_sys::global().into();
    for key in std::iter::once("__TAURI__").chain(path.iter().copied()) {
        v = js_sys::Reflect::get(&v, &key.into()).unwrap_or(JsValue::UNDEFINED);
        if v.is_undefined() {
            break;
        }
    }
    v
}

pub fn get(obj: &JsValue, key: &str) -> JsValue {
    js_sys::Reflect::get(obj, &key.into()).unwrap_or(JsValue::UNDEFINED)
}

/// Appelle `obj.name(...args)` et attend la promesse éventuelle.
pub async fn call(obj: &JsValue, name: &str, args: &[JsValue]) -> Result<JsValue, String> {
    let f: js_sys::Function = get(obj, name).dyn_into().map_err(|_| format!("{name} indisponible"))?;
    let out = f.apply(obj, &args.iter().collect::<js_sys::Array>()).map_err(text)?;
    match out.dyn_into::<js_sys::Promise>() {
        Ok(p) => JsFuture::from(p).await.map_err(text),
        Err(v) => Ok(v),
    }
}

pub fn text(err: JsValue) -> String {
    err.as_string()
        .or_else(|| err.dyn_ref::<js_sys::Error>().map(|e| String::from(e.message())))
        .or_else(|| get(&err, "message").as_string())
        .unwrap_or_else(|| "erreur inconnue".into())
}

/// Fenêtre Tauri courante (`getCurrentWindow()`).
pub async fn current_window() -> Result<JsValue, String> {
    call(&tauri(&["window"]), "getCurrentWindow", &[]).await
}

pub async fn window_action(action: &str) -> Result<JsValue, String> {
    let w = current_window().await?;
    call(&w, action, &[]).await
}

pub async fn app_version() -> Option<String> {
    call(&tauri(&["app"]), "getVersion", &[]).await.ok()?.as_string()
}

pub async fn set_zoom(factor: f64) {
    if let Ok(wv) = call(&tauri(&["webview"]), "getCurrentWebview", &[]).await {
        let _ = call(&wv, "setZoom", &[factor.into()]).await;
    }
}

/// Boîte de dialogue d'ouverture : chemins choisis (vide si annulé).
pub async fn open_dialog(options: serde_json::Value) -> Vec<String> {
    let Ok(out) = call(&tauri(&["dialog"]), "open", &[crate::tauri::to_js(&options)]).await else { return vec![] };
    if let Some(s) = out.as_string() {
        return vec![s];
    }
    serde_wasm_bindgen::from_value::<Option<Vec<String>>>(out).ok().flatten().unwrap_or_default()
}

pub async fn save_dialog(options: serde_json::Value) -> Option<String> {
    call(&tauri(&["dialog"]), "save", &[crate::tauri::to_js(&options)]).await.ok()?.as_string()
}

pub async fn copy_text(text: &str) -> bool {
    let Some(w) = web_sys::window() else { return false };
    JsFuture::from(w.navigator().clipboard().write_text(text)).await.is_ok()
}
