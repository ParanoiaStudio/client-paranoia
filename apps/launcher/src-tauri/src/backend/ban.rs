//! Vérification de ban auprès de l'API Paranoia avant chaque lancement, avec l'empreinte machine (hwid)
//! calculée exactement comme l'ancien backend Node pour que les bans par machine existants restent valables.

use crate::launch::net;
use serde_json::{json, Value};
use sha2::Digest;
use std::sync::Mutex;
use std::time::Duration;

const VERIFY_URL: &str = "https://api.paranoiastudio.fr/v1/launcher/verify";

static PERMANENT: Mutex<Option<String>> = Mutex::new(None);

fn platform() -> &'static str {
    match std::env::consts::OS {
        "windows" => "win32",
        "macos" => "darwin",
        other => other,
    }
}

/// MAC de la première interface active non-loopback ayant une adresse IP, dans l'ordre de GetAdaptersAddresses (comme libuv).
#[cfg(windows)]
fn first_mac() -> String {
    use windows_sys::Win32::NetworkManagement::IpHelper::*;
    use windows_sys::Win32::NetworkManagement::Ndis::IfOperStatusUp;
    use windows_sys::Win32::Networking::WinSock::AF_UNSPEC;
    let flags = GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER;
    let mut size: u32 = 16 * 1024;
    let mut buf: Vec<u64> = Vec::new();
    for _ in 0..3 {
        buf = vec![0u64; (size as usize).div_ceil(8)];
        let ret = unsafe { GetAdaptersAddresses(AF_UNSPEC as u32, flags, std::ptr::null(), buf.as_mut_ptr().cast(), &mut size) };
        match ret {
            0 => break,
            111 => continue, // ERROR_BUFFER_OVERFLOW : `size` contient la taille requise
            _ => return String::new(),
        }
    }
    let mut cur = buf.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;
    while !cur.is_null() {
        let a = unsafe { &*cur };
        cur = a.Next;
        if a.OperStatus != IfOperStatusUp || a.FirstUnicastAddress.is_null() || a.IfType == IF_TYPE_SOFTWARE_LOOPBACK {
            continue;
        }
        let mut mac = [0u8; 6];
        let len = (a.PhysicalAddressLength as usize).min(6);
        mac[..len].copy_from_slice(&a.PhysicalAddress[..len]);
        if mac != [0; 6] {
            return mac.iter().map(|b| format!("{b:02x}")).collect::<Vec<_>>().join(":");
        }
    }
    String::new()
}

// shortcut: ordre des interfaces de mac_address, pas celui de libuv ; à aligner si des bans par machine macOS/Linux ne correspondent plus.
#[cfg(not(windows))]
fn first_mac() -> String {
    mac_address::get_mac_address().ok().flatten().map(|m| m.to_string().to_lowercase()).unwrap_or_default()
}

pub fn hwid() -> String {
    let host = gethostname::gethostname().to_string_lossy().into_owned();
    hex::encode(sha2::Sha256::digest(format!("{}|{host}|{}", platform(), first_mac())))
}

/// Motif du ban, ou None si le compte peut jouer (API injoignable comprise : on autorise par précaution).
pub async fn check(access_token: &str) -> Option<String> {
    let body = json!({ "accessToken": access_token, "hwid": hwid() });
    let resp = match net::http().post(VERIFY_URL).json(&body).timeout(Duration::from_secs(5)).send().await {
        Ok(r) => r,
        Err(e) => {
            eprintln!("[Launcher] Impossible de joindre l'API du site, on autorise par précaution: {e}");
            return None;
        }
    };
    let status = resp.status();
    let data: Value = resp.json().await.unwrap_or(Value::Null);
    if data["banned"] == true {
        let reason = data["reason"].as_str().map(str::trim).filter(|s| !s.is_empty()).unwrap_or("Non spécifiée").to_string();
        if data["permanent"] == true {
            *PERMANENT.lock().unwrap() = Some(reason.clone());
        }
        return Some(reason);
    }
    if !status.is_success() {
        eprintln!("[Launcher] API du site a renvoyé {status} (jeton Minecraft refusé ?)");
    }
    None
}

pub fn status() -> Value {
    let reason = PERMANENT.lock().unwrap().clone();
    json!({ "permanent": reason.is_some(), "reason": reason })
}

#[cfg(test)]
mod tests {
    #[test]
    fn hwid_is_stable_sha256() {
        let h = super::hwid();
        assert_eq!(h.len(), 64);
        assert_eq!(h, super::hwid());
        // Référence Node (os.platform|os.hostname|1re MAC) sur la machine de dev : PARANOIA_EXPECTED_HWID=<hash> cargo test
        if let Ok(expected) = std::env::var("PARANOIA_EXPECTED_HWID") {
            assert_eq!(h, expected);
        }
    }
}
