/**
 * Installation d'un modpack Modrinth (.mrpack) dans un profil.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { downloadVerified } from "../launcher/verifiedDownload.js";
import { importArchive, type ArchiveImportResult } from "../profiles/archive.importer.js";
import { updateProfile } from "../profiles/profiles.store.js";
import { listProjectVersions } from "./modrinth.service.js";

export class ModpackError extends Error {}

export async function installModpack(opts: {
  projectId: string;
  versionId?: string | undefined;
  gameVersion?: string | undefined;
  name?: string | undefined;
}): Promise<ArchiveImportResult> {
  let versions = await listProjectVersions(opts.projectId, {
    gameVersion: opts.gameVersion,
    loader: undefined,
  });
  if (versions.length === 0 && opts.gameVersion) {
    versions = await listProjectVersions(opts.projectId, { loader: undefined, gameVersion: undefined });
  }

  const version = opts.versionId
    ? versions.find((v) => v.versionId === opts.versionId)
    : versions[0];
  if (!version) {
    throw new ModpackError("Aucune version telechargeable pour ce modpack.");
  }
  if (!version.fileName.toLowerCase().endsWith(".mrpack")) {
    throw new ModpackError("Ce modpack n'est pas distribue au format .mrpack.");
  }

  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "paranoia-modpack-"));
  try {
    const target = path.join(dir, path.basename(version.fileName));
    await downloadVerified(version.downloadUrl, target, {
      algorithm: "sha512",
      value: version.sha512,
    });
    const result = await importArchive(target);
    if (opts.name) {
      const renamed = updateProfile(result.profile.id, { name: opts.name });
      if (renamed) return { ...result, profile: renamed };
    }
    return result;
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
}
