//! Versions et prédicats de version façon Fabric Loader (`>=1.2`, `~1.20`, `1.21.x`, `a || b`), pour l'analyse des conflits.

use serde_json::Value;
use std::cmp::Ordering;

#[derive(Debug, Clone)]
struct Parsed {
    nums: Vec<u64>,
    pre: Option<Vec<String>>,
}

fn is_num(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit())
}

fn num(s: &str) -> u64 {
    s.parse().unwrap_or(u64::MAX)
}

fn parse(raw: &str) -> Option<Parsed> {
    let no_build = raw.trim().split('+').next().unwrap_or("");
    let (core, pre) = match no_build.find('-') {
        Some(i) => (&no_build[..i], Some(no_build[i + 1..].split('.').map(String::from).collect())),
        None => (no_build, None),
    };
    let parts: Vec<&str> = core.split('.').collect();
    parts.iter().all(|p| is_num(p)).then(|| Parsed { nums: parts.iter().map(|p| num(p)).collect(), pre })
}

fn compare_pre(a: &Option<Vec<String>>, b: &Option<Vec<String>>) -> Ordering {
    let (a, b) = match (a, b) {
        (None, None) => return Ordering::Equal,
        (None, _) => return Ordering::Greater,
        (_, None) => return Ordering::Less,
        (Some(a), Some(b)) => (a, b),
    };
    for i in 0..a.len().max(b.len()) {
        let (x, y) = match (a.get(i), b.get(i)) {
            (None, _) => return Ordering::Less,
            (_, None) => return Ordering::Greater,
            (Some(x), Some(y)) => (x, y),
        };
        let o = match (is_num(x), is_num(y)) {
            (true, true) => num(x).cmp(&num(y)),
            (true, false) => Ordering::Less,
            (false, true) => Ordering::Greater,
            (false, false) => x.cmp(y),
        };
        if o.is_ne() {
            return o;
        }
    }
    Ordering::Equal
}

fn compare_parsed(a: &Parsed, b: &Parsed) -> Ordering {
    for i in 0..a.nums.len().max(b.nums.len()) {
        let o = a.nums.get(i).unwrap_or(&0).cmp(b.nums.get(i).unwrap_or(&0));
        if o.is_ne() {
            return o;
        }
    }
    compare_pre(&a.pre, &b.pre)
}

/// Les versions lisibles passent avant les autres ; deux illisibles se comparent comme du texte.
pub fn compare(a: &str, b: &str) -> Ordering {
    match (parse(a), parse(b)) {
        (Some(x), Some(y)) => compare_parsed(&x, &y),
        (Some(_), None) => Ordering::Greater,
        (None, Some(_)) => Ordering::Less,
        (None, None) => a.cmp(b),
    }
}

fn split_op(term: &str) -> (&str, &str) {
    let t = term.trim();
    for op in [">=", "<=", ">", "<", "=", "~", "^"] {
        if let Some(rest) = t.strip_prefix(op) {
            return (op, rest.trim_start());
        }
    }
    ("", t)
}

fn matches_term(version: &str, term: &str) -> bool {
    let (op, body) = split_op(term);
    if body.is_empty() || body == "*" {
        return true;
    }
    let base = body.split('+').next().unwrap_or("").split('-').next().unwrap_or("");
    let parts: Vec<&str> = base.split('.').collect();
    let v = parse(version);
    if let Some(wild) = parts.iter().position(|p| matches!(*p, "x" | "X" | "*")) {
        let Some(v) = v else { return false };
        let fixed: Option<Vec<u64>> = parts[..wild].iter().map(|p| if p.is_empty() { Some(0) } else if is_num(p) { Some(num(p)) } else { None }).collect();
        let Some(fixed) = fixed else { return false };
        if op.is_empty() || op == "=" {
            return fixed.iter().enumerate().all(|(i, n)| v.nums.get(i).unwrap_or(&0) == n);
        }
        let mut bound: Vec<String> = fixed.iter().map(u64::to_string).collect();
        bound.push("0".into());
        return matches_term(version, &format!("{op}{}", bound.join(".")));
    }
    let (Some(v), Some(target)) = (v, parse(body)) else {
        return (op.is_empty() || op == "=") && version.trim() == body.trim();
    };
    let c = compare_parsed(&v, &target);
    let below = |upper: Vec<u64>| compare_parsed(&v, &Parsed { nums: upper, pre: Some(vec![]) }).is_lt();
    match op {
        ">=" => c.is_ge(),
        "<=" => c.is_le(),
        ">" => c.is_gt(),
        "<" => c.is_lt(),
        "~" => {
            let n = &target.nums;
            let upper = if n.len() >= 2 { vec![n[0], n[1] + 1] } else { vec![n[0] + 1] };
            c.is_ge() && below(upper)
        }
        "^" => c.is_ge() && below(vec![target.nums[0] + 1]),
        _ => c.is_eq(),
    }
}

/// Prédicat de fabric.mod.json : chaîne (`a || b`) ou liste d'alternatives ; chaque alternative est une suite de termes.
pub fn satisfies(version: &str, predicate: &Value) -> bool {
    let alts: Vec<&str> = match predicate {
        Value::String(s) => s.split("||").collect(),
        Value::Array(a) => a.iter().filter_map(Value::as_str).collect(),
        _ => return true,
    };
    alts.is_empty() || alts.iter().any(|alt| alt.split_whitespace().all(|t| matches_term(version, t)))
}

pub fn describe(predicate: &Value) -> String {
    let alts: Vec<&str> = match predicate {
        Value::String(s) => vec![s.as_str()],
        Value::Array(a) => a.iter().filter_map(Value::as_str).collect(),
        _ => vec![],
    };
    alts.iter()
        .map(|alt| {
            alt.split_whitespace()
                .map(|term| {
                    let (op, v) = split_op(term);
                    let v = v.strip_suffix('-').unwrap_or(v);
                    if v.is_empty() || v == "*" {
                        return "n'importe quelle version".to_string();
                    }
                    match op {
                        ">=" => format!("{v} ou plus récent"),
                        ">" => format!("plus récent que {v}"),
                        "<=" => format!("{v} ou plus ancien"),
                        "<" => format!("avant {v}"),
                        "~" | "^" => format!("compatible avec {v}"),
                        _ => v.to_string(),
                    }
                })
                .collect::<Vec<_>>()
                .join(", ")
        })
        .collect::<Vec<_>>()
        .join(" ou ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn ordering_and_prereleases() {
        assert!(compare("1.21.1", "1.21").is_gt());
        assert!(compare("1.0.0-beta.2", "1.0.0-beta.10").is_lt());
        assert!(compare("1.0.0", "1.0.0-rc.1").is_gt());
        assert!(compare("1.0.0+build", "1.0.0").is_eq());
        assert!(compare("abc", "1.0").is_lt());
    }

    #[test]
    fn predicates() {
        assert!(satisfies("1.21.4", &json!(">=1.21")));
        assert!(!satisfies("1.20.6", &json!(">=1.21")));
        assert!(satisfies("1.21.4", &json!("1.21.x")));
        assert!(!satisfies("1.22", &json!("1.21.x")));
        assert!(satisfies("1.20.4", &json!("~1.20")));
        assert!(!satisfies("1.21", &json!("~1.20")));
        assert!(!satisfies("1.21-rc.1", &json!("~1.20")));
        assert!(satisfies("0.16.10", &json!(">=0.15 <0.17")));
        assert!(satisfies("1.19", &json!(["1.18", "1.19"])));
        assert!(satisfies("26.1", &json!("1.21.x || >=26")));
        assert!(satisfies("anything", &json!("*")));
        assert!(satisfies("1.21.11", &json!(">=1.21.x")));
        assert_eq!(describe(&json!(">=1.21 <1.22")), "1.21 ou plus récent, avant 1.22");
    }
}
