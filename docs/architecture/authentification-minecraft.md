# Authentification Minecraft & Gestion des Comptes

Ce document détaille l'architecture et le fonctionnement du système d'authentification Microsoft / Xbox / Mojang implémenté dans Paranoia Launcher.

---

## 1. Vue d'ensemble

Le launcher orchestre l'authentification entre trois couches :
1. **Tauri (Rust) :** ouvre une fenêtre WebView isolée et intercepte la redirection OAuth de manière transparente.
2. **Frontend (React) :** gère l'interface de connexion, les états de chargement et le multi-comptes.
3. **Backend Local (Node.js / Express) :** exécute la chaîne d'échange de jetons en 5 étapes, sécurise le stockage et gère les renouvellements / le mode hors-ligne.

```mermaid
sequenceDiagram
    autonumber
    actor Joueur
    participant UI as Interface React
    participant Tauri as Fenêtre Tauri (Rust)
    participant Backend as Backend Local (Node.js)
    participant MS as Serveurs Microsoft / Xbox / Mojang

    Joueur->>UI: Clique sur "Se connecter avec Microsoft"
    UI->>Backend: GET /v1/auth/microsoft/url
    Backend-->>UI: URL OAuth officielle
    UI->>Tauri: Commande Rust open_microsoft_login(url)
    Tauri->>Joueur: Ouvre la WebView officielle Microsoft

    Joueur->>MS: Saisie sécurisée des identifiants
    MS-->>Tauri: Redirection vers oauth20_desktop.srf?code=...
    Note over Tauri: Interception via on_navigation, fermeture WebView
    Tauri-->>UI: Événement microsoft-oauth-code

    UI->>Backend: POST /v1/auth/microsoft/callback
    Note over Backend: Chaîne d'échange en 5 étapes
    Backend->>MS: 1. Code -> Jeton Microsoft (OAuth + Refresh)
    Backend->>MS: 2. Jeton Microsoft -> Jeton Xbox Live (XBL)
    Backend->>MS: 3. Jeton XBL -> Jeton XSTS + UserHash
    Backend->>MS: 4. Jeton XSTS -> Jeton Minecraft
    Backend->>MS: 5. Jeton Minecraft -> Profil (UUID, Pseudo, Skin)
    Backend->>Backend: Sauvegarde sécurisée dans accounts.json (0600)
    Backend-->>UI: Compte actif prêt pour jouer
```

---

## 2. Détail des étapes d'authentification

### Étape 1 : Fenêtre de connexion et redirection OAuth
- **Client ID Minecraft officiel :** `00000000402b5328`
- **Scopes :** `XboxLive.signin offline_access openid profile email`
- **Redirect URI :** `https://login.live.com/oauth20_desktop.srf`
- **Fichiers :** [`apps/backend/src/modules/auth/auth.microsoft.ts`](file:///home/leo/.gemini/antigravity/worktrees/ParanoiaLauncher/offline_mode_account_support/apps/backend/src/modules/auth/auth.microsoft.ts), [`apps/launcher/src-tauri/src/main.rs`](file:///home/leo/.gemini/antigravity/worktrees/ParanoiaLauncher/offline_mode_account_support/apps/launcher/src-tauri/src/main.rs)

Le joueur s'authentifie sur la page officielle Microsoft. L'application ne voit jamais les identifiants ni le mot de passe.
Tauri intercepte la redirection `oauth20_desktop.srf?code=...`, extrait le code d'autorisation temporaire et ferme la fenêtre.

### Étape 2 : Échange du Code contre le Jeton Microsoft
- **Endpoint :** `POST https://login.live.com/oauth20_token.srf`
- Récupère l'accessToken Microsoft et un `refresh_token` (qui permettra de renouveler la session en arrière-plan sans réinteragir avec le joueur).

### Étape 3 : Authentification Xbox Live (XBL)
- **Endpoint :** `POST https://user.auth.xboxlive.com/user/authenticate`
- Utilise le ticket RPS Microsoft (`d=${oauthToken}`) pour obtenir un token Xbox Live.

### Étape 4 : Autorisation XSTS (Xbox Security Token Service)
- **Endpoint :** `POST https://xsts.auth.xboxlive.com/xsts/authorize`
- **RelyingParty :** `rp://api.minecraftservices.com/`
- Récupère le token XSTS et le hash utilisateur (`uhs` / `userHash`).

### Étape 5 : Obtention du Jeton Minecraft & Profil Mojang
- **Jeton Minecraft :** `POST https://api.minecraftservices.com/authentication/login_with_xbox`
  - Entête d'identité : `XBL3.0 x=${userHash};${xstsToken}`
  - Retourne le `minecraftAccessToken` valide pour le jeu.
- **Profil Joueur :** `GET https://api.minecraftservices.com/minecraft/profile`
  - Retourne l'UUID officiel (`minecraftUuid`), le pseudonyme (`minecraftUsername`) et l'URL du skin.

---

## 3. Stockage Sécurisé (`accounts.json`)
*(Fichier : [`apps/backend/src/modules/auth/accounts.store.ts`](file:///home/leo/.gemini/antigravity/worktrees/ParanoiaLauncher/offline_mode_account_support/apps/backend/src/modules/auth/accounts.store.ts))*

Les comptes sont stockés localement dans `.paranoia-client/accounts.json` :
- Créé avec le mode POSIX **`0600`** (lecture et écriture strictement réservées à l'utilisateur de la session OS).
- Permet la persistance au redémarrage et le support multi-comptes.

```json
[
  {
    "id": "e9a7e6b0-...",
    "minecraftUuid": "4566e69f...",
    "minecraftUsername": "MonPseudo",
    "skinUrl": "http://textures.minecraft.net/texture/...",
    "accessToken": "eyJhbGciOi...",
    "refreshToken": "M.R3_BAY...",
    "expiresAt": "2026-10-21T12:00:00.000Z"
  }
]
```

---

## 4. Renouvellement et Mode Hors-Ligne
*(Fichier : [`apps/backend/src/modules/auth/auth.session.ts`](file:///home/leo/.gemini/antigravity/worktrees/ParanoiaLauncher/offline_mode_account_support/apps/backend/src/modules/auth/auth.session.ts))*

- **Renouvellement automatique :** Au bout de 24h, le jeton d'accès Minecraft expire. Le launcher utilise le `refreshToken` stocké pour refaire la chaîne XBL -> XSTS -> Minecraft en arrière-plan sans bloquer l'utilisateur.
- **Mode Hors-Ligne (Pas d'accès Internet) :** Si le joueur lance le jeu sans connexion Internet ou si les serveurs Xbox sont indisponibles, le launcher intercepte l'erreur réseau (`!err.definitif`) et autorise le lancement direct avec les identifiants locaux (`uuid`, `pseudo`, `accessToken`). Le joueur peut ainsi jouer en solo ou en LAN sans être bloqué par une erreur 503.

---

## 5. Transmission à Minecraft
*(Fichier : [`apps/backend/src/modules/launcher/launcher.service.ts`](file:///home/leo/.gemini/antigravity/worktrees/ParanoiaLauncher/offline_mode_account_support/apps/backend/src/modules/launcher/launcher.service.ts))*

Lors du clic sur « JOUER », `minecraft-launcher-core` configure les arguments JVM :
- `--username <minecraftUsername>`
- `--uuid <minecraftUuid>`
- `--accessToken <minecraftAccessToken>`
- `--userType msa`

Minecraft démarre directement connecté avec le compte officiel du joueur.
