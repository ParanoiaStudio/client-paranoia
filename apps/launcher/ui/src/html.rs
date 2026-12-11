//! HTML venu de l'extérieur (Modrinth, actualités) : Markdown, nettoyage et liens ouverts dans le navigateur.

use wasm_bindgen::JsCast;
use web_sys::{DomParser, Element, SupportedType};

const ALLOWED: &[&str] = &[
    "a", "b", "blockquote", "br", "center", "code", "del", "details", "div", "em", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img", "kbd",
    "li", "ol", "p", "pre", "s", "small", "span", "strong", "sub", "summary", "sup", "table", "tbody", "td", "th", "thead", "tr", "u", "ul",
];
const DROPPED_WITH_CONTENT: &[&str] = &["script", "style", "iframe", "object", "embed", "form", "input", "button", "textarea", "select", "link", "meta", "base", "svg", "math", "template", "noscript", "frame", "frameset"];
const ATTRS: &[&str] = &["href", "src", "alt", "title", "width", "height", "align", "colspan", "rowspan", "open"];

pub fn markdown(raw: &str) -> String {
    use pulldown_cmark::{html, Event, Options, Parser};
    let parser = Parser::new_ext(raw, Options::ENABLE_TABLES | Options::ENABLE_STRIKETHROUGH | Options::ENABLE_TASKLISTS)
        .map(|e| if e == Event::SoftBreak { Event::HardBreak } else { e });
    let mut out = String::new();
    html::push_html(&mut out, parser);
    sanitize(&out)
}

fn safe_url(url: &str) -> bool {
    let u = url.trim().to_ascii_lowercase();
    u.starts_with("https://") || u.starts_with("http://")
}

/// Garde une liste blanche de balises et d'attributs ; le webview a accès à Tauri, aucun script ne doit passer.
pub fn sanitize(html: &str) -> String {
    let Ok(parser) = DomParser::new() else { return String::new() };
    let Ok(doc) = parser.parse_from_string(html, SupportedType::TextHtml) else { return String::new() };
    let Some(body) = doc.body() else { return String::new() };
    clean(&body);
    body.inner_html()
}

fn clean(parent: &Element) {
    let children = parent.children();
    let mut i = 0;
    while let Some(el) = children.item(i) {
        let tag = el.tag_name().to_ascii_lowercase();
        if DROPPED_WITH_CONTENT.contains(&tag.as_str()) {
            el.remove();
            continue;
        }
        clean(&el);
        if !ALLOWED.contains(&tag.as_str()) {
            while let Some(child) = el.first_child() {
                let _ = parent.insert_before(&child, Some(&el));
            }
            el.remove();
            continue;
        }
        let names: Vec<String> = el.get_attribute_names().iter().filter_map(|n| n.as_string()).collect();
        for name in names {
            let keep = ATTRS.contains(&name.to_ascii_lowercase().as_str())
                && match name.as_str() {
                    "href" | "src" => el.get_attribute(&name).is_some_and(|v| safe_url(&v)),
                    _ => true,
                };
            if !keep {
                let _ = el.remove_attribute(&name);
            }
        }
        i += 1;
    }
}

/// Un clic sur un lien du contenu ouvre le navigateur du système au lieu de naviguer dans le launcher.
pub fn intercept_links(e: web_sys::MouseEvent) {
    let Some(target) = e.target().and_then(|t| t.dyn_into::<Element>().ok()) else { return };
    let Ok(Some(anchor)) = target.closest("a") else { return };
    e.prevent_default();
    if let Some(href) = anchor.get_attribute("href").filter(|h| safe_url(h)) {
        crate::widgets::open_url(href);
    }
}
