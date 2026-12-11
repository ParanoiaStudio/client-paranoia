# Launcher Paranoia Client : migration du backend Node vers Rust

Audit du 2026-12-11, base `52ede48` (branche `claude/launcher-mod-da`, launcher 0.7.45).
Dépôt : `ParanoiaStudio/client-paranoia`. Données utilisateur : `%APPDATA%\.paranoia-client`.

## Constat

Le launcher est **déjà** une application Tauri 2 avec une interface React. Mais la logique métier vit dans un troisième processus : le **sidecar Node** `paranoia-server` (`apps/backend`, Express, ~7 100 lignes TypeScript, exe de 94 Mo), qui écoute sur `http://127.0.0.1:47820`. L'interface lui parle en HTTP. Rust ne fait que le lancement du jeu et quelques commandes utilitaires.

La migration consiste à **porter `apps/backend` dans `src-tauri`** et à remplacer le transport HTTP par l'IPC Tauri. L'interface React est conservée.

Hors périmètre :
- `apps/client-mod` (mod Fabric Java, dans le jeu)
- `apps/api` (API distante)
- `server/` du dépôt ParanoiaMod

## 1. Architecture actuelle

```
React (apps/launcher/src) ──fetch──▶ Node/Express :47820 (apps/backend, sidecar)
        │                                   │  auth MS, comptes, profils, catalogue,
        │                                   │  Modrinth, Java, plan de lancement, logs…
        └──invoke──▶ Rust (src-tauri) ◀─────┘  POST /v1/launcher/logs/append
                     lancement : Java, version, bibliothèques, assets, mods, processus
```

| Partie | Taille | Rôle |
|---|---|---|
| `src-tauri/src/main.rs` | 329 lignes | démarrage du sidecar, fenêtre de connexion Microsoft, téléchargement vérifié, ouverture de dossiers, auto-destruction (ban), copie des jars ParanoiaMod embarqués |
| `src-tauri/src/launch/` | 1 189 lignes | Java (téléchargement Temurin), version JSON, bibliothèques, assets, natives, mods, arguments, processus, annulation |
| `src-tauri/src/detect_profiles.rs` | 312 lignes | détection d'instances d'autres launchers |
| `apps/backend/src` | 7 143 lignes, 69 routes | tout le reste (tableau §2) |
| `apps/launcher/src` | 10 553 lignes TS/React | interface ; 11 clients d'API dans `src/shared/api/` |

Stockage (format conservé tel quel) :
- `accounts.json`, `active-account.json`
- `profiles.json`, `settings.json`, `minecraft-versions.json`
- `instances/<id>/`, `runtime/`, `jre-<n>/`, `versions/`, `libraries/`, `assets/`, `natives/`, `launcher.log`

## 2. Inventaire et correspondances Node → Rust

| Module Node (`apps/backend/src/modules`) | Lignes | Routes | Cible Rust (`src-tauri/src/backend/`) |
|---|---|---|---|
| `auth/` (OAuth Microsoft → Xbox → XSTS → Minecraft, refresh, comptes, compte actif) | 777 | 8 | `auth/` |
| `settings/` | 103 | 2 | `settings.rs` |
| `profiles/` (CRUD, duplication, favoris, export/import zip, mrpack, Lunar, raccourcis clavier, migration, sources) | 1 296 | 15 | `profiles/` |
| `catalog/` (configuration distante, manifeste d'artefacts, versions Minecraft, jar client) | 392 | 3 | `catalog/` |
| `launcher/` (plan de lancement, Java détecté/installé, presets graphiques, Sodium, JVM, mods perf, ban, logs, présence) | 1 641 | 11 | `launcher/` |
| `mods/` (Modrinth recherche/installation, conflits, modpacks, version Fabric) | 1 494 | 10 | `mods/` |
| `paranoiaMod/` (jar ParanoiaMod par version, modules, presets) | 329 | 7 | `paranoia_mod.rs` |
| `cosmetics/` | 281 | 4 | `cosmetics.rs` |
| `skins/` | 160 | 3 | `skins.rs` |
| `reports/`, `telemetry/` | 263 | 3 | `reports.rs` |
| `news/`, `server-status/`, `updates/` | 67 | 3 | `site.rs` |
| `discord/` (Rich Presence) | 52 | — | `discord.rs` (crate `discord-rich-presence`) |

Fonctionnalités non documentées repérées : vérification de bannissement avec auto-désinstallation (`self_destruct`), détection d'altération du mod client (`test:tamper`), import Lunar, résolution de conflits de mods, saisons (décor).

Dépendance morte : `@prisma/client` (aucun usage dans `src`).

## 3. Technologies

Rust stable, Tauri 2, Tokio, `reqwest` (rustls), `serde`/`serde_json`, `sha1`/`sha2`, `zip`, déjà présents dans `Cargo.toml`. Ajouts prévus :
- `keyring` : jetons dans le Gestionnaire d'identification Windows / Trousseau / Secret Service ;
- `discord-rich-presence` ;
- `uuid`.

Interface : React 18 + Vite + Tailwind 4, inchangés.

## 4. Architecture cible et décision de transport

```
React ──invoke("api", {method, path, body})──▶ Rust src-tauri
                                                ├── backend/router.rs   (méthode + chemin → handler)
                                                ├── backend/<module>/   (logique métier, un dossier par module Node)
                                                ├── backend/store.rs    (JSON atomique + .bak, compatible fichiers existants)
                                                ├── launch/             (existant)
                                                └── main.rs             (plus de sidecar)
```

**Décision :** une commande Tauri unique `api` avec un routeur Rust qui reprend les chemins `/v1/...`.
- **Interface :** seule `src/shared/api/http.ts` change. Les 11 clients, leurs types et la gestion d'erreurs (`ErreurApi` avec statut) restent identiques.
- **Migration progressive :** tant qu'une route n'est pas portée, Rust répond `501`, et `http.ts` retombe sur le sidecar HTTP. Chaque module est basculé seul, testé, puis le sidecar est supprimé à la fin. L'ancien système n'est jamais retiré avant que le nouveau fonctionne.
- **Sécurité :** plus de port local ouvert. Aujourd'hui, n'importe quel processus local peut appeler `127.0.0.1:47820`, y compris `GET /v1/auth/accounts`, qui renvoie les jetons.

Le routeur ne contient aucune logique : il décode le JSON et appelle la fonction du module.

## 5. Risques et constats de sécurité

1. **Jetons Microsoft en clair :** `accounts.json` contient `accessToken` et surtout `refreshToken` (valable des mois). Le `mode: 0o600` est sans effet sous Windows. Correctif : jetons dans le trousseau de l'OS, `accounts.json` garde le reste. Migration automatique au premier démarrage, et repli sur le fichier si le trousseau est indisponible (Linux sans Secret Service), signalé dans les logs.
2. **Jeton exposé à l'interface :** le frontend reçoit `accessToken` et le renvoie dans `POST /v1/launcher/plan`. Correctif : le plan est construit en Rust à partir de l'id de compte, et le jeton ne quitte plus Rust.
3. **Port local sans authentification :** il disparaît avec le sidecar (§4).
4. **`csp: null`** dans `tauri.conf.json` : aucune politique de contenu. À durcir une fois le `fetch` vers `127.0.0.1` supprimé.
5. **Client ID** `00000000402b5328` (launcher officiel) avec redirection `oauth20_desktop.srf` : fonctionne sans approbation Azure, mais dépend d'une tolérance de Microsoft. À garder, documenté.
6. **Toolchain locale :** la cible `x86_64-pc-windows-gnu` installée n'a pas d'assembleur MinGW (`dlltool` échoue). Il faut WinLibs/MSYS2, ou MSVC + `stable-msvc`. La CI publie seulement Linux.

## 6. Étapes

L'ordre suit les dépendances (le plan de lancement a besoin des comptes, des profils et des réglages) :

1. **Fondations :** module `backend/` (routeur, erreurs, chemins, store JSON, client HTTP partagé), commande `api`, `http.ts` avec repli sidecar.
2. **Stockage :** `settings`, `profiles` (lecture/écriture compatibles), logs (supprime l'aller-retour `launch → /logs/append`).
3. **Authentification :** flux Microsoft complet, refresh, multi-comptes, trousseau, migration de `accounts.json`.
4. **Lancement :** catalogue, versions, manifeste, ParanoiaMod, presets, Java (détection + installation), ban, plan construit en Rust.
5. **Mods et profils avancés :** Modrinth, conflits, modpacks, imports (zip, mrpack, Lunar, raccourcis).
6. **Reste :** cosmétiques, skins, actus, statut serveur, mises à jour, rapports, télémétrie, Discord RPC.
7. **Retrait du sidecar :** `externalBin`, `tauri-plugin-shell` (si plus utilisé), `scripts/build-sidecar.mjs`, étapes CI, `http.ts` sans repli.
8. **Distribution :** `tauri build` (NSIS), comparaison avec 0.7.45 sur les mêmes données.

## 7. Critères de validation

- `cargo test` et `cargo clippy` propres ; `pnpm --filter @paranoia/launcher build` passe.
- Avec les données existantes de `%APPDATA%\.paranoia-client` : comptes, profils et réglages relus sans perte.
- Connexion Microsoft réelle, refresh après expiration, changement et suppression de compte.
- Lancement de 1.21.11 et 26.3 avec Fabric + ParanoiaMod depuis une installation vide et depuis l'existante.
- Installation d'un mod Modrinth, détection d'un conflit, import d'un mrpack.
- Aucun jeton dans les fichiers JSON, les logs ni les réponses envoyées à l'interface.
- Installeur NSIS généré, sans `paranoia-server.exe`.
- Les scripts `apps/backend/scripts/test-*.ts` ont un équivalent en tests Rust.
