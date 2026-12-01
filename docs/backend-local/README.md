# Backend local (`apps/backend`)

Serveur Node/Express lancé en sidecar par le launcher, sur `127.0.0.1:47820`. Il fait ce que l'interface ne peut pas faire seule (fichiers, Java, Microsoft, Modrinth). Les tests sont des scripts `scripts/test-*.ts`.

## Routes montées (`src/main.ts`)
| Préfixe | Module | Rôle |
| --- | --- | --- |
| `/v1/auth` | `auth` | Connexion Microsoft → Xbox → XSTS → Minecraft, comptes enregistrés, renouvellement |
| `/v1/catalog` | `catalog` | Config distante, versions Minecraft, manifeste d'installation, mod client |
| `/v1/cosmetics` | `cosmetics` | Relais vers l'API Paranoia avec le jeton du compte |
| `/v1/skins` | `skins` | Lire / envoyer (PNG validé) / réinitialiser le skin |
| `/v1/news` | `news` | Actualités du client |
| `/v1/profiles` | `profiles` | Instances : CRUD, import, export, touches |
| `/v1/mods` | `mods` | Modrinth : recherche, installation, modpacks |
| `/v1/launcher` | `launcher` | Java, lancement, journaux, état de ban |
| `/v1/settings` | `settings` | Réglages (RAM, Java, fenêtre, langue) |
| `/v1/server-status`, `/v1/updates`, `/v1/telemetry`, `/v1/reports` | | État serveur, dernière version, crash reports, rapports de bug |

## Variables d'environnement (`src/config/env.ts`)
`PORT` (47820), `CORS_ALLOWED_ORIGINS`, `MICROSOFT_CLIENT_ID/SECRET/REDIRECT_URI`, `SITE_API_URL` (défaut `https://paranoiastudio.fr/api`), `BAN_API_URL` (défaut `<SITE_API_URL>/launcher/verify`), `NEWS_API_URL`, `SHOP_API_URL`, `BUG_REPORT_API_URL`, `BUG_REPORT_WEBHOOK_URL`, `CRASH_REPORT_WEBHOOK_URL`, `LAUNCHER_API_SECRET`.

## Données
Dossier Paranoia par OS (`modules/launcher/paths.ts`) : une sous-arborescence par instance (mods, shaders, saves…).
