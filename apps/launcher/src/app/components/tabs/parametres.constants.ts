/**
 * Constantes de l'onglet Paramètres : sections, préréglages de RAM et de
 * résolution, versions de Java gérables par le launcher.
 */
export type SettingsSection =
  | "java"
  | "ram"
  | "window"
  | "behavior"
  | "language"
  | "import"
  | "all";

export type RAMPreset = {
  label: string;
  min: number;
  max: number;
  description: string;
};

export const RAM_PRESETS: RAMPreset[] = [
  { label: "Léger", min: 2, max: 4, description: "Configuration standard (Vanilla / OptiFine)" },
  { label: "Modpacks", min: 3, max: 6, description: "Recommandé pour la majorité des mods" },
  { label: "Performance", min: 4, max: 8, description: "Packs volumineux et shaders actifs" },
  { label: "Haute capacité", min: 6, max: 12, description: "Gros modpacks techniques" },
];

export const RESOLUTION_PRESETS = [
  { label: "720p HD", width: 1280, height: 720 },
  { label: "900p HD+", width: 1600, height: 900 },
  { label: "1080p FHD", width: 1920, height: 1080 },
];

export type ManagedJavaTarget = {
  major: number;
  title: string;
  versionName: string;
  description: string;
  tag: string;
};

export const MANAGED_JAVA_TARGETS: ManagedJavaTarget[] = [
  { major: 8, title: "Java 8", versionName: "Temurin OpenJDK 8", description: "Requis pour Minecraft 1.16.5 et toutes les versions antérieures (1.12.2, 1.8.9, 1.7.10...)", tag: "Anciennes versions" },
  { major: 17, title: "Java 17", versionName: "Temurin OpenJDK 17", description: "Requis pour Minecraft 1.17 jusqu'à 1.20.4", tag: "Versions intermédiaires" },
  { major: 21, title: "Java 21", versionName: "Temurin OpenJDK 21", description: "Requis pour Minecraft 1.20.5+ et les versions récentes (1.21+)", tag: "Versions récentes" },
  { major: 25, title: "Java 25", versionName: "Adoptium OpenJDK 25", description: "Dernière version OpenJDK pour performances expérimentales", tag: "Moderne & Expérimental" },
];