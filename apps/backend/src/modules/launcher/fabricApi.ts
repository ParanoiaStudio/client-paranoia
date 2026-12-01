/**
 * Installe Fabric API dans l'instance (version adaptée à Minecraft) et
 * nettoie les versions précédentes.
 */
import fs from "node:fs";
import path from "node:path";
import { listProjectVersions } from "../mods/modrinth.service.js";
import { downloadVerified, hashFile, safeUnlink } from "./verifiedDownload.js";


const FABRIC_API_PROJECT = "fabric-api";

export function findInstalledFabricApi(gameDir: string): string | null {
  const modsDir = path.join(gameDir, "mods");

  let entries: string[];
  try {
    entries = fs.readdirSync(modsDir);
  } catch {
    return null;
  }

  const found = entries.find((name) => /^fabric-api-.*\.jar$/i.test(name));
  return found ? path.join(modsDir, found) : null;
}

export async function ensureFabricApi(
  gameDir: string,
  minecraftVersion: string,
  onProgress: (text: string, percentage: number) => void,
): Promise<string | null> {
  const modsDir = path.join(gameDir, "mods");
  await fs.promises.mkdir(modsDir, { recursive: true });

  onProgress("Recherche de Fabric API...", 0);

  let versions;
  try {
    versions = await listProjectVersions(FABRIC_API_PROJECT, {
      gameVersion: minecraftVersion,
      loader: "fabric",
    });
  } catch (err) {
    const installed = findInstalledFabricApi(gameDir);
    if (installed) {
      onProgress("Fabric API deja installe", 100);
      return installed;
    }
    throw err;
  }

  const latest = versions[0];
  if (!latest) {
    return findInstalledFabricApi(gameDir);
  }

  const target = path.join(modsDir, path.basename(latest.fileName));
  const expected = latest.sha512.trim().toLowerCase();

  if (fs.existsSync(target)) {
    if ((await hashFile(target, "sha512")) === expected) {
      onProgress("Fabric API deja installe", 100);
      return target;
    }
    await safeUnlink(target);
  }

  try {
    await downloadVerified(
      latest.downloadUrl,
      target,
      { algorithm: "sha512", value: expected },
      (percentage) => onProgress("Telechargement de Fabric API...", percentage),
    );
  } catch (err) {
    const installed = findInstalledFabricApi(gameDir);
    if (installed) {
      return installed;
    }
    throw err;
  }

  await removeOtherVersions(modsDir, path.basename(target));
  return target;
}

async function removeOtherVersions(modsDir: string, keep: string): Promise<void> {
  let entries: string[];
  try {
    entries = await fs.promises.readdir(modsDir);
  } catch {
    return;
  }

  await Promise.all(
    entries
      .filter((name) => name !== keep && /^fabric-api-.*\.jar$/i.test(name))
      .map((name) => safeUnlink(path.join(modsDir, name))),
  );
}
