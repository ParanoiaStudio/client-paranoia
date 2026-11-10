/**
 * Réglages du launcher (RAM, Java, fenêtre, langue…) validés par zod et
 * persistés en JSON ; remplace les anciennes valeurs par défaut.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { paranoiaDataDir } from "../launcher/paths.js";

const DEFAUTS_HISTORIQUES = [
  "-XX:+UseG1GC",

  [
    "-XX:+UseG1GC",
    "-XX:+ParallelRefProcEnabled",
    "-XX:+DisableExplicitGC",
    "-XX:+PerfDisableSharedMem",
    "-XX:MaxGCPauseMillis=50",
    "-XX:G1HeapRegionSize=8M",
  ].join(" "),
];

export function estUnAncienDefaut(valeur: string): boolean {
  const normalise = (texte: string) => texte.trim().split(/\s+/).join(" ");
  const cible = normalise(valeur);
  return DEFAUTS_HISTORIQUES.some((ancien) => normalise(ancien) === cible);
}

export const settingsSchema = z.object({
  ramMinMb: z.number().int().min(512).max(65536).default(2048),
  ramMaxMb: z.number().int().min(512).max(65536).default(4096),
  javaPath: z.string().max(512).default(""),
  jvmArgs: z.string().max(1024).default(""),
  width: z.number().int().min(320).max(7680).default(1280),
  height: z.number().int().min(240).max(4320).default(720),
  fullscreen: z.boolean().default(false),
  keepLauncherOpen: z.boolean().default(false),
  autoConnect: z.boolean().default(true),
  language: z.enum(["fr", "en"]).default("fr"),
});

export type LauncherSettings = z.infer<typeof settingsSchema>;

const DB_PATH = join(paranoiaDataDir(), "settings.json");

export function readSettings(): LauncherSettings {
  try {
    const raw = JSON.parse(readFileSync(DB_PATH, "utf-8"));
    const settings = settingsSchema.parse(raw);

    if (estUnAncienDefaut(settings.jvmArgs)) {
      settings.jvmArgs = "";
    }

    return settings;
  } catch {
    return settingsSchema.parse({});
  }
}

export function writeSettings(input: unknown): LauncherSettings {
  const settings = settingsSchema.parse(input);

  if (settings.ramMaxMb < settings.ramMinMb) {
    settings.ramMaxMb = settings.ramMinMb;
  }

  const dir = dirname(DB_PATH);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(DB_PATH, JSON.stringify(settings, null, 2), "utf-8");

  return settings;
}
