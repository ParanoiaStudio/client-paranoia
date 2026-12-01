/**
 * Versions Minecraft proposées à la création d'une instance, tirées du
 * manifeste Mojang avec cache mémoire + disque et repli hors ligne.
 */
import fs from "node:fs";
import path from "node:path";
import { paranoiaDataDir } from "../launcher/paths.js";

const VERSION_MANIFEST_URL =
  process.env.MINECRAFT_VERSION_MANIFEST_URL ??
  "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

const CACHE_TTL_MS = 60 * 60 * 1000;

interface ManifestVersion {
  id: string;
  type: string;
  releaseTime: string;
}

interface Manifest {
  latest?: { release?: string; snapshot?: string };
  versions?: ManifestVersion[];
}

interface Catalogue {
  releases: string[];
  snapshot: string | null;
  types: Map<string, string>;
}

let cache: { catalogue: Catalogue; fetchedAt: number } | null = null;

const CACHE_FILE = () => path.join(paranoiaDataDir(), "minecraft-versions.json");

function readDiskCache(): { versions: string[]; snapshot: string | null } | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(CACHE_FILE(), "utf-8"));
    if (!Array.isArray(parsed?.versions) || parsed.versions.length === 0) {
      return null;
    }
    return {
      versions: parsed.versions as string[],
      snapshot: typeof parsed.snapshot === "string" ? parsed.snapshot : null,
    };
  } catch {
    return null;
  }
}

function writeDiskCache(versions: string[], snapshot: string | null): void {
  try {
    const file = CACHE_FILE();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      JSON.stringify({ versions, snapshot, updatedAt: new Date().toISOString() }),
      "utf-8",
    );
  } catch (err) {
    console.warn("[catalog] cache des versions non ecrit:", err);
  }
}

function derniereSnapshot(data: Manifest, types: Map<string, string>): string | null {
  const annoncee = data.latest?.snapshot;
  if (!annoncee || annoncee === data.latest?.release) {
    return null;
  }
  return types.get(annoncee) === "snapshot" ? annoncee : null;
}

async function fetchCatalogue(): Promise<Catalogue> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return cache.catalogue;
  }

  const response = await fetch(VERSION_MANIFEST_URL, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`manifeste Mojang indisponible (${response.status})`);
  }

  const data = (await response.json()) as Manifest;
  const toutes = data.versions ?? [];

  const types = new Map(toutes.map((version) => [version.id, version.type]));

  const releases = toutes
    .filter((version) => version.type === "release")
    .sort((a, b) => Date.parse(b.releaseTime) - Date.parse(a.releaseTime))
    .map((version) => version.id);

  if (releases.length === 0) {
    throw new Error("manifeste Mojang vide");
  }

  const catalogue: Catalogue = {
    releases,
    snapshot: derniereSnapshot(data, types),
    types,
  };

  cache = { catalogue, fetchedAt: Date.now() };
  writeDiskCache(catalogue.releases, catalogue.snapshot);
  return catalogue;
}

export async function fetchMinecraftReleases(): Promise<string[]> {
  return (await fetchCatalogue()).releases;
}

export async function minecraftReleasesOrFallback(
  fallback: string[],
): Promise<string[]> {
  try {
    return await fetchMinecraftReleases();
  } catch (err) {
    console.warn(
      "[catalog] liste des versions Mojang indisponible:",
      err instanceof Error ? err.message : err,
    );

    return readDiskCache()?.versions ?? fallback;
  }
}

export async function latestSnapshotOrNull(): Promise<string | null> {
  try {
    return (await fetchCatalogue()).snapshot;
  } catch (err) {
    console.warn(
      "[catalog] derniere snapshot indisponible:",
      err instanceof Error ? err.message : err,
    );
    return readDiskCache()?.snapshot ?? null;
  }
}

export async  function minecraftVersionType(minecraftVersion: string): Promise<string> {
  if (cache) return cache.catalogue.types.get(minecraftVersion) ?? "release";

  const disque= readDiskCache();
  if (disque) {
    void fetchCatalogue().catch(() => {});
    return disque.snapshot === minecraftVersion ? "snapshot" : "release";
  }

  try {
    return (await fetchCatalogue()).types.get(minecraftVersion) ?? "release";
  } catch {
    return "release"
  }
}
