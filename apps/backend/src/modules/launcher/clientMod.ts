/**
 * Mod client Paranoia : le retrouve dans les ressources du launcher, l'installe
 * dans le dossier mods de l'instance (hash vérifié) et supprime les anciennes versions.
 */
import fs from "node:fs";
import path from "node:path";
import type { ClientModArtifact } from "@paranoia/contracts";
import { downloadVerified, hashFile, safeUnlink } from "./verifiedDownload.js";


export function runtimeDir(rootPath: string): string {
  return path.join(rootPath, "runtime");
}

export async function findLocalClientMod(
  rootPath: string,
  minecraftVersion?: string,
  preferredFileName?: string,
): Promise<string | null> {
  const directory = runtimeDir(rootPath);

  try {
    if (fs.existsSync(directory)) {
      const runtimeFiles = await fs.promises.readdir(directory);
      if (preferredFileName && runtimeFiles.includes(preferredFileName)) {
        return path.join(directory, preferredFileName);
      }
      if (minecraftVersion) {
        const match = runtimeFiles.find((f) =>
          f.toLowerCase().startsWith("paranoia-client") &&
          f.toLowerCase().endsWith(".jar") &&
          !f.toLowerCase().endsWith("-sources.jar") &&
          f.endsWith(`+${minecraftVersion}.jar`)
        );
        if (match) return path.join(directory, match);
      }
      const anyJar = runtimeFiles.find((f) =>
        f.toLowerCase().startsWith("paranoia-client") &&
        f.toLowerCase().endsWith(".jar") &&
        !f.toLowerCase().endsWith("-sources.jar")
      );
      if (anyJar) return path.join(directory, anyJar);
    }
  } catch {
  }

  const candidateDirs: string[] = [];
  if (minecraftVersion) {
    candidateDirs.push(
      path.resolve(process.cwd(), "apps/client-mod/versions", minecraftVersion, "build/libs"),
      path.resolve(process.cwd(), "versions", minecraftVersion, "build/libs"),
    );
  }
  candidateDirs.push(
    path.resolve(process.cwd(), "apps/client-mod/build/libs"),
  );

  for (const cDir of candidateDirs) {
    try {
      if (fs.existsSync(cDir)) {
        const files = await fs.promises.readdir(cDir);
        const jar = files.find((f) =>
          f.toLowerCase().startsWith("paranoia-client") &&
          f.toLowerCase().endsWith(".jar") &&
          !f.toLowerCase().endsWith("-sources.jar") &&
          (!minecraftVersion || f.endsWith(`+${minecraftVersion}.jar`))
        );
        if (jar) {
          const sourcePath = path.join(cDir, jar);
          await fs.promises.mkdir(directory, { recursive: true });
          const destPath = path.join(directory, jar);
          await fs.promises.copyFile(sourcePath, destPath);
          return destPath;
        }
      }
    } catch {
    }
  }

  return null;
}

export async function ensureClientMod(
  rootPath: string,
  clientMod: ClientModArtifact | undefined,
  onProgress: (text: string, percentage: number) => void,
  minecraftVersion?: string,
): Promise<string | null> {
  const directory = runtimeDir(rootPath);
  await fs.promises.mkdir(directory, { recursive: true });

  if (clientMod) {
    const target = path.join(directory, path.basename(clientMod.fileName));
    const expected = clientMod.sha256.trim().toLowerCase();

    if (fs.existsSync(target)) {
      if ((await hashFile(target, "sha256")) === expected) {
        return target;
      }
      console.warn(`[Launcher] Client Paranoia modifie detecte, suppression: ${target}`);
      await safeUnlink(target);
    }

    try {
      onProgress(`Telechargement du client Paranoia...`, 0);
      await downloadVerified(
        clientMod.downloadUrl,
        target,
        { algorithm: "sha256", value: expected },
        (percentage) => onProgress("Telechargement du client Paranoia...", percentage),
      );

      await removeOtherVersions(directory, path.basename(target), minecraftVersion);
      return target;
    } catch (err) {
      console.warn(
        `[Launcher] Echec du telechargement distant du client Paranoia (${clientMod.downloadUrl}):`,
        err,
      );
    }
  }

  const localJar = await findLocalClientMod(rootPath, minecraftVersion, clientMod?.fileName);
  if (localJar && clientMod && (await hashFile(localJar, "sha256")) !== clientMod.sha256.trim().toLowerCase()) {
    console.warn(`[Launcher] Client Paranoia local non conforme, suppression: ${localJar}`);
    await safeUnlink(localJar);
    return null;
  }
  if (localJar) {
    console.log(`[Launcher] Client Paranoia local retenu: ${path.basename(localJar)}`);
    return localJar;
  }

  return null;
}

async function removeOtherVersions(
  directory: string,
  keep: string,
  minecraftVersion?: string,
): Promise<void> {
  let entries: string[];
  try {
    entries = await fs.promises.readdir(directory);
  } catch {
    return;
  }

  await Promise.all(
    entries
      .filter((name) => {
        if (name === keep || !/^paranoia-client.*\.jar$/i.test(name)) return false;
        if (minecraftVersion && !name.endsWith(`+${minecraftVersion}.jar`)) return false;
        return true;
      })
      .map((name) => safeUnlink(path.join(directory, name))),
  );
}
