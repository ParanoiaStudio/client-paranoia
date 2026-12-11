//! Traductions (mêmes fichiers que l'interface React : `src/locales/*.json`).

use leptos::prelude::*;
use serde_json::Value;
use std::sync::OnceLock;

static FR: OnceLock<Value> = OnceLock::new();
static EN: OnceLock<Value> = OnceLock::new();

fn table(lang: &str) -> &'static Value {
    let parse = |s: &str| serde_json::from_str::<Value>(s).map(|v| v["translation"].clone()).unwrap_or(Value::Null);
    match lang {
        "en" => EN.get_or_init(|| parse(include_str!("../../src/locales/en.json"))),
        _ => FR.get_or_init(|| parse(include_str!("../../src/locales/fr.json"))),
    }
}

#[derive(Clone, Copy)]
pub struct Lang(pub RwSignal<String>);

pub fn provide() {
    provide_context(Lang(RwSignal::new("fr".to_string())));
}

pub fn set_lang(lang: &str) {
    if let Some(Lang(l)) = use_context::<Lang>() {
        l.set(if lang == "en" { "en".into() } else { "fr".into() });
    }
}

fn lookup(lang: &str, key: &str) -> Option<String> {
    let mut v = table(lang);
    for part in key.split('.') {
        v = v.get(part)?;
    }
    v.as_str().map(str::to_string)
}

/// Texte traduit (réactif à la langue) ; le français sert de repli, puis la clé elle-même.
pub fn t(key: &str) -> String {
    let lang = use_context::<Lang>().map(|Lang(l)| l.get()).unwrap_or_else(|| "fr".into());
    lookup(&lang, key).or_else(|| lookup("fr", key)).unwrap_or_else(|| key.to_string())
}

/// `t` avec interpolation `{{nom}}`.
pub fn tf(key: &str, vars: &[(&str, String)]) -> String {
    let mut s = t(key);
    for (k, v) in vars {
        s = s.replace(&format!("{{{{{k}}}}}"), v);
    }
    s
}
