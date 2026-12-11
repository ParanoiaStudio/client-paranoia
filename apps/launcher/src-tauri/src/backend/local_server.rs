//! Écouteur HTTP sur 127.0.0.1:47820 pour l'ancien mod en jeu (`apps/client-mod`, `Comptes.java`) :
//! liste des comptes sans jeton et changement du compte actif. Rien d'autre n'est servi.

use super::auth;
use serde_json::Value;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::time::Duration;

const PORT: u16 = 47820;
const MAX_HEAD_BYTES: usize = 8 * 1024;

pub fn start() {
    let listener = match TcpListener::bind(("127.0.0.1", PORT)) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("[local] port {PORT} indisponible, le mod en jeu ne verra pas les comptes: {e}");
            return;
        }
    };
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            std::thread::spawn(move || {
                let _ = handle(stream);
            });
        }
    });
}

/// (méthode, chemin) d'une requête valide adressée à cette machine, sinon None.
fn read_head(stream: &TcpStream) -> Option<(String, String)> {
    let mut reader = BufReader::new(stream);
    let mut first = String::new();
    reader.read_line(&mut first).ok()?;
    let mut parts = first.split_whitespace();
    let (method, path) = (parts.next()?.to_string(), parts.next()?.to_string());
    let mut host_ok = false;
    let mut total = first.len();
    loop {
        let mut line = String::new();
        let n = reader.read_line(&mut line).ok()?;
        total += n;
        if n == 0 || total > MAX_HEAD_BYTES {
            return None;
        }
        let line = line.trim_end();
        if line.is_empty() {
            break;
        }
        if let Some((name, value)) = line.split_once(':') {
            if name.eq_ignore_ascii_case("host") {
                // une page web qui ferait pointer son domaine vers 127.0.0.1 enverrait son propre nom ici
                host_ok = matches!(value.trim(), "127.0.0.1:47820" | "localhost:47820");
            }
        }
    }
    host_ok.then_some((method, path))
}

fn route(method: &str, path: &str) -> (u16, Option<Value>) {
    let segs: Vec<&str> = path.split('?').next().unwrap_or("").split('/').filter(|s| !s.is_empty()).collect();
    match (method, segs.as_slice()) {
        ("GET", ["v1", "auth", "accounts", "summary"]) => (200, Some(auth::summary())),
        ("PUT", ["v1", "auth", "accounts", id, "active"]) => match auth::set_active(id) {
            Ok(_) => (204, None),
            Err(e) => (e.status, None),
        },
        _ => (404, None),
    }
}

fn handle(mut stream: TcpStream) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(2)))?;
    let (status, body) = match read_head(&stream) {
        Some((method, path)) => route(&method, &path),
        None => (400, None),
    };
    let body = body.map(|b| b.to_string()).unwrap_or_default();
    let reason = match status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        404 => "Not Found",
        _ => "Error",
    };
    let head = format!("HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
    stream.write_all(head.as_bytes())?;
    stream.write_all(body.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::route;

    #[test]
    fn only_the_two_routes_exist() {
        assert_eq!(route("GET", "/v1/auth/accounts").0, 404);
        assert_eq!(route("GET", "/v1/settings").0, 404);
        assert_eq!(route("DELETE", "/v1/auth/accounts/x").0, 404);
    }

    /// Vrai socket sur 47820 avec un dossier jetable : `APPDATA=<vide> cargo test -- --ignored real_socket --nocapture`
    #[test]
    #[ignore]
    fn real_socket_checks_host() {
        use std::io::{Read, Write};
        assert!(!crate::backend::paths::data_dir().to_string_lossy().contains("Roaming"));
        super::start();
        let ask = |host: &str| {
            let mut s = std::net::TcpStream::connect(("127.0.0.1", 47820)).unwrap();
            write!(s, "GET /v1/auth/accounts/summary HTTP/1.1\r\nHost: {host}\r\nConnection: Upgrade, HTTP2-Settings\r\n\r\n").unwrap();
            let mut out = String::new();
            s.read_to_string(&mut out).unwrap();
            out
        };
        let ok = ask("127.0.0.1:47820");
        println!("{ok}");
        assert!(ok.starts_with("HTTP/1.1 200") && ok.ends_with("[]"));
        assert!(ask("evil.example:47820").starts_with("HTTP/1.1 400"));
    }
}
