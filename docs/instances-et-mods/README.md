# Instances et mods

## Profils (`backend/src/modules/profiles`)
Un profil = une instance Minecraft avec son dossier. `profiles.store.ts` garde la liste en JSON ; `profiles.routes.ts` expose création, import, export, duplication, favori, modification, suppression, ouverture du dossier.

## Création
Formulaire en une vue (`ProfileCreation`, hook `useProfileCreation`) : nom, version, import des touches, type de profil, mode graphique. Les versions viennent du manifeste Mojang (`catalog/minecraftVersions.ts`, cache + repli hors ligne). Les types et modes viennent de la config distante.

## Import
| Source | Fichier |
| --- | --- |
| CurseForge, export MultiMC/Prism | `archive.importer.ts` |
| `.mrpack` Modrinth | `mrpack.service.ts` |
| Pack Lunar | `lunar.importer.ts` |
| Glisser-déposer de chemins | `profiles.import.ts` |
| Touches d'une autre instance | `keybinds.service.ts`, `sourceInstance.ts` |

Les chemins d'archive qui sortent de l'instance sont refusés.

## Modrinth (`backend/src/modules/mods`)
`modrinth.service.ts` : recherche, versions compatibles, dépendances, installation vérifiée ; `modrinth.metadata.ts` : métadonnées des contenus installés ; `modpacks.service.ts` : installation d'un modpack. Types : mod, shader, pack de ressources, datapack.
