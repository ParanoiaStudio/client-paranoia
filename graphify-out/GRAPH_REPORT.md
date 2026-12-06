# Graph Report - ParanoiaLauncher  (2026-10-26)

## Corpus Check
- Large corpus: 415 files · ~628,719 words. Semantic extraction will be expensive (many Claude tokens). Consider running on a subfolder.

## Summary
- 2753 nodes · 6410 edges · 223 communities (88 shown, 135 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 374 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Mod Module Hud
- Auth Cosmetics Skins
- App Importscreen Shared
- Mod Config Hudlayout
- Settings Discord Logs
- Mods Modrinth Verifieddownload
- Profiles Importer Archive
- Dossier Docx Html
- Auth Update Manifest
- Preset Graphicspreset Sodiumpreset
- App Hooks Uselaunch
- Mod Module Keysetting
- Package Json
- Mod Menu Paranoiamenuscreen
- Mod Hud Hudelement
- Mjs Check Mod
- Api Package Json
- Mod Hud Elements
- Mod Menu Modulewindow
- Mod Hud Elements
- App Packages Contracts
- App Profilescreen Profilesscreen
- Mod Platform Clientplatform
- Mod Title Paranoiatitlescreen
- App Tabs Parametrestab
- Design Extract Package
- Gameui Design Extract
- Figma Export Package
- Mod Title Titlecontroller
- Reports Settings Config
- App Shared Api
- App Shared Api
- Tauri
- Mod Hud Elements
- App Cosmeticsscreen Settingsscreen
- Tauri Conf Json
- Package Json
- Mod Mixin Playerlistentrymixin
- Package Json
- Mod Net Paranoiaapi
- Javadownloader Fabricversions Fabricdownloader
- Mod Hud Elements
- Mod Menu Menutheme
- App Expandablenews Homescreen
- Catalog Minecraftversions Packages
- Mod Net Paranoiausers
- Mod Hud Elements
- Mod Hud Elements
- Server Plugin Paranoiaplugin
- Package Json
- Mod Hud Elements
- Mod Badgemodule Mixin
- Mod Crosshairmodule Render
- App Hooks Useauth
- Auth Api Tokens
- App Shared Api
- Cosmetics Api State
- Mod Mixin Clientplaynetworkhandlermixin
- Mod Paranoiaclient Platform
- Design Extract Tsconfig
- Figma Export Tsconfig
- Mod Config Hudfont
- Mod Menu Modulewindow
- Mod Mixin Inactivityfpslimitermixin
- Package Json
- Build Sidecar Mjs
- Mod Entityvisibility Entitycullingmodule
- Tsconfig Base Json
- Api Lib Cosmetics
- Presence Api Users
- Package Json
- Mod Cosmetics Cosmetictextures
- Mod Net Policypayload
- Javadetect
- Mod Title Titlecontroller
- Check Mixin Targets
- Mod Menu Hudeditor
- Mod Combat Combattracker
- Mod Menu Modulewindow
- Modern Platform Impl
- Versions Platform Impl
- Package Json
- App Navigation Shell
- Update Manifest Mjs
- Packages Contracts Package
- Api Cosmetics State
- Package Json
- Ban Check Bancheck
- Mod Tamper Clientmod
- Mod Entitycullingmodule Mixin
- Mod Mixin Minecraftclientmixin
- Mod Mixin Blockentityrenderercullingmixin
- Mod Net Presenceservice
- Event Api
- Api Tsconfig Json
- Tsconfig Json
- Resolve Fabric Versions
- Mod Hud Elements
- Api Mjs
- Mod Cosmetics Cosmeticscatalog
- Mod Hud Elements
- Package Json
- App Skinchanger
- Packages Contracts Tsconfig
- Detect
- Mod Mixin Clientplayerinteractionmanagermixin
- Mod Crosshairmodule
- Tsconfig Json
- Tauri Capabilities Default
- Mod Hud Elements
- Mod Hud Elements
- Mod Menu Moduleicons
- I18N Package Json
- Vite Env
- Tauri Cargo Toml

## God Nodes (most connected - your core abstractions)
1. `HudElement` - 71 edges
2. `ModuleWindow` - 64 edges
3. `Module` - 60 edges
4. `apiRequest()` - 60 edges
5. `BooleanSetting` - 46 edges
6. `ColorSetting` - 42 edges
7. `TitleController` - 42 edges
8. `ModuleCategory` - 38 edges
9. `App()` - 38 edges
10. `MenuController` - 29 edges

## Surprising Connections (you probably didn't know these)
- `createApp()` --indirect_call--> `eventPackDownload()`  [INFERRED]
  apps/api/src/app.ts → apps/api/src/modules/event/event.routes.ts
- `apply()` --indirect_call--> `png()`  [INFERRED]
  apps/launcher/src/app/components/SkinChanger.tsx → apps/backend/scripts/test-skins.ts
- `exportProfile()` --calls--> `apiRequest()`  [EXTRACTED]
  apps/launcher/src/shared/api/profilesClient.ts → apps/launcher/src/shared/api/http.ts
- `createApp()` --indirect_call--> `adminEventPage()`  [INFERRED]
  apps/api/src/app.ts → apps/api/src/modules/event/event.routes.ts
- `loadCosmetics()` --calls--> `normalizeUuid()`  [EXTRACTED]
  apps/api/src/modules/cosmetics/cosmetics.store.ts → apps/api/src/lib/uuid.ts

## Import Cycles
- None detected.

## Communities (223 total, 135 thin omitted)

### Community 0 - "Mod Module Hud"
Cohesion: 0.06
Nodes (20): Rate, BooleanSetting, ColorSetting, Module, ModuleCategory, COMBAT, HUD, OPTIMISATION (+12 more)

### Community 1 - "Auth Cosmetics Skins"
Cohesion: 0.06
Nodes (64): DB_PATH(), deduplicate(), deleteAccount(), ensureStore(), getAccount(), isExpired(), listAccounts(), normalizeUuid() (+56 more)

### Community 2 - "App Importscreen Shared"
Cohesion: 0.06
Nodes (55): DangerZone(), duplicate(), FolderAction(), GeneralForm(), save(), InstanceSettings(), InstanceSettingsProps, SPRING (+47 more)

### Community 3 - "Mod Config Hudlayout"
Cohesion: 0.05
Nodes (13): BackgroundStyle, AUTO, NONE, OUTLINE, ROUNDED, SOLID, HudLayout, HudStyle (+5 more)

### Community 4 - "Settings Discord Logs"
Cohesion: 0.06
Nodes (45): ENV, getManifest(), resolveLocalClientModArtifact(), minecraftVersionType(), initDiscordRPC(), logger, setIdlePresence(), setPlayingPresence() (+37 more)

### Community 5 - "Mods Modrinth Verifieddownload"
Cohesion: 0.08
Nodes (49): downloadArtifacts(), ensureFabricApi(), removeOtherVersions(), ensurePerformanceMods(), markerPath(), PERFORMANCE_MODS, PerformanceMod, readMarker() (+41 more)

### Community 6 - "Profiles Importer Archive"
Cohesion: 0.09
Nodes (48): ensureInstanceLayout(), ArchiveImportResult, extractPrefix(), importArchive(), importCurseForge(), importMmcExport(), loaderOf(), safeJoin() (+40 more)

### Community 7 - "Dossier Docx Html"
Cohesion: 0.07
Nodes (24): build(), png(), scale(), bloc_code(), cellules(), corps_document(), _emets(), esc() (+16 more)

### Community 8 - "Auth Update Manifest"
Cohesion: 0.06
Nodes (35): charge(), DEUX_COMPTES, Faux, principal(), Reglage, sers(), verifie(), charge() (+27 more)

### Community 9 - "Preset Graphicspreset Sodiumpreset"
Cohesion: 0.07
Nodes (25): PNG_SIGNATURE, ATTENDU_PARTOUT, cas(), JAMAIS, verifie(), app, dataHome, png() (+17 more)

### Community 10 - "App Hooks Uselaunch"
Cohesion: 0.10
Nodes (31): App(), play(), BootstrapErrorScreen(), Frame(), LoadingScreen(), LoginScreen(), LoginScreenProps, StatusBar() (+23 more)

### Community 12 - "Package Json"
Cohesion: 0.05
Nodes (41): description, name, adm-zip@<0.6.0, adm-zip@<0.6.1, axios@>=1.0.0 <1.20.0, axios@>=1.12.0 <1.20.0, axios@>=1.13.0 <1.20.0, axios@>=1.15.0 <1.20.0 (+33 more)

### Community 13 - "Mod Menu Paranoiamenuscreen"
Cohesion: 0.09
Nodes (7): MenuController, Mode, EDITION, FENETRE, ParanoiaMenu, ParanoiaMenuScreen, ParanoiaMenuScreen

### Community 14 - "Mod Hud Hudelement"
Cohesion: 0.10
Nodes (3): HudElement, HudRegistry, Platforms

### Community 15 - "Mjs Check Mod"
Cohesion: 0.06
Nodes (29): backendRoot, catalogPath, collectJars(), walk(), main(), minecraftVersionOf(), sha256(), connue() (+21 more)

### Community 16 - "Api Package Json"
Cohesion: 0.05
Nodes (36): dependencies, cors, dotenv, express, pino, pino-http, zod, devDependencies (+28 more)

### Community 19 - "Mod Hud Elements"
Cohesion: 0.14
Nodes (4): ComboHud, CpsHud, PingHud, ReachHud

### Community 20 - "App Packages Contracts"
Cohesion: 0.12
Nodes (25): AppOverlays(), AppOverlaysProps, Modal(), DetectedProfile, ImportOptions, ProfileCreation(), ProfileCreationProps, SetupStep (+17 more)

### Community 21 - "App Profilescreen Profilesscreen"
Cohesion: 0.11
Nodes (28): Content, ContentRow(), remove(), toggle(), ContentSkeleton(), EMPTY, ProfileScreen(), replace() (+20 more)

### Community 24 - "App Tabs Parametrestab"
Cohesion: 0.11
Nodes (20): MANAGED_JAVA_TARGETS, ManagedJavaTarget, RAM_PRESETS, RAMPreset, RESOLUTION_PRESETS, SettingsSection, ParametresTab(), handleInstallAllJavas() (+12 more)

### Community 25 - "Design Extract Package"
Cohesion: 0.06
Nodes (30): dependencies, motion, react, react-dom, devDependencies, tailwindcss, @tailwindcss/vite, @types/react (+22 more)

### Community 26 - "Gameui Design Extract"
Cohesion: 0.09
Nodes (20): App(), CARD_POSITIONS, GameUi(), GameUiProps, InstanceCard(), InstanceCardProps, SETTINGS_HEIGHTS, SETTINGS_TIMES (+12 more)

### Community 27 - "Figma Export Package"
Cohesion: 0.06
Nodes (30): dependencies, motion, react, react-dom, devDependencies, tailwindcss, @tailwindcss/vite, @types/react (+22 more)

### Community 28 - "Mod Title Titlecontroller"
Cohesion: 0.11
Nodes (8): Teinte, AMBRE, AMETHYSTE, CYAN, EMERAUDE, ROSE, Bouton, TitleController

### Community 29 - "Reports Settings Config"
Cohesion: 0.12
Nodes (15): DEFAULT_ALLOWED_ORIGINS, env, envSchema, parsed, logger, app, modsRouter, newsRouter (+7 more)

### Community 30 - "App Shared Api"
Cohesion: 0.15
Nodes (25): KINDS, ModsScreen(), install(), loadMore(), ModsScreenProps, Notice, ResultRow(), ResultsSkeleton() (+17 more)

### Community 31 - "App Shared Api"
Cohesion: 0.13
Nodes (21): SkinChangerProps, Variant, useBootstrap(), bootstrap(), UseBootstrapOptions, useFileDrop(), setup(), CosmeticItem (+13 more)

### Community 32 - "Tauri"
Cohesion: 0.10
Nodes (13): BACKEND_PORT, BackendProcess, DetectedProfile, ETIQUETTE_CONNEXION, get_detected_profiles(), main(), open_external_url(), open_instance_folder() (+5 more)

### Community 33 - "Mod Hud Elements"
Cohesion: 0.13
Nodes (4): DiagnosticsHud, Line, EffectsHud, Entry

### Community 35 - "App Cosmeticsscreen Settingsscreen"
Cohesion: 0.12
Nodes (21): AccountsScreen(), AccountsScreenProps, CapePreview(), CATEGORIES, CosmeticItem, CosmeticsScreen(), act(), catalogType() (+13 more)

### Community 36 - "Tauri Conf Json"
Cohesion: 0.08
Nodes (25): app, security, windows, build, beforeBuildCommand, beforeDevCommand, devUrl, frontendDist (+17 more)

### Community 37 - "Package Json"
Cohesion: 0.08
Nodes (24): @biomejs/biome, cors, dotenv, express, jszip, @paranoia/contracts, pino, pino-http (+16 more)

### Community 38 - "Mod Mixin Playerlistentrymixin"
Cohesion: 0.14
Nodes (5): CosmeticCapes, Patched, ParanoiaCapeAsset, PlayerListEntryMixin, PlayerListEntryMixin

### Community 39 - "Package Json"
Cohesion: 0.08
Nodes (24): @biomejs/biome, jszip, motion, @paranoia/contracts, react, react-dom, tailwindcss, @tailwindcss/vite (+16 more)

### Community 40 - "Mod Net Paranoiaapi"
Cohesion: 0.17
Nodes (4): ApiException, Lookup, ParanoiaApi, Token

### Community 41 - "Javadownloader Fabricversions Fabricdownloader"
Cohesion: 0.14
Nodes (17): ensureFabric(), execFileAsync, cache, latestStableLoader(), LoaderEntry, adoptiumUrl(), detectTarget(), ensureJava() (+9 more)

### Community 42 - "Mod Hud Elements"
Cohesion: 0.15
Nodes (4): ArmorHud, Cell, EnumSetting, MenuAccueilModule

### Community 44 - "App Expandablenews Homescreen"
Cohesion: 0.14
Nodes (13): ExpandableNews(), ExpandableNewsProps, formatDate(), ModalProps, FALLBACK_STATUS, HomeScreen(), HomeScreenProps, useOutsideClick() (+5 more)

### Community 45 - "Catalog Minecraftversions Packages"
Cohesion: 0.14
Nodes (18): base, catalogRouter, createManifestSchema, installCatalogSchema, validatedCatalog, CACHE_FILE(), Catalogue, derniereSnapshot() (+10 more)

### Community 47 - "Mod Net Paranoiausers"
Cohesion: 0.11
Nodes (3): CosmeticsRegistry, ModulePolicy, ParanoiaUsers

### Community 48 - "Mod Hud Elements"
Cohesion: 0.17
Nodes (3): AttackChargeHud, ShieldHud, TotemHud

### Community 51 - "Package Json"
Cohesion: 0.10
Nodes (20): scripts, build, build:sidecar, dev, format, lint, prisma:generate, prisma:migrate (+12 more)

### Community 52 - "Mod Hud Elements"
Cohesion: 0.16
Nodes (3): InfoHud, Line, ServerTpsTracker

### Community 53 - "Mod Badgemodule Mixin"
Cohesion: 0.15
Nodes (7): PlayerListHudMixin, BadgeModule, Symbol, ETOILE, LETTRE, LOSANGE, POINT

### Community 54 - "Mod Crosshairmodule Render"
Cohesion: 0.17
Nodes (3): CrosshairModule, HitIndicatorModule, CrosshairRenderer

### Community 55 - "App Hooks Useauth"
Cohesion: 0.22
Nodes (17): renouvelleAvecPatience(), surWindows(), useAuth(), handleDeleteAccount(), handleLogout(), handleMicrosoftConnect(), handleSwitchAccount(), restore() (+9 more)

### Community 56 - "Auth Api Tokens"
Cohesion: 0.15
Nodes (14): authRouter, completeSchema, VerifiedProfile, Express, Request, requireToken(), challenges, consumeChallenge() (+6 more)

### Community 57 - "App Shared Api"
Cohesion: 0.20
Nodes (14): BugReportModal(), handleSubmit(), BugReportModalProps, CATEGORIES, getGpuInfo(), LogsScreen(), LogsTab(), BugReportPayload (+6 more)

### Community 58 - "Cosmetics Api State"
Cohesion: 0.20
Nodes (16): cosmeticsRouter, equipSchema, purchaseSchema, balanceOf(), Catalog, catalogItems(), CosmeticDefinition, equippedFor() (+8 more)

### Community 60 - "Mod Mixin Clientplaynetworkhandlermixin"
Cohesion: 0.20
Nodes (3): ClientPlayNetworkHandlerMixin, InGameHudMixin, ParticleManagerMixin

### Community 61 - "Mod Paranoiaclient Platform"
Cohesion: 0.14
Nodes (3): ParanoiaClient, VersionEntrypoint, VersionEntrypoint

### Community 62 - "Design Extract Tsconfig"
Cohesion: 0.11
Nodes (17): compilerOptions, allowJs, allowSyntheticDefaultImports, esModuleInterop, forceConsistentCasingInFileNames, isolatedModules, jsx, lib (+9 more)

### Community 63 - "Figma Export Tsconfig"
Cohesion: 0.11
Nodes (17): compilerOptions, allowJs, allowSyntheticDefaultImports, esModuleInterop, forceConsistentCasingInFileNames, isolatedModules, jsx, lib (+9 more)

### Community 64 - "Mod Config Hudfont"
Cohesion: 0.15
Nodes (7): HudFont, SILKSCREEN, VANILLA, Panorama, NOCTURNE, SPAWN, VANILLA

### Community 65 - "Mod Menu Modulewindow"
Cohesion: 0.16
Nodes (3): Tab, MODULES, REGLAGES

### Community 66 - "Mod Mixin Inactivityfpslimitermixin"
Cohesion: 0.21
Nodes (3): InactivityFpsLimiterMixin, LightmapTextureManagerMixin, LivingEntityRendererMixin

### Community 67 - "Package Json"
Cohesion: 0.12
Nodes (17): dependencies, @fontsource-variable/inter, @fontsource-variable/space-grotesk, i18next, jszip, lucide-react, marked, motion (+9 more)

### Community 68 - "Build Sidecar Mjs"
Cohesion: 0.15
Nodes (10): backendDir, main(), outDir, repoRoot, require, run(), scriptDir, targetTriple() (+2 more)

### Community 70 - "Tsconfig Base Json"
Cohesion: 0.12
Nodes (15): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, ignoreDeprecations, isolatedModules, module, moduleResolution (+7 more)

### Community 71 - "Api Lib Cosmetics"
Cohesion: 0.24
Nodes (11): createApp(), env, httpLogger, logger, rateLimit(), Window, app, server (+3 more)

### Community 72 - "Presence Api Users"
Cohesion: 0.18
Nodes (10): envSchema, parsed, presenceRouter, isOnline(), online, onlineCount(), sweep, touch() (+2 more)

### Community 73 - "Package Json"
Cohesion: 0.13
Nodes (15): dependencies, adm-zip, axios, cors, discord-rpc, dotenv, express, jsonwebtoken (+7 more)

### Community 76 - "Javadetect"
Cohesion: 0.27
Nodes (13): binaireDe(), Candidat, candidats(), detecteJava(), execFileAsync, javaInstallePour(), JavaTrouve, majorDepuisVersion() (+5 more)

### Community 77 - "Mod Title Titlecontroller"
Cohesion: 0.15
Nodes (9): Action, BOUTIQUE, MULTI, OPTIONS, PANORAMA, PARANOIA, QUITTER, SOLO (+1 more)

### Community 78 - "Check Mixin Targets"
Cohesion: 0.29
Nodes (12): checkConfig(), checkVersion(), collectImports(), collectTargets(), findInAncestors(), inspect(), main(), mixinFiles() (+4 more)

### Community 81 - "Mod Menu Modulewindow"
Cohesion: 0.27
Nodes (6): HudRow, FOND, OMBRE, OPACITE, TAILLE, Row

### Community 84 - "Package Json"
Cohesion: 0.17
Nodes (12): devDependencies, autoprefixer, @biomejs/biome, postcss, tailwindcss, @tailwindcss/vite, @tauri-apps/cli, @types/react (+4 more)

### Community 85 - "App Navigation Shell"
Cohesion: 0.27
Nodes (9): NavButton(), Sidebar(), SidebarProps, NAV_PARENT, NavItem, PRIMARY_NAV, Screen, SECONDARY_NAV (+1 more)

### Community 86 - "Update Manifest Mjs"
Cohesion: 0.32
Nodes (11): RFC-6570, api(), args(), complet(), environnement(), JETON, manifeste(), plateformesConservees() (+3 more)

### Community 87 - "Packages Contracts Package"
Cohesion: 0.17
Nodes (11): main, name, private, scripts, build, format, lint, typecheck (+3 more)

### Community 88 - "Api Cosmetics State"
Cohesion: 0.29
Nodes (7): normalizeUuid(), verifySession(), loadState(), mutate(), State, statePath(), stateSchema

### Community 89 - "Package Json"
Cohesion: 0.18
Nodes (11): devDependencies, @biomejs/biome, esbuild, prisma, tsx, @types/cors, @types/discord-rpc, @types/express (+3 more)

### Community 90 - "Ban Check Bancheck"
Cohesion: 0.24
Nodes (8): acc, lastBody, replies, server, t, checkBan(), hwid(), permanentBan

### Community 91 - "Mod Tamper Clientmod"
Cohesion: 0.29
Nodes (8): clientMod, officiel, root, target, ensureClientMod(), findLocalClientMod(), removeOtherVersions(), runtimeDir()

### Community 96 - "Event Api"
Cohesion: 0.33
Nodes (6): eventPackDownload(), eventRouter, Meta, metaFile(), packFile(), readMeta()

### Community 97 - "Api Tsconfig Json"
Cohesion: 0.22
Nodes (8): compilerOptions, module, moduleResolution, outDir, rootDir, extends, include, ../../tsconfig.base.json

### Community 98 - "Tsconfig Json"
Cohesion: 0.22
Nodes (8): compilerOptions, module, moduleResolution, outDir, rootDir, extends, include, ../../tsconfig.base.json

### Community 99 - "Resolve Fabric Versions"
Cohesion: 0.44
Nodes (8): get(), getJson(), main(), modRoot, resolveFabricApi(), resolveLoader(), resolveYarn(), targets()

### Community 101 - "Api Mjs"
Cohesion: 0.25
Nodes (5): assetsDir, cosmeticsFile, dataDir, stateFile, UUID_UNDASHED

### Community 104 - "Package Json"
Cohesion: 0.25
Nodes (8): scripts, build, dev, format, lint, preview, tauri, typecheck

### Community 105 - "App Skinchanger"
Cohesion: 0.43
Nodes (8): SkinChanger(), apply(), onFile(), previewUsername(), releaseObjectUrl(), reset(), restoreDefault(), toBase64()

### Community 106 - "Packages Contracts Tsconfig"
Cohesion: 0.25
Nodes (7): compilerOptions, declaration, outDir, rootDir, extends, include, ../../tsconfig.base.json

### Community 107 - "Detect"
Cohesion: 0.52
Nodes (6): charge(), dossierJetable(), fauxJava(), fauxTout(), principal(), verifie()

### Community 109 - "Mod Crosshairmodule"
Cohesion: 0.29
Nodes (5): Shape, CIRCLE, CROSS, DOT, TEE

### Community 110 - "Tsconfig Json"
Cohesion: 0.29
Nodes (6): compilerOptions, jsx, noEmit, extends, include, ../../tsconfig.base.json

### Community 112 - "Tauri Capabilities Default"
Cohesion: 0.33
Nodes (5): description, identifier, permissions, $schema, windows

### Community 113 - "Mod Hud Elements"
Cohesion: 0.40
Nodes (3): Durability, POINTS, POURCENTAGE

### Community 114 - "Mod Hud Elements"
Cohesion: 0.40
Nodes (3): Orientation, HORIZONTAL, VERTICAL

## Knowledge Gaps
- **124 isolated node(s):** `cors`, `dotenv`, `express`, `pino`, `pino-http` (+119 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 954 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **135 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `HudElement` connect `Mod Hud Hudelement` to `Mod Module Hud`, `Mod Hud Elements`, `Mod Config Hudfont`, `Mod Config Hudlayout`, `Mod Hud Elements`, `Mod Hud Elements`, `Mod Hud Elements`, `Mod Hud Elements`, `Mod Menu Paranoiamenuscreen`, `Mod Net Config`, `Mod Menu Hudeditor`, `Mod Hud Elements`, `Mod Hud Elements`, `Mod Hud Elements`, `Mod Hud Elements`, `Mod Hud Elements`?**
  _High betweenness centrality (0.020) - this node is a cross-community bridge._
- **What connects `cors`, `dotenv`, `express` to the rest of the system?**
  _124 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Mod Module Hud` be split into smaller, more focused modules?**
  _Cohesion score 0.06148088746324512 - nodes in this community are weakly interconnected._
- **Why does `Module` connect `Mod Module Hud` to `Mod Hud Elements`, `Mod Config Hudlayout`, `Mod Hud Elements`, `Mod Menu Menutheme`, `Mod Module Keysetting`, `Mod Menu Paranoiamenuscreen`, `Mod Net Config`, `Mod Hud Hudelement`, `Mod Menu Hudeditor`, `Mod Menu Modulewindow`, `Mod Badgemodule Mixin`, `Mod Crosshairmodule Render`, `Mod Mixin Blockentityrenderercullingmixin`?**
  _High betweenness centrality (0.018) - this node is a cross-community bridge._
- **Should `Auth Cosmetics Skins` be split into smaller, more focused modules?**
  _Cohesion score 0.05960705960705961 - nodes in this community are weakly interconnected._
- **Why does `MenuController` connect `Mod Menu Paranoiamenuscreen` to `Mod Module Hud`, `Mod Hud Hudelement`, `Mod Menu Hudeditor`, `Mod Menu Modulewindow`, `Mod Hud Elements`, `Modern Platform Impl`, `Versions Platform Impl`, `Mod Platform Clientplatform`, `Mod Title Paranoiatitlescreen`, `Mod Paranoiaclient Platform`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **Should `App Importscreen Shared` be split into smaller, more focused modules?**
  _Cohesion score 0.06349206349206349 - nodes in this community are weakly interconnected._