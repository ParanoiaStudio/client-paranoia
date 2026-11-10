/**
 * Point de réexport des fonctions de journaux, gardé pour compatibilité des imports.
 */
// Le lancement du jeu est fait en Rust (apps/launcher/src-tauri/src/launch). Il ne reste ici que les logs.
export { clearGameLogs, getGameLogs, getLiteralLogFile } from "./launcher.logs.js";
