/**
 * Chemins des données : dossier Paranoia par OS, dossier d'une instance
 * et création de son arborescence (mods, shaders, saves…).
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";


export function paranoiaDataDir(): string {
  const home = os.homedir();

  switch (process.platform) {
    case "win32":
      return path.join(
        process.env.APPDATA ?? path.join(home, "AppData", "Roaming"),
        ".paranoia-client",
      );
    case "darwin":
      return path.join(home, "Library", "Application Support", "paranoia-client");
    default:
      return path.join(
        process.env.XDG_DATA_HOME ?? path.join(home, ".local", "share"),
        "paranoia-client",
      );
  }
}

export function instanceDir(profileId: string): string {
  if (!/^[A-Za-z0-9._-]+$/.test(profileId)) {
    throw new Error(`Identifiant de profil invalide: ${profileId}`);
  }

  return path.join(paranoiaDataDir(), "instances", profileId);
}

export const INSTANCE_SUBFOLDERS = [
  "mods",
  "resourcepacks",
  "shaderpacks",
  "config",
  "saves",
  "screenshots",
] as const;

export async function ensureInstanceLayout(profileId: string): Promise<string> {
  const dir = instanceDir(profileId);
  await fs.mkdir(dir, { recursive: true });
  await Promise.all(
    INSTANCE_SUBFOLDERS.map((name) =>
      fs.mkdir(path.join(dir, name), { recursive: true }),
    ),
  );
  return dir;
}

export function vanillaMinecraftDir(): string {
  const home = os.homedir();

  switch (process.platform) {
    case "win32":
      return path.join(
        process.env.APPDATA ?? path.join(home, "AppData", "Roaming"),
        ".minecraft",
      );
    case "darwin":
      return path.join(home, "Library", "Application Support", "minecraft");
    default:
      return path.join(home, ".minecraft");
  }
}
