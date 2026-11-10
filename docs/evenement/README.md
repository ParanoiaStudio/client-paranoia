# Mode Événement

Un modpack imposé, publié par l'équipe, que tout le monde peut voir mais pas modifier.

## Publier (admin)
`PUT /v1/event?name=...` avec le `.mrpack` en corps brut (256 Mo max, `x-admin-key`), ou la page `/admin/event`. L'API vérifie que le fichier est un zip, lit `modrinth.index.json` (résumé = description, mods listés dans `mods/` et `overrides/mods/*.jar`) et une image `banner.png|jpg|webp` à la racine. Elle stocke dans `EVENT_DIR` : pack, bannière et métadonnées (`version` = horodatage). `DELETE /v1/event` retire l'événement.

## Lire
`GET /v1/event` → `{ event: { name, version, description, mods[], banner? } | null }`. Téléchargements : `/event/pack.mrpack`, `/event/banner`. Le backend local (`catalog.routes.ts`, `currentEvent`, timeout 3 s) ajoute `mrpackUrl` et `bannerUrl` (avec `?v=<version>` pour le cache) dans `/v1/catalog/remote-config`.

## Launcher
`EventScreen` : bannière en arrière-plan, description en bas, liste des mods à droite en lecture seule, bouton jouer / arrêter sur l'instance dédiée. L'interrupteur est dans la `TitleBar` ; `App.tsx` gère le basculement et son animation.
