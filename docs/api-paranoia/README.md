# API Paranoia (`apps/api`)

Express 4 + zod, ESM, stockage en fichiers JSON (écriture atomique). Une seule instance (limiteur de débit et présence en mémoire). Déploiement : [tuto VPS API](../tuto-vps-api.md).

## Routes
| Route | Accès | Rôle |
| --- | --- | --- |
| `GET /health` | public | Vivacité |
| `POST /v1/auth/begin` · `/complete` | public | Défi `serverId` puis validation Mojang (`hasJoined`) → jeton de session |
| `POST /v1/presence/heartbeat` · `GET /count` | jeton · public | Présence et joueurs en ligne |
| `POST /v1/users/lookup` | jeton | Cosmétiques équipés + statut en ligne d'une liste d'UUID |
| `GET /v1/cosmetics/catalog` · `/me` | public · jeton | Catalogue, profil du joueur |
| `POST /v1/cosmetics/purchase` | jeton | Achat en paracoins |
| `PUT` · `DELETE /v1/cosmetics/equipped` | jeton | Équiper (max 16, un par type) · déséquiper |
| `GET /v1/event` | public | Événement en cours |
| `PUT` · `DELETE /v1/event` | admin | Publier un `.mrpack` · supprimer |
| `GET /event/pack.mrpack` · `/event/banner` | public | Téléchargements |
| `POST /v1/launcher/verify` | jeton Minecraft | Le joueur / sa machine est-il banni ? |
| `/v1/admin/launcher-users/*` | admin | Joueurs, bans par joueur, blocages hwid / IP |
| `/admin/event`, `/admin/launcher` | admin | Pages d'administration |

Admin = en-tête `x-admin-key` égal à `ADMIN_KEY` (16 caractères minimum, comparaison en temps constant). Sans `ADMIN_KEY`, les routes admin répondent 503 ; clé invalide : 401.

## Variables (`src/config/env.ts`)
`PORT` 8080 · `HOST` 127.0.0.1 · `TRUST_PROXY` 1 · `CORS_ALLOWED_ORIGINS` · `COSMETICS_FILE` / `COSMETICS_ASSETS_DIR` / `COSMETICS_STATE_FILE` · `PRESENCE_TTL_SECONDS` 90 · `HEARTBEAT_INTERVAL_SECONDS` 30 · `TOKEN_TTL_SECONDS` 43200 · `LOOKUP_MAX_UUIDS` 500 · `RATE_LIMIT_PER_MINUTE` 120 · `ADMIN_KEY` · `EVENT_DIR` · `LAUNCHER_USERS_FILE` · `LAUNCHER_BANS_FILE` · `MOJANG_SESSION_BASE_URL`.

## Limites connues
Jetons, défis et présence sont en mémoire : un redémarrage déconnecte tout le monde. Pas de Redis pour l'instant.
