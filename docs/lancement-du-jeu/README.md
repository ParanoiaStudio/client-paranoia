# Lancement du jeu

Le lancement est fait en **Rust** (`apps/launcher/src-tauri/src/launch/`), pas par le backend Node. Le front appelle les commandes Tauri `launch_game`, `launch_status`, `cancel_launch`, `stop_all_games`.

## Étapes (`launch/mod.rs`, fonction `run`)
1. Lecture de la version Minecraft (`version.rs`) et choix de la version de Java requise.
2. En parallèle : Java (`java.rs` : personnalisé ou JRE Temurin téléchargé) et mods (`mods.rs` : Fabric, Fabric API, mod client).
3. Si Fabric API manque, le mod client n'est pas chargé.
4. Résolution des bibliothèques, natives, assets (`version.rs`), téléchargements vérifiés par empreinte (`net.rs`).
5. Construction des arguments puis démarrage du processus.
6. Vérification de ban lancée en parallèle, attendue juste avant le démarrage (voir [bannissement](../bannissement/README.md)).

Une annulation est testée entre les étapes (`check_cancel`). Les chemins reçus du manifeste passent par `safe_join` (aucune sortie du dossier racine). Le côté Node prépare `options.txt` (préréglages graphique et Sodium, plein écran) via `backend/src/modules/launcher/`. Séquence détaillée : [game-launch](../architecture/game-launch.md).
