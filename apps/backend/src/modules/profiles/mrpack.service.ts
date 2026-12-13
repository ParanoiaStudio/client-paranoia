/**
 * Import d'un .mrpack : lit l'index, télécharge les fichiers listés et
 * copie les surcharges en refusant les chemins qui sortent de l'instance.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve, sep } from "node:path";
import AdmZip from "adm-zip";
import { downloadVerified } from "../launcher/verifiedDownload.js";
import { createProfile } from "./profiles.store.js";
import { ensureInstanceLayout, instanceDir } from "../launcher/paths.js";
import { ensureFabricApi, findInstalledFabricApi } from "../launcher/fabricApi.js";
import { logger } from "../../logger.js";

function insideInstance(root: string, relative: string): string | null {
  const base = resolve(root);
  const target = resolve(base, relative);
  return target.startsWith(base + sep) ? target : null;
}

export async function importMrPack(archivePath: string) {
  if (!existsSync(archivePath)) {
    throw new Error("Archive introuvable: " + archivePath);
  }

  const zip = new AdmZip(archivePath);
  const zipEntries = zip.getEntries();
  
  const indexEntry = zipEntries.find(e => e.entryName === "modrinth.index.json");
  if (!indexEntry) {
    throw new Error("L'archive n'est pas un fichier .mrpack valide (modrinth.index.json introuvable).");
  }

  const indexData = JSON.parse(indexEntry.getData().toString("utf8"));
  
  const minecraftVersion = indexData.dependencies?.minecraft;
  if (!minecraftVersion) {
    throw new Error("Version de Minecraft introuvable dans le .mrpack.");
  }

  const fabricVersion = indexData.dependencies?.["fabric-loader"];
  const profileType = fabricVersion ? "fabric" : "vanilla";
  
  const profile = createProfile({
    name: indexData.name || "Import Modrinth",
    minecraftVersion: minecraftVersion,
    profileTypeId: profileType,
    graphicsModeId: "fancy",
    ramMb: 0,
    resolution: "",
  });
  
  await ensureInstanceLayout(profile.id);
  const instDir = instanceDir(profile.id);

  const failed: string[] = [];
  for (const file of Array.isArray(indexData.files) ? indexData.files : []) {
    const url = file.downloads?.[0];
    if (!url || file.env?.client === "unsupported") continue;
    const targetPath = insideInstance(instDir, file.path);
    if (!targetPath) {
      logger.warn(`Chemin suspect ignore dans le mrpack: ${file.path}`);
      continue;
    }
    const digest = file.hashes?.sha512
      ? { algorithm: "sha512" as const, value: file.hashes.sha512 }
      : { algorithm: "sha1" as const, value: String(file.hashes?.sha1 ?? "") };
    try {
      // un second essai absorbe une coupure passagère du CDN
      await downloadVerified(url, targetPath, digest).catch(() => downloadVerified(url, targetPath, digest));
    } catch (err) {
      logger.warn({ err }, `Echec du telechargement de ${url}`);
      failed.push(basename(targetPath));
    }
  }

  // client-overrides passe après : il a le dernier mot sur overrides.
  for (const prefix of ["overrides/", "client-overrides/"]) {
    for (const entry of zipEntries) {
      if (!entry.entryName.startsWith(prefix) || entry.isDirectory) continue;
      const targetPath = insideInstance(instDir, entry.entryName.substring(prefix.length));
      if (!targetPath) {
        logger.warn(`Chemin suspect ignore dans les overrides: ${entry.entryName}`);
        continue;
      }
      mkdirSync(dirname(targetPath), { recursive: true });
      writeFileSync(targetPath, entry.getData());
    }
  }

  // La version livrée par le pack reste : ensureFabricApi la remplacerait par la plus récente.
  if (fabricVersion && !findInstalledFabricApi(instDir)) {
    void ensureFabricApi(instDir, minecraftVersion, () => {}).catch(e => console.warn(e));
  }

  const warnings = failed.length
    ? [`${failed.length} fichier(s) non telecharge(s), le modpack est incomplet : ${failed.join(", ")}`]
    : [];
  return { profile, warnings };
}
