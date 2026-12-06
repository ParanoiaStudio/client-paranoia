/**
 * Client du backend pour le catalogue Modrinth et les contenus installés.
 */
import type { LauncherProfile } from "@paranoia/contracts";

import { apiRequest } from "./http";

export type ContentType = "mod" | "shader" | "resourcepack" | "datapack";

export type CatalogKind = ContentType | "modpack";

export type ModSearchHit = {
  projectId: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  downloads: number;
  iconUrl: string | null;
  categories: string[];
};

export type ModVersion = {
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
};

export type InstalledMod = {
  fileName: string;
  name?: string | null;
  iconUrl?: string | null;
  size: number;
  installedAt: string;
  enabled: boolean;
  projectId?: string | null;
};

export async function searchMods(opts: {
  query: string;
  gameVersion?: string | undefined;
  loader?: string | undefined;
  projectType?: CatalogKind | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
}): Promise<{ hits: ModSearchHit[]; total: number }> {
  const params = new URLSearchParams({ query: opts.query });
  if (opts.gameVersion) params.set("gameVersion", opts.gameVersion);
  if (opts.loader) params.set("loader", opts.loader);
  if (opts.projectType) params.set("projectType", opts.projectType);
  if (opts.limit) params.set("limit", String(opts.limit));
  if (opts.offset) params.set("offset", String(opts.offset));

  return apiRequest(`/v1/mods/search?${params.toString()}`);
}

export type ModProject = {
  id: string;
  slug: string;
  title: string;
  description: string;
  body?: string;
  gallery?: { url: string; featured?: boolean; title?: string; description?: string }[];
  icon_url?: string | null;
  downloads: number;
  author?: string;
  categories?: string[];
  client_side?: string;
  server_side?: string;
  source_url?: string | null;
  issues_url?: string | null;
  wiki_url?: string | null;
  discord_url?: string | null;
  donation_urls?: { id?: string; platform?: string; url: string }[];
  license?: { id?: string; name?: string; url?: string | null } | null;
  published?: string;
  updated?: string;
};

export async function getProject(projectId: string): Promise<ModProject> {
  return apiRequest(`/v1/mods/projects/${encodeURIComponent(projectId)}`);
}

export async function listProjectVersions(
  projectId: string,
  opts: { gameVersion?: string | undefined; loader?: string | undefined } = {},
): Promise<ModVersion[]> {
  const params = new URLSearchParams();
  if (opts.gameVersion) params.set("gameVersion", opts.gameVersion);
  if (opts.loader) params.set("loader", opts.loader);

  return apiRequest(
    `/v1/mods/projects/${encodeURIComponent(projectId)}/versions?${params.toString()}`,
  );
}

export type InstallResult = {
  mod: InstalledMod;
  dependencies: InstalledMod[];
};

export async function installMod(input: {
  profileId: string;
  projectId: string;
  versionId: string;
  gameVersion?: string | undefined;
  loader?: string | undefined;
  projectType?: ContentType | undefined;
}): Promise<InstallResult> {
  return apiRequest("/v1/mods/install", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function listInstalledMods(
  profileId: string,
  type: ContentType = "mod",
): Promise<InstalledMod[]> {
  return apiRequest(
    `/v1/mods/installed/${encodeURIComponent(profileId)}?type=${encodeURIComponent(type)}`,
  );
}

export async function toggleMod(
  profileId: string,
  fileName: string,
  type: ContentType = "mod",
): Promise<InstalledMod> {
  return apiRequest(
    `/v1/mods/installed/${encodeURIComponent(profileId)}/${encodeURIComponent(fileName)}/toggle`,
    {
      method: "POST",
      body: JSON.stringify({ type }),
    },
  );
}

export async function removeMod(
  profileId: string,
  fileName: string,
  type: ContentType = "mod",
): Promise<void> {
  await apiRequest<void>(
    `/v1/mods/installed/${encodeURIComponent(profileId)}/${encodeURIComponent(fileName)}?type=${encodeURIComponent(type)}`,
    { method: "DELETE" },
  );
}

export async function installModpack(input: {
  projectId: string;
  versionId?: string | undefined;
  name?: string | undefined;
}): Promise<LauncherProfile & { warnings?: string[] }> {
  return apiRequest("/v1/mods/modpacks/install", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export type ModConflictAction =
  | { type: "disable"; file: string }
  | { type: "install"; versionId: string };

export type ModConflictOption = { id: string; label: string; actions: ModConflictAction[] };

export type ModConflictIssue = {
  id: string;
  kind:
    | "duplicate"
    | "wrong_minecraft"
    | "wrong_loader"
    | "missing_dependency"
    | "wrong_dependency_version"
    | "incompatible";
  blocking: boolean;
  title: string;
  explanation: string;
  files: string[];
  options: ModConflictOption[];
  recommended: string | null;
};

export type ModConflictReport = {
  minecraftVersion: string;
  loaderVersion: string | null;
  modCount: number;
  issues: ModConflictIssue[];
};

export async function getModConflicts(profileId: string): Promise<ModConflictReport> {
  return apiRequest(`/v1/mods/conflicts/${encodeURIComponent(profileId)}`);
}

export async function fixModConflicts(
  profileId: string,
  groups: { label: string; actions: ModConflictAction[] }[],
): Promise<{ applied: number; failed: { label: string; error: string }[] }> {
  return apiRequest(`/v1/mods/conflicts/${encodeURIComponent(profileId)}/fix`, {
    method: "POST",
    body: JSON.stringify({ groups }),
  });
}
