/**
 * Applique un préréglage Sodium au fichier de configuration de l'instance
 * sans écraser les réglages existants (appliqué une seule fois).
 */
import fs from "node:fs";
import path from "node:path";
import { logger } from "../../logger.js";


const EMPLACEMENTS = [
  path.join("config", "sodium-options.json"),
  "sodium-options.json",
];

const MARKER_FILE = ".paranoia-sodium.json";

interface Reglage {
  readonly section: string;
  readonly cle: string;
  readonly valeur: number | boolean;
  readonly pourquoi: string;
}

const REGLAGES: readonly Reglage[] = [
  {
    section: "advanced",
    cle: "cpuRenderAheadLimit",
    valeur: 1,
    pourquoi: "latence d'entree",
  },
  {
    section: "quality",
    cle: "enableVignette",
    valeur: false,
    pourquoi: "visibilite des bords",
  },
];

function markerPath(gameDir: string): string {
  return path.join(gameDir, MARKER_FILE);
}

function trouveFichier(gameDir: string): string | null {
  for (const relatif of EMPLACEMENTS) {
    const complet = path.join(gameDir, relatif);
    if (fs.existsSync(complet)) {
      return complet;
    }
  }
  return null;
}

export async function applySodiumPreset(gameDir: string): Promise<void> {
  if (fs.existsSync(markerPath(gameDir))) {
    return;
  }

  const fichier = trouveFichier(gameDir);
  if (!fichier) {
    logger.info(
      "[Sodium] sodium-options.json pas encore ecrit, reglage reporte au prochain lancement",
    );
    return;
  }

  try {
    const brut = await fs.promises.readFile(fichier, "utf-8");
    const options = JSON.parse(brut) as Record<string, unknown>;

    const poses: string[] = [];
    const ignores: string[] = [];

    for (const reglage of REGLAGES) {
      const section = options[reglage.section];
      if (typeof section !== "object" || section === null) {
        ignores.push(`${reglage.section} (section absente)`);
        continue;
      }

      const contenu = section as Record<string, unknown>;
      const actuel = contenu[reglage.cle];

      if (typeof actuel !== typeof reglage.valeur) {
        ignores.push(
          `${reglage.section}.${reglage.cle} (attendu ${typeof reglage.valeur}, trouve ${typeof actuel})`,
        );
        continue;
      }

      if (actuel === reglage.valeur) {
        continue;
      }

      contenu[reglage.cle] = reglage.valeur;
      poses.push(`${reglage.cle}: ${actuel} -> ${reglage.valeur} (${reglage.pourquoi})`);
    }

    if (ignores.length > 0) {
      logger.warn(`[Sodium] non pose -- ${ignores.join(", ")}`);
    }

    if (poses.length === 0) {
      await fs.promises.writeFile(
        markerPath(gameDir),
        JSON.stringify({ appliedAt: new Date().toISOString(), changed: [] }, null, 2),
        "utf-8",
      );
      logger.info("[Sodium] deja aux valeurs voulues");
      return;
    }

    await fs.promises.writeFile(
      fichier,
      `${JSON.stringify(options, null, 4)}\n`,
      "utf-8",
    );
    await fs.promises.writeFile(
      markerPath(gameDir),
      JSON.stringify({ appliedAt: new Date().toISOString(), changed: poses }, null, 2),
      "utf-8",
    );

    logger.info(`[Sodium] ${poses.join(" | ")}`);
  } catch (err) {
    logger.warn(
      `[Sodium] reglage ignore: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
