/**
 * Applique le préréglage graphique choisi à `options.txt` une seule fois
 * (un fichier marqueur évite d'écraser les réglages faits ensuite par le joueur).
 */
import fs from "node:fs";
import path from "node:path";
import { logger } from "../../logger.js";


const LATENCE: Record<string, string> = {
  rawMouseInput: "true",

  maxFps: "240",
};

const PRESETS: Record<string, Record<string, string>> = {
  performance: {
    enableVsync: "false",
    graphicsMode: "@fast",
    biomeBlendRadius: "0",
    entityShadows: "false",
    renderClouds: '"false"',
  },

  balanced: {
    enableVsync: "false",
    biomeBlendRadius: "1",
  },

};

const MARKER_FILE = ".paranoia-graphics.json";

function setOption(content: string, key: string, value: string): string {
  const pattern = new RegExp(`^${key}:.*$`, "m");
  const line = `${key}:${value}`;

  if (pattern.test(content)) {
    return content.replace(pattern, line);
  }

  const separated =
    content.length > 0 && !content.endsWith("\n") ? content + "\n" : content;
  return separated + line + "\n";
}

function resolve(value: string, key: string, content: string): string {
  if (value !== "@fast") {
    return value;
  }

  const existing = new RegExp(`^${key}:(.*)$`, "m").exec(content)?.[1]?.trim();
  return existing?.startsWith('"') ? '"fast"' : "0";
}

function markerPath(gameDir: string): string {
  return path.join(gameDir, MARKER_FILE);
}

export async function applyGraphicsPreset(
  gameDir: string,
  graphicsModeId: string,
): Promise<void> {
  const preset = { ...LATENCE, ...PRESETS[graphicsModeId] };

  if (fs.existsSync(markerPath(gameDir))) {
    return;
  }

  const optionsPath = path.join(gameDir, "options.txt");

  try {
    let content = "";
    if (fs.existsSync(optionsPath)) {
      content = await fs.promises.readFile(optionsPath, "utf-8");
    }

    for (const [key, value] of Object.entries(preset)) {
      content = setOption(content, key, resolve(value, key, content));
    }

    await fs.promises.mkdir(gameDir, { recursive: true });
    await fs.promises.writeFile(optionsPath, content, "utf-8");
    await fs.promises.writeFile(
      markerPath(gameDir),
      JSON.stringify({ graphicsModeId, appliedAt: new Date().toISOString() }, null, 2),
      "utf-8",
    );

    logger.info(
      `[Graphismes] prereglage « ${graphicsModeId} » applique (${Object.keys(preset).length} reglages)`,
    );
  } catch (err) {
    console.warn(
      "[Graphismes] prereglage non applique:",
      err instanceof Error ? err.message : err,
    );
  }
}
