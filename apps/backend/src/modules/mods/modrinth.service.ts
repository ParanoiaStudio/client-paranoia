/**
 * Service Modrinth : recherche, résolution de versions compatibles et de
 * dépendances, téléchargement vérifié dans l'instance et suivi de ce qui est installé.
 */
import fs from "node:fs";
import path from "node:path";
import { instanceDir } from "../launcher/paths.js";
import {
  downloadVerified,
  resolveInsideRoot,
  safeUnlink,
} from "../launcher/verifiedDownload.js";
import {
  getJarMetadata,
  loadModsMetadata,
  saveModsMetadata,
  type ModMetadata,
} from "./modrinth.metadata.js";

const MODRINTH_API =
  process.env.MODRINTH_API_BASE_URL ?? "https://api.modrinth.com/v2";

const USER_AGENT = "paranoiaSMP/paranoia-client (contact@paranoia.gg)";

export interface ModSearchHit {
  projectId: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  downloads: number;
  iconUrl: string | null;
  categories: string[];
}

export interface ModDependency {
  projectId: string | null;
  versionId: string | null;
  required: boolean;
}

export interface ModVersion {
  versionId: string;
  name: string;
  versionNumber: string;
  gameVersions: string[];
  loaders: string[];
  fileName: string;
  downloadUrl: string;
  size: number;
  sha512: string;
  datePublished: string;
  dependencies: ModDependency[];
}

export interface InstalledMod {
  fileName: string;
  name?: string | null;
  iconUrl?: string | null;
  size: number;
  installedAt: string;
  enabled: boolean;
  projectId?: string | null;
}

export interface InstallResult {
  mod: InstalledMod;
  dependencies: InstalledMod[];
}

export class ModrinthUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModrinthUnavailableError";
  }
}

export async function modrinthGet<T>(
  pathname: string,
  params: Record<string, string>,
): Promise<T> {
  const url = new URL(`${MODRINTH_API}${pathname}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new ModrinthUnavailableError(
      `Modrinth est injoignable. Verifie ta connexion internet. (${reason})`,
    );
  }

  if (!response.ok) {
    throw new ModrinthUnavailableError(
      response.status === 429
        ? "Trop de requetes vers Modrinth, reessaie dans une minute."
        : `Modrinth a repondu ${response.status}.`,
    );
  }

  return (await response.json()) as T;
}

export async function modrinthPost<T>(pathname: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${MODRINTH_API}${pathname}`, {
      method: "POST",
      headers: { "User-Agent": USER_AGENT, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new ModrinthUnavailableError(`Modrinth est injoignable. Verifie ta connexion internet. (${reason})`);
  }
  if (!response.ok) {
    throw new ModrinthUnavailableError(`Modrinth a repondu ${response.status}.`);
  }
  return (await response.json()) as T;
}

/** Version Modrinth brute → ModVersion (fichier principal) ; null sans fichier vérifiable. */
export function toModVersion(raw: any): ModVersion | null {
  const files = raw?.files ?? [];
  const file = files.find((f: any) => f.primary) ?? files[0];
  if (!raw?.id || !file?.hashes?.sha512) return null;
  return {
    versionId: raw.id,
    name: raw.name,
    versionNumber: raw.version_number,
    gameVersions: raw.game_versions ?? [],
    loaders: raw.loaders ?? [],
    fileName: file.filename,
    downloadUrl: file.url,
    size: file.size ?? 0,
    sha512: file.hashes.sha512,
    datePublished: raw.date_published,
    dependencies: (raw.dependencies ?? []).map((dep: any) => ({
      projectId: dep.project_id ?? null,
      versionId: dep.version_id ?? null,
      required: dep.dependency_type === "required",
    })),
  };
}

export type ModContentType = "mod" | "shader" | "resourcepack" | "datapack";

export type SearchProjectType = ModContentType | "modpack";

export async function searchMods(opts: {
  query: string;
  gameVersion?: string | undefined;
  loader?: string | undefined;
  limit: number;
  offset?: number;
  projectType?: SearchProjectType | undefined;
}): Promise<{ hits: ModSearchHit[]; total: number }> {
  const pType = opts.projectType ?? "mod";
  const facets: string[][] = [[`project_type:${pType}`]];
  if (pType === "mod" && opts.loader) {
    facets.push([`categories:${opts.loader}`]);
  }
  if (opts.gameVersion) {
    facets.push([`versions:${opts.gameVersion}`]);
  }

  const data = await modrinthGet<{
    hits: Array<Record<string, any>>;
    total_hits: number;
  }>("/search", {
    query: opts.query,
    facets: JSON.stringify(facets),
    limit: String(opts.limit),
    offset: String(opts.offset ?? 0),
    index: "relevance",
  });

  return {
    total: data.total_hits ?? 0,
    hits: (data.hits ?? []).map((hit) => ({
      projectId: hit.project_id,
      slug: hit.slug,
      title: hit.title,
      description: hit.description,
      author: hit.author,
      downloads: hit.downloads ?? 0,
      iconUrl: hit.icon_url ?? null,
      categories: hit.categories ?? [],
    })),
  };
}

export async function listProjectVersions(
  projectId: string,
  opts: { gameVersion?: string | undefined; loader?: string | undefined },
): Promise<ModVersion[]> {
  const params: Record<string, string> = {};
  if (opts.loader) {
    params.loaders = JSON.stringify([opts.loader]);
  }
  if (opts.gameVersion) {
    params.game_versions = JSON.stringify([opts.gameVersion]);
  }

  const data = await modrinthGet<Array<Record<string, any>>>(
    `/project/${encodeURIComponent(projectId)}/version`,
    params,
  );

  return (data ?? [])
    .slice()
    .sort(
      (a, b) =>
        Date.parse(b.date_published ?? 0) - Date.parse(a.date_published ?? 0),
    )
    .map((version) => {
      const files = version.files ?? [];
      const file = files.find((f: any) => f.primary) ?? files[0];
      if (!file?.hashes?.sha512) {
        return null;
      }

      return {
        versionId: version.id,
        name: version.name,
        versionNumber: version.version_number,
        gameVersions: version.game_versions ?? [],
        loaders: version.loaders ?? [],
        fileName: file.filename,
        downloadUrl: file.url,
        size: file.size ?? 0,
        sha512: file.hashes.sha512,
        datePublished: version.date_published,
        dependencies: (version.dependencies ?? []).map((dep: any) => ({
          projectId: dep.project_id ?? null,
          versionId: dep.version_id ?? null,
          required: dep.dependency_type === "required",
        })),
      } satisfies ModVersion;
    })
    .filter((v): v is ModVersion => v !== null);
}

function contentDir(profileId: string, type: ModContentType = "mod"): string {
  switch (type) {
    case "shader":
      return path.join(instanceDir(profileId), "shaderpacks");
    case "resourcepack":
      return path.join(instanceDir(profileId), "resourcepacks");
    case "datapack":
      return path.join(instanceDir(profileId), "datapacks");
    default:
      return path.join(instanceDir(profileId), "mods");
  }
}

export async function downloadVersion(
  profileId: string,
  version: ModVersion,
  type: ModContentType = "mod",
): Promise<InstalledMod> {
  const dir = contentDir(profileId, type);
  await fs.promises.mkdir(dir, { recursive: true });

  const target = resolveInsideRoot(dir, path.basename(version.fileName));

  await downloadVerified(version.downloadUrl, target, {
    algorithm: "sha512",
    value: version.sha512,
  });

  const stats = await fs.promises.stat(target);
  return {
    fileName: path.basename(target),
    name: null,
    iconUrl: null,
    size: stats.size,
    installedAt: new Date().toISOString(),
    enabled: true,
  };
}

async function resolveDependencyVersion(
  dependency: ModDependency,
  context: { gameVersion?: string | undefined; loader?: string | undefined },
): Promise<ModVersion | null> {
  if (!dependency.projectId) {
    return null;
  }

  if (dependency.versionId) {
    try {
      const raw = await modrinthGet<any>(
        `/version/${encodeURIComponent(dependency.versionId)}`,
        {},
      );
      if (raw && raw.id) {
        const files = raw.files ?? [];
        const file = files.find((f: any) => f.primary) ?? files[0];
        if (file?.hashes?.sha512) {
          return {
            versionId: raw.id,
            name: raw.name,
            versionNumber: raw.version_number,
            gameVersions: raw.game_versions ?? [],
            loaders: raw.loaders ?? [],
            fileName: file.filename,
            downloadUrl: file.url,
            size: file.size ?? 0,
            sha512: file.hashes.sha512,
            datePublished: raw.date_published,
            dependencies: (raw.dependencies ?? []).map((dep: any) => ({
              projectId: dep.project_id ?? null,
              versionId: dep.version_id ?? null,
              required: dep.dependency_type === "required",
            })),
          };
        }
      }
    } catch {}
  }

  let versions = await listProjectVersions(dependency.projectId, context).catch(
    () => [],
  );

  if (versions.length === 0 && context.loader) {
    versions = await listProjectVersions(dependency.projectId, {
      loader: context.loader,
    }).catch(() => []);
  }

  if (versions.length === 0) {
    versions = await listProjectVersions(dependency.projectId, {}).catch(
      () => [],
    );
  }

  return versions[0] ?? null;
}

export async function installMod(opts: {
  profileId: string;
  projectId: string;
  versionId: string;
  gameVersion?: string | undefined;
  loader?: string | undefined;
  projectType?: ModContentType | undefined;
}): Promise<InstallResult> {
  const type = opts.projectType ?? "mod";
  let version: ModVersion | null = null;

  try {
    const raw = await modrinthGet<any>(
      `/version/${encodeURIComponent(opts.versionId)}`,
      {},
    );
    if (raw && raw.id) {
      const files = raw.files ?? [];
      const file = files.find((f: any) => f.primary) ?? files[0];
      if (file?.hashes?.sha512) {
        version = {
          versionId: raw.id,
          name: raw.name,
          versionNumber: raw.version_number,
          gameVersions: raw.game_versions ?? [],
          loaders: raw.loaders ?? [],
          fileName: file.filename,
          downloadUrl: file.url,
          size: file.size ?? 0,
          sha512: file.hashes.sha512,
          datePublished: raw.date_published,
          dependencies: (raw.dependencies ?? []).map((dep: any) => ({
            projectId: dep.project_id ?? null,
            versionId: dep.version_id ?? null,
            required: dep.dependency_type === "required",
          })),
        };
      }
    }
  } catch {}

  if (!version) {
    const versions = await listProjectVersions(opts.projectId, {});
    version = versions.find((v) => v.versionId === opts.versionId) ?? null;
  }

  if (!version) {
    throw new Error("Version introuvable sur Modrinth");
  }

  const context = { gameVersion: opts.gameVersion, loader: opts.loader };
  const mod = await downloadVersion(opts.profileId, version, type);

  const metadata = await loadModsMetadata(opts.profileId, type);
  const project = await modrinthGet<any>(
    `/project/${encodeURIComponent(opts.projectId)}`,
    {},
  ).catch(() => null);

  if (project) {
    const entry: ModMetadata = {
      name: project.title,
      iconUrl: project.icon_url,
      projectId: opts.projectId,
    };
    metadata[mod.fileName] = entry;
    mod.name = project.title ?? null;
    mod.iconUrl = project.icon_url ?? null;
    mod.projectId = opts.projectId;
  }

  const installed: InstalledMod[] = [];

  if (type === "mod") {
    const seen = new Set<string>([opts.projectId]);
    const queue: ModDependency[] = version.dependencies.filter((d) => d.required);

    while (queue.length > 0) {
      const dependency = queue.shift()!;
      if (!dependency.projectId || seen.has(dependency.projectId)) {
        continue;
      }
      seen.add(dependency.projectId);

      try {
        const resolved = await resolveDependencyVersion(dependency, context);
        if (!resolved) continue;

        const installedDep = await downloadVersion(opts.profileId, resolved, "mod");
        if (dependency.projectId) {
          const depProj = await modrinthGet<any>(
            `/project/${encodeURIComponent(dependency.projectId)}`,
            {},
          ).catch(() => null);
          if (depProj) {
            const entry: ModMetadata = {
              name: depProj.title,
              iconUrl: depProj.icon_url,
              projectId: dependency.projectId,
            };
            metadata[installedDep.fileName] = entry;
            installedDep.name = depProj.title ?? null;
            installedDep.iconUrl = depProj.icon_url ?? null;
            installedDep.projectId = dependency.projectId;
          }
        }

        installed.push(installedDep);
        queue.push(...resolved.dependencies.filter((d) => d.required));
      } catch (err) {
        console.warn(
          `[mods] dependance ${dependency.projectId} non installee:`,
          err instanceof Error ? err.message : err,
        );
      }
    }
  }

  await saveModsMetadata(opts.profileId, metadata, type);

  return { mod, dependencies: installed };
}

export async function listInstalledMods(
  profileId: string,
  type: ModContentType = "mod",
): Promise<InstalledMod[]> {
  const dir = contentDir(profileId, type);
  if (!fs.existsSync(dir)) {
    return [];
  }

  const metadata = await loadModsMetadata(profileId, type);
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  const mods: InstalledMod[] = [];

  const isValidFile = (name: string) => {
    if (type === "mod") {
      return name.endsWith(".jar") || name.endsWith(".jar.disabled");
    }
    return (
      name.endsWith(".zip") ||
      name.endsWith(".zip.disabled") ||
      name.endsWith(".jar") ||
      name.endsWith(".jar.disabled")
    );
  };

  for (const entry of entries) {
    if (!entry.isFile() || !isValidFile(entry.name)) {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    const stats = await fs.promises.stat(fullPath);
    const baseName = entry.name.replace(/\.disabled$/, "");
    const meta = metadata[entry.name] ?? metadata[baseName] ?? getJarMetadata(fullPath, stats.mtimeMs);

    mods.push({
      fileName: entry.name,
      name: meta?.name ?? null,
      iconUrl: meta?.iconUrl ?? null,
      size: stats.size,
      installedAt: stats.mtime.toISOString(),
      enabled: !entry.name.endsWith(".disabled"),
      projectId: meta?.projectId ?? null,
    });
  }

  return mods.sort((a, b) => (a.name || a.fileName).localeCompare(b.name || b.fileName));
}

export class ModToggleConflictError extends Error {
  constructor(fileName: string) {
    super(`${fileName} existe déjà : supprime l'un des deux fichiers.`);
  }
}

export async function toggleMod(
  profileId: string,
  fileName: string,
  type: ModContentType = "mod",
): Promise<InstalledMod | null> {
  const dir = contentDir(profileId, type);
  const cleanName = path.basename(fileName);
  const source = resolveInsideRoot(dir, cleanName);

  if (!fs.existsSync(source)) {
    return null;
  }

  const isCurrentlyDisabled = cleanName.endsWith(".disabled");
  const newName = isCurrentlyDisabled
    ? cleanName.replace(/\.disabled$/, "")
    : `${cleanName}.disabled`;
  const target = resolveInsideRoot(dir, newName);
  // rename écraserait sans prévenir l'autre fichier.
  if (fs.existsSync(target)) throw new ModToggleConflictError(newName);

  await fs.promises.rename(source, target);

  const metadata = await loadModsMetadata(profileId, type);
  if (metadata[cleanName]) {
    metadata[newName] = metadata[cleanName];
    delete metadata[cleanName];
    await saveModsMetadata(profileId, metadata, type);
  }

  const stats = await fs.promises.stat(target);
  const meta = metadata[newName] ?? getJarMetadata(target, stats.mtimeMs);

  return {
    fileName: newName,
    name: meta?.name ?? null,
    iconUrl: meta?.iconUrl ?? null,
    size: stats.size,
    installedAt: stats.mtime.toISOString(),
    enabled: !newName.endsWith(".disabled"),
  };
}

export async function removeMod(
  profileId: string,
  fileName: string,
  type: ModContentType = "mod",
): Promise<boolean> {
  const dir = contentDir(profileId, type);
  const target = resolveInsideRoot(dir, path.basename(fileName));

  if (!fs.existsSync(target)) {
    return false;
  }

  await safeUnlink(target);
  const metadata = await loadModsMetadata(profileId, type);
  if (metadata[path.basename(fileName)]) {
    delete metadata[path.basename(fileName)];
    await saveModsMetadata(profileId, metadata, type);
  }
  return true;
}

export async function getProject(projectId: string): Promise<any> {
  return modrinthGet<any>(`/project/${encodeURIComponent(projectId)}`, {});
}
