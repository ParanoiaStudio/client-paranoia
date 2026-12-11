//! Liaison avec Tauri via `window.__TAURI__` (`app.withGlobalTauri`).

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = ["__TAURI__", "core"], js_name = invoke, catch)]
    async fn invoke_raw(cmd: &str, args: JsValue) -> Result<JsValue, JsValue>;

    #[wasm_bindgen(js_namespace = ["__TAURI__", "event"], js_name = listen)]
    async fn listen_raw(event: &str, handler: &Closure<dyn FnMut(JsValue)>) -> JsValue;
}

/// Erreur renvoyée par une commande : `{status, message}` côté backend, sinon un simple texte.
#[derive(Debug, Clone, Deserialize)]
pub struct CommandError {
    #[serde(default)]
    pub status: u16,
    pub message: String,
}

impl std::fmt::Display for CommandError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

pub fn to_js<T: Serialize + ?Sized>(value: &T) -> JsValue {
    value
        .serialize(&serde_wasm_bindgen::Serializer::json_compatible())
        .unwrap_or(JsValue::NULL)
}

fn error_of(err: JsValue) -> CommandError {
    if let Some(text) = err.as_string() {
        return CommandError { status: 0, message: text };
    }
    serde_wasm_bindgen::from_value(err.clone()).unwrap_or_else(|_| CommandError {
        status: 0,
        message: js_sys::JSON::stringify(&err).map(String::from).unwrap_or_else(|_| "erreur inconnue".into()),
    })
}

pub async fn invoke<T: DeserializeOwned>(cmd: &str, args: &impl Serialize) -> Result<T, CommandError> {
    let out = invoke_raw(cmd, to_js(args)).await.map_err(error_of)?;
    serde_wasm_bindgen::from_value(out).map_err(|e| CommandError { status: 0, message: e.to_string() })
}

/// Écoute un événement Tauri pendant toute la vie de l'application.
pub fn listen<T: DeserializeOwned + 'static>(event: &'static str, mut handler: impl FnMut(T) + 'static) {
    let closure = Closure::<dyn FnMut(JsValue)>::new(move |e: JsValue| {
        if let Ok(payload) = js_sys::Reflect::get(&e, &"payload".into()) {
            if let Ok(value) = serde_wasm_bindgen::from_value(payload) {
                handler(value);
            }
        }
    });
    wasm_bindgen_futures::spawn_local(async move {
        listen_raw(event, &closure).await;
        closure.forget();
    });
}

/// Commande d'un plugin Tauri (`plugin:dialog|open`, ...).
pub async fn plugin<T: DeserializeOwned>(cmd: &str, args: &impl Serialize) -> Result<T, CommandError> {
    invoke(cmd, args).await
}
