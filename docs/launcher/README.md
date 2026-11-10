# Launcher (`apps/launcher`)

Tauri 2 : une coque Rust (`src-tauri`) + une interface React/Tailwind v4 (`src`).

## Interface (`src/app`)
- `App.tsx` : racine. Amorçage, connexion, navigation, lancement, mode Événement.
- `navigation.ts` : écrans (`Screen`), fenêtres superposées (`Overlay`), entrées de la barre latérale.
- `components/shell/` : `TitleBar` (boutons fenêtre + interrupteur Événement), `Sidebar`, `StatusBar`.
- `components/screens/` : un fichier par écran (`HomeScreen`, `ProfilesScreen`, `ProfileScreen`, `ModsScreen`, `ImportScreen`, `CosmeticsScreen`, `EventScreen`, `AccountsScreen`, `SettingsScreen`, `LogsScreen`, `StatusScreens`).
- `components/tabs/` : `ParametresTab` (réglages), `ModDetailsModal`, `LogsTab`.
- `hooks/` : `useAuth`, `useBootstrap`, `useLaunch`, `useProfiles`, `useSettings`, `useUpdater`, `useProfileCreation`, etc.
- `shared/api/*Client.ts` : un client par module du backend ; tout passe par `http.ts` (`apiRequest`, erreur `ErreurApi`).

Dossiers découpés (modèle à suivre) : `tabs/parametres/`, `tabs/mod-details/`, `screens/cosmetics/`.

## Coque Rust (`src-tauri/src`)
- `main.rs` : fenêtre, plugins, commandes Tauri, sidecar backend.
- `detect_profiles.rs` : détecte les instances d'autres launchers (Prism, MultiMC, officiel…) pour importer les touches.
- `launch/` : le lancement du jeu, voir [lancement-du-jeu](../lancement-du-jeu/README.md).
- macOS : `-XstartOnFirstThread` ajouté aux arguments JVM, icône `icon.icns`.

## Mise à jour
`useUpdater` utilise le plugin updater Tauri : vérifie, télécharge avec progression, redémarre. Les assets de release Linux (AppImage) gardent leur nom.
