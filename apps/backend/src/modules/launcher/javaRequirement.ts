/**
 * Version majeure de Java requise par une version de Minecraft : lue dans
 * les métadonnées Mojang (manifeste mis en cache 1 h), avec repli par déduction si Mojang est injoignable.
 */
const VERSION_MANIFEST_URL =
  process.env.MINECRAFT_VERSION_MANIFEST_URL ??
  "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

const cache = new Map<string, number>();

// Manifeste partage: evite de le retelecharger (~500 Ko) pour chaque version demandee.
let manifestCache: { at: number; data: Promise<{ versions?: Array<{ id: string; url: string }> }> } | null = null;

function getManifest() {
  if (!manifestCache || Date.now() - manifestCache.at > 3_600_000) {
    const data = fetch(VERSION_MANIFEST_URL, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    }).then((r) => {
      if (!r.ok) throw new Error(`manifeste Mojang: ${r.status}`);
      return r.json() as Promise<{ versions?: Array<{ id: string; url: string }> }>;
    });
    data.catch(() => { manifestCache = null; });
    manifestCache = { at: Date.now(), data };
  }
  return manifestCache.data;
}

function guessFromVersion(minecraftVersion: string): number {
  const oldMatch = /^1\.(\d+)(?:\.(\d+))?/.exec(minecraftVersion);
  const newMatch = /^(\d+)(?:\.(\d+))?/.exec(minecraftVersion);
  
  let featureVersion = 0;
  let patchVersion = 0;

  if (oldMatch) {
    featureVersion = Number(oldMatch[1]);
    patchVersion = Number(oldMatch[2] ?? 0);
  } else if (newMatch) {
    featureVersion = Number(newMatch[1]);
    patchVersion = Number(newMatch[2] ?? 0);
  } else {
    return 25;
  }

  if (featureVersion <= 16) return 8;
  if (featureVersion <= 19) return 17;
  if (featureVersion === 20 && patchVersion < 5) return 17;
  if (featureVersion === 20 || featureVersion === 21) return 21;
  return 25;
}

export async function requiredJavaMajor(
  minecraftVersion: string,
): Promise<number> {
  const cached = cache.get(minecraftVersion);
  if (cached !== undefined) {
    return cached;
  }

  try {
    const manifest = await getManifest();

    const entry = manifest.versions?.find((v) => v.id === minecraftVersion);
    if (!entry?.url) {
      throw new Error(`version ${minecraftVersion} absente du manifeste`);
    }

    const detailRes = await fetch(entry.url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!detailRes.ok) {
      throw new Error(`metadonnees de version: ${detailRes.status}`);
    }

    const detail = (await detailRes.json()) as {
      javaVersion?: { majorVersion?: number };
    };
    const major = detail.javaVersion?.majorVersion;
    if (typeof major !== "number") {
      throw new Error("javaVersion absent des metadonnees");
    }

    cache.set(minecraftVersion, major);
    return major;
  } catch (err) {
    const fallback = guessFromVersion(minecraftVersion);
    console.warn(
      `[launcher] version Java pour ${minecraftVersion} indeterminee ` +
        `(${err instanceof Error ? err.message : err}), repli sur Java ${fallback}`,
    );
    return fallback;
  }
}
