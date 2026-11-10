# Développement

Monorepo pnpm : `apps/api`, `apps/backend`, `apps/launcher` (+ `src-tauri`), `apps/client-mod`, `packages/contracts`.

## Lancer
- Tout en parallèle : `pnpm dev` (racine).
- Launcher seul : `cd apps/launcher && pnpm tauri dev`. Le backend local doit tourner (port `47820`) ou être le sidecar compilé (`pnpm --filter backend build:sidecar`).
- API : `cd apps/api && pnpm dev` (port `8080`).

## Vérifier avant une PR
| Quoi | Commande |
| --- | --- |
| Types launcher / backend / API | `pnpm exec tsc --noEmit` dans chaque app |
| Rust | `cargo check` dans `apps/launcher/src-tauri` |
| Tests API (34) | `cd apps/api && pnpm test` |
| Tests backend | `pnpm test:preset`, `test:skins`, `test:jvm`, `test:sodium`, `test:versions`, `test:auth`, `test:restore`, `test:java`, `test:ban` dans `apps/backend` |

`node --test` seul ne lance pas les tests API : il faut `pnpm test` (qui ajoute `--import tsx`).

## Conventions
- Chaque fichier de code commence par un commentaire d'en-tête en français (`/** */`, `//!` en Rust) qui dit ce que fait le fichier.
- Écrans React : un hook pour la logique (`useXxx`), de petits composants pour l'affichage, `tabs/parametres/`, `tabs/mod-details/` et `screens/cosmetics/` en sont les modèles.
- Design : tokens dans `apps/launcher/src/styles.css` (`ground`, `surface`, `well`, `ink`, `accent`, `divider`, `danger`). Sur fond `accent`, texte `text-ground` (le `text-ink` ne passe pas le contraste).
- Contrats partagés : `packages/contracts/src/index.ts`.
