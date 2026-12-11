//! Présence Discord : « au menu » ou « en jeu » avec la version et le pseudo. Silencieux si Discord n'est pas lancé.

use discord_rich_presence::{activity, DiscordIpc, DiscordIpcClient};
use std::sync::Mutex;

const CLIENT_ID: &str = "1535262183020175412";

static CLIENT: Mutex<Option<DiscordIpcClient>> = Mutex::new(None);

fn set(act: activity::Activity<'_>) {
    let mut guard = CLIENT.lock().unwrap();
    if guard.is_none() {
        let mut c = DiscordIpcClient::new(CLIENT_ID);
        if c.connect().is_err() {
            return;
        }
        *guard = Some(c);
    }
    if guard.as_mut().unwrap().set_activity(act).is_err() {
        // Discord fermé entre-temps : on se reconnectera au prochain changement d'état
        *guard = None;
    }
}

/// `Some((version, pseudo))` en jeu, `None` au menu. IPC bloquante : exécutée hors du runtime async.
pub fn update(playing: Option<(String, String)>) {
    tauri::async_runtime::spawn_blocking(move || match playing {
        None => set(
            activity::Activity::new()
                .details("Dans le launcher")
                .state("Prêt à jouer")
                .assets(activity::Assets::new().large_image("logo").large_text("Paranoia SMP")),
        ),
        Some((version, username)) => {
            let state = format!("Pseudo: {username}");
            let text = format!("Paranoia SMP — Minecraft {version}");
            set(
                activity::Activity::new()
                    .details("Joue sur Paranoia SMP")
                    .state(&state)
                    .assets(activity::Assets::new().large_image("logo").large_text(&text))
                    .timestamps(activity::Timestamps::new().start(chrono::Utc::now().timestamp())),
            )
        }
    });
}
