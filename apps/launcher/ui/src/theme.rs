//! Thèmes (clair, nocturne, Halloween) et bandeau de saison, comme `theme/season.ts`.

fn today() -> (u32, u32, i32) {
    let d = js_sys::Date::new_0();
    (d.get_month(), d.get_date(), d.get_full_year() as i32)
}

/// Jours entiers jusqu'au 31 octobre de l'année en cours (négatif s'il est passé).
pub fn days_to_halloween() -> i64 {
    let (m, day, y) = today();
    let start = js_sys::Date::new_with_year_month_day(y as u32, m as i32, day as i32).get_time();
    let halloween = js_sys::Date::new_with_year_month_day(y as u32, 9, 31).get_time();
    ((halloween - start) / 86_400_000.0).round() as i64
}

pub fn seasonal() -> &'static str {
    let (m, day, _) = today();
    if m == 9 || (m == 10 && day <= 2) { "halloween" } else { "clair" }
}

pub fn resolve(pref: &str) -> &'static str {
    match pref {
        "nocturne" => "nocturne",
        "halloween" => "halloween",
        _ => seasonal(),
    }
}

/// (libellé, compte à rebours) du bandeau d'accueil, pour le thème Halloween.
pub fn banner(theme: &str) -> Option<(&'static str, Option<String>)> {
    if theme != "halloween" {
        return None;
    }
    if seasonal() != "halloween" {
        return Some(("Halloween", None));
    }
    let count = match days_to_halloween() {
        d if d > 1 => Some(format!("Dans {d} jours")),
        1 => Some("Demain".into()),
        0 => Some("Ce soir".into()),
        _ => None,
    };
    Some(("Halloween", count))
}
