# Statut de la migration backend Node → Rust

Mis à jour le 2026-12-11. Contexte : [MIGRATION_PLAN.md](MIGRATION_PLAN.md).

Légende : Non commencée · En cours · Implémentée · Testée · Validée
- « Implémentée » : compile, sans test automatique.
- « Testée » : tests unitaires Rust.
- « Validée » : vérifiée dans le launcher réel. Aucune ligne ne l'est encore, faute d'avoir lancé l'application.

| Étape / module | Statut | Fichiers Rust | Remarques |
|---|---|---|---|
| Audit | Validée | — | |
| Fondations : commande `api`, routeur, repli sidecar | Testée | `backend/mod.rs`, `backend/paths.rs`, `backend/store.rs`, `src/shared/api/http.ts` | Une route absente répond 501 et `http.ts` l'envoie au sidecar |
| `settings` (GET/PUT) | Testée | `backend/settings.rs` | Mêmes bornes que zod, anciens arguments JVM par défaut effacés |
| `profiles` : liste, création, export, dossier, modification, suppression, duplication, favori | Testée | `backend/profiles.rs`, `backend/instance.rs` | Champs inconnus conservés ; `.` et `..` refusés comme identifiants |
| Installation Fabric API + mods perf à la création | Implémentée | `backend/instance.rs` | Même marqueur `.paranoia-performance-mods.json` |
| `mods` : recherche, projet, versions, installation + dépendances, liste, activer/désactiver, supprimer | Testée (parsing) | `backend/mods.rs` | Mêmes fichiers `*-metadata.json` ; un fichier déjà bon (SHA-512) n'est pas retéléchargé |
| `auth` : URL Microsoft, callback, comptes, résumé, compte actif, suppression, renouvellement | Testée (état, expiration, dédoublonnage) | `backend/auth/` | Les réponses ne contiennent plus aucun jeton (`Account::public`) |
| Plan de lancement (commande `launch_profile`) | Testée (options.txt, preset graphique) | `backend/launch_plan.rs`, `launch/mod.rs` | Construit en Rust depuis l'id du compte : le jeton Minecraft ne transite plus par l'interface. Microsoft injoignable : lancement avec le jeton enregistré, comme avant |
| Presets graphiques / Sodium, mode plein écran, flags JVM | Testée (graphique) | `backend/launch_plan.rs` | Mêmes marqueurs `.paranoia-graphics.json` / `.paranoia-sodium.json` |
| Ban (`/launcher/ban`, contrôle au lancement et à la connexion) | Testée | `backend/ban.rs` | hwid identique à Node vérifié sur ce PC (`PARANOIA_EXPECTED_HWID`). macOS/Linux : ordre des interfaces de `mac_address`, pas celui de libuv |
| Logs (`/launcher/logs`, `/logs/file`, `/logs/clear`) | Testée | `backend/logs.rs` | Le jeu écrit directement dans le tampon Rust (plus d'aller-retour HTTP) |
| Java : détection, sonde, installation | Testée (machine réelle) | `launch/java.rs` | 7 Java détectés sur ce PC. Temurin téléchargé avec le SHA-256 officiel d'Adoptium (avant : aucune vérification) |
| Présence Discord | Implémentée | `backend/presence.rs` | Se reconnecte si Discord est lancé après le launcher |
| `catalog` (remote-config, manifest) | Testée (manifeste) | `backend/catalog.rs` | Catalogue embarqué au build (`include_str!`) |
| `paranoiaMod` : versions, jar, modules d'instance, préréglages | Testée (tri des versions) | `backend/paranoia_mod.rs` | |
| Jetons dans le trousseau de l'OS | Testée (trousseau Windows réel, migration sur dossier jetable) | `backend/auth/accounts.rs` | Service `paranoia-client`, entrées `<id>:access` / `<id>:refresh`. Migration automatique : les jetons quittent `accounts.json` à la première lecture. Sans trousseau (Linux sans Secret Service) : restent dans le fichier. Jetons introuvables : compte supprimé, reconnexion demandée |
| `cosmetics` (catalogue, profil, achat, équipement) | Implémentée | `backend/cosmetics.rs` | Session Paranoia via le join Mojang, une authentification à la fois |
| `skins` (actuel, envoi PNG/pseudo, réinitialisation) | Testée (validation PNG) | `backend/skins.rs` | |
| `mods` : conflits (analyse + corrections) | Testée (instances réelles) | `backend/conflicts.rs`, `backend/fabric_version.rs` | Rapport identique à Node sur 4 instances réelles (62 problèmes, mêmes textes et corrections) |
| `mods` : modpacks Modrinth | Testée (réseau, dossier jetable) | `backend/imports.rs` | Fabulously Optimized 1.21.1 : 48 mods installés, tous vérifiés en SHA-512 |
| Imports de profils (.mrpack, CurseForge, Prism/MultiMC, Lunar, .paraconf, dossier, lien, migration, raccourcis) | Testée (parsing, chemins, touches) | `backend/imports.rs` | Corrigé au passage : fichiers `.mrpack` et Lunar maintenant vérifiés par empreinte ; l'import Lunar pouvait écrire hors de l'instance (`overrides/../`) ; `safe_join` refuse aussi `C:x` sous Windows |
| `news`, rapports de bug | Implémentée | `backend/site.rs` | Rapport de bug : si le site refuse, l'erreur est affichée (avant : « enregistré localement » alors que rien n'était enregistré) |
| `server-status`, `updates`, `telemetry` | Non portées (volontairement) | | Aucun écran ne les appelle ; `server-status` renvoyait des valeurs inventées. `fetchServerStatus` retiré du frontend |
| Toutes les routes appelées par l'interface | Portées | `backend/mod.rs` | Vérifié par script : chaque chemin `/v1/...` du frontend a son équivalent Rust |
| Écouteur local pour le mod client historique | Testée (routage) | `backend/local_server.rs` | 127.0.0.1:47820, deux routes seulement (`GET /v1/auth/accounts/summary`, `PUT /v1/auth/accounts/:id/active`), aucun jeton ; en-tête `Host` vérifié contre le DNS rebinding |
| Retrait du sidecar | Implémentée | `main.rs`, `tauri.conf.json`, `http.ts`, CI | Plus de `externalBin`, de démarrage ni de repli HTTP ; étapes CI du sidecar remplacées par `cargo test`. Commandes inutilisées et dangereuses retirées : `launch_game` (plan avec chemin Java venant de la webview) et `download_and_verify` (écriture à un chemin arbitraire). Le code `apps/backend` reste dans le dépôt jusqu'à validation dans le launcher réel |
| Build NSIS | Non commencée | | |

## Problèmes rencontrés

- **Toolchain** : la toolchain GNU de rustup a besoin de l'assembleur MinGW. WinLibs est installé (winget). Le chemin `RTX 3070` contient un espace, que gcc ne supporte pas. Pour compiler :
  - la jonction `C:\Users\Public\winlibs` pointe vers WinLibs ;
  - variables à poser :
    ```
    PATH=C:\Users\Public\winlibs\bin;%PATH%
    GCC_EXEC_PREFIX=C:/Users/Public/winlibs/lib/gcc/
    ```
- **Lien des tests** : avertissement `.rsrc merge failure: multiple non-default manifests`, car gcc ajoute son manifeste à celui de Tauri. À vérifier sur l'exe final : les boîtes de dialogue ont besoin du manifeste de Tauri.
- **Licence** : `LICENSE` est GPL-3.0 mais `Cargo.toml` déclare `license = "Proprietary"`. À trancher (OneLauncher, utilisé comme référence, est GPL-3.0).
- **CSP** : toujours `csp: null`. À resserrer une fois l'application lancée, pour voir quelles origines (skins, icônes Modrinth, news) l'interface charge réellement.
- **Contrat `MicrosoftAccount`** (`packages/contracts`) : déclare encore `accessToken`/`refreshToken`, que l'interface ne reçoit plus ; gardé tel quel tant que `apps/backend` est dans le dépôt.

- **Retour à l'ancienne version** : une fois les jetons migrés, un launcher Node (version publiée) lit des comptes sans jeton et demandera de se reconnecter.

## Tests effectués

- `APPDATA=<dossier jetable> cargo test -- --ignored migrates_file_tokens` : migration fichier → trousseau Windows, OK (le vrai `accounts.json` n'a pas été touché).
- `APPDATA=<dossier jetable> PARANOIA_MODPACK=fabulously-optimized cargo test -- --ignored real_modpack --nocapture` : OK.
- `PARANOIA_PROFILES=<ids> cargo test -- --ignored dump_real_conflicts --nocapture` comparé à `GET /v1/mods/conflicts/:id` du sidecar : identique.
- `cargo test` : 32 tests, tous OK ; `PARANOIA_EXPECTED_HWID=<hash Node> cargo test` compare le hwid à celui de Node.
- `cargo test -- --ignored detects_installed_java --nocapture` : détection Java sur la machine réelle, OK.
- `tsc --noEmit` du launcher : OK.
- `pnpm install --frozen-lockfile` : OK.
