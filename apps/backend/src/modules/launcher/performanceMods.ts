/**
 * Installe les mods d'optimisation (Sodium et similaires) compatibles avec
 * la version, via Modrinth, en retenant dans un marqueur ce qui est déjà posé.
 */
import fs from "node:fs";
import path from "node:path";
import { installMod, listProjectVersions } from "../mods/modrinth.service.js";
import { logger } from "../../logger.js";


interface PerformanceMod {
  readonly projectId: string;
  readonly label: string;
  readonly role: string;
  readonly fileName: RegExp;
}

const PERFORMANCE_MODS: readonly PerformanceMod[] = [
  {
    projectId: "sodium",
    label: "Sodium",
    role: "rendu du terrain",
    fileName: /^sodium[-_]/i,
  },
  {
    projectId: "lithium",
    label: "Lithium",
    role: "logique de jeu",
    fileName: /^lithium[-_]/i,
  },
  {
    projectId: "ferrite-core",
    label: "FerriteCore",
    role: "empreinte memoire",
    fileName: /^ferrite[-_]?core[-_]/i,
  },
  {
    projectId: "modernfix",
    label: "ModernFix",
    role: "demarrage et memoire",
    fileName: /^modernfix[-_]/i,
  },
  {
    projectId: "immediatelyfast",
    label: "ImmediatelyFast",
    role: "dessin du HUD et des interfaces",
    fileName: /^immediatelyfast[-_]/i,
  },
  {
    projectId: "krypton",
    label: "Krypton",
    role: "pile reseau",
    fileName: /^krypton[-_]/i,
  },
];

const MARKER_FILE = ".paranoia-performance-mods.json";

function markerPath(gameDir: string): string {
  return path.join(gameDir, MARKER_FILE);
}

function readMarker(gameDir: string): Set<string> {
  try {
    const raw = JSON.parse(fs.readFileSync(markerPath(gameDir), "utf-8"));
    return new Set(Array.isArray(raw?.installed) ? raw.installed : []);
  } catch {
    return new Set();
  }
}

async function writeMarker(gameDir: string, installed: Set<string>): Promise<void> {
  try {
    await fs.promises.writeFile(
      markerPath(gameDir),
      JSON.stringify({ installed: [...installed] }, null, 2),
      "utf-8",
    );
  } catch (err) {
    console.warn("[Perf] temoin non ecrit:", err instanceof Error ? err.message : err);
  }
}

export async function ensurePerformanceMods(
  profileId: string,
  gameDir: string,
  minecraftVersion: string,
): Promise<void> {
  const modsDir = path.join(gameDir, "mods");
  await fs.promises.mkdir(modsDir, { recursive: true });

  const installed = readMarker(gameDir);

  let present: string[];
  try {
    present = await fs.promises.readdir(modsDir);
  } catch {
    present = [];
  }

  let posed = 0;

  for (const mod of PERFORMANCE_MODS) {
    if (installed.has(mod.projectId)) {
      continue;
    }

    if (present.some((name) => name.endsWith(".jar") && mod.fileName.test(name))) {
      logger.info(`[Perf] ${mod.label} deja present, laisse tel quel`);
      installed.add(mod.projectId);
      posed += 1;
      continue;
    }

    try {
      const versions = await listProjectVersions(mod.projectId, {
        gameVersion: minecraftVersion,
        loader: "fabric",
      });

      const latest = versions[0];
      if (!latest) {
        console.warn(
          `[Perf] ${mod.label} n'a pas encore de version pour Minecraft ${minecraftVersion}`,
        );
        continue;
      }

      await installMod({
        profileId,
        projectId: mod.projectId,
        versionId: latest.versionId,
        gameVersion: minecraftVersion,
        loader: "fabric",
      });

      installed.add(mod.projectId);
      posed += 1;
      logger.info(`[Perf] ${mod.label} installe (${mod.role})`);
    } catch (err) {
      console.warn(
        `[Perf] ${mod.label} non installe:`,
        err instanceof Error ? err.message : err,
      );
    }
  }

  if (posed > 0) {
    await writeMarker(gameDir, installed);
  }
}
