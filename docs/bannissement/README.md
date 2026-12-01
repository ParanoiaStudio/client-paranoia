# Bannissement

Un compte banni ne peut pas lancer le jeu.

## Côté API (`apps/api/src/modules/launcher`)
`POST /v1/launcher/verify` reçoit `{ accessToken, hwid }` (hwid = SHA-256 hexadécimal, 64 caractères). L'API vérifie le jeton auprès de Mojang, enregistre l'UUID, le hwid et l'IP (20 IP max), puis répond `200 { banned:false }` ou `403 { banned:true, reason, permanent, expiresAt? }`.

Un joueur est banni si : son propre ban est actif, **ou** un autre compte banni a déjà utilisé le même hwid, **ou** un blocage manuel (`hwid` / `ip`) est actif. Les bans temporaires expirent d'eux-mêmes.

Administration (`x-admin-key`) : `/v1/admin/launcher-users` (liste, `POST|DELETE /:uuid/ban`, `GET|POST /bans`, `DELETE /bans/:id`) et la page `/admin/launcher`. Fichiers : `LAUNCHER_USERS_FILE`, `LAUNCHER_BANS_FILE`.

## Côté backend local
`banCheck.ts` : `checkBan` interroge `BAN_API_URL` (5 s max) et mémorise un ban permanent. En cas d'erreur réseau ou de réponse non reconnue, **le joueur n'est pas bloqué**. Le hwid est dérivé de l'OS, du nom de machine et de la première adresse MAC. Si le ban est permanent, `useLaunch` (`selfDestructIfPermaBanned`) affiche la raison puis, 10 s plus tard, appelle la commande Tauri `self_destruct` : le launcher se désinstalle.

## À régler en production
Définir `ADMIN_KEY`, pointer `BAN_API_URL` vers `https://<api>/v1/launcher/verify`. L'IP vue dépend de `TRUST_PROXY` derrière un reverse proxy.
