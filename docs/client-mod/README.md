# Mod client (`apps/client-mod`)

Mod Fabric (Java 21), un build par version de Minecraft (`versions/`). Source : `src/main/java/gg/paranoia/client/`.

| Paquet | Rôle |
| --- | --- |
| `net` | Appels à l'API Paranoia (session, présence, `ParanoiaUsers`, politique de modules) |
| `cosmetics`, `render` | Affichage des capes et cosmétiques |
| `module`, `modules`, `combat`, `hud` | Modules du client et leur interface |
| `menu`, `title` | Écrans du jeu |
| `mixin` | Mixins vers Minecraft |
| `platform`, `config`, `diag` | Compatibilité versions, configuration, diagnostic |

## Scripts de contrôle (`scripts/`)
- `check-mixin-targets.mjs` : chaque cible de mixin existe dans la version visée.
- `check-own-calls.mjs` : les appels internes pointent vers des membres réels.
- `check-palette.mjs` : palette de couleurs.
- `resolve-fabric-versions.mjs` : Yarn / Loader / Fabric API par version.

Le launcher embarque le jar et vérifie son SHA-256 avant de l'installer. Voir aussi [badges](../protocole-badge-utilisateurs.md) et [politique de modules](../protocole-politique-modules.md).
