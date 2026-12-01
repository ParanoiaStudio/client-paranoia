#!/usr/bin/env node
/**
 * Vérifie la palette de couleurs utilisée par le mod client.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");

const CSS = path.join(repo, "apps/launcher/src/styles.css");
const JAVA = path.join(
  repo,
  "apps/client-mod/src/main/java/gg/paranoia/client/menu/MenuTheme.java",
);

const PAIRES = {
  WINDOW: "ground",
  HEADER: "surface",
  SIDEBAR: "surface",
  CARD: "surface",
  CARD_HOVER: "well",
  ACCENT: "accent",
  GUIDE: "accent",
  TEXT: "ink",
  TEXT_DIM: "neutral-500",
  STATE_LOCKED: "neutral-700",
};

const css = readFileSync(CSS, "utf8");
const java = readFileSync(JAVA, "utf8");

const jeton = (nom) => {
  const m = css.match(new RegExp(`--color-${nom}:\\s*(#[0-9a-fA-F]{6})`));
  return m ? m[1].toLowerCase() : null;
};

const constante = (nom) => {
  const m = java.match(
    new RegExp(`public static final int ${nom} = 0x([0-9A-Fa-f]{8})`),
  );
  return m ? `#${m[1].slice(2)}`.toLowerCase() : null;
};

const ecarts = [];
for (const [nom, tokenName] of Object.entries(PAIRES)) {
  const attendu = jeton(tokenName);
  const trouve = constante(nom);

  if (attendu === null) {
    ecarts.push(`${nom}: --color-${tokenName} est absent de styles.css`);
    continue;
  }
  if (trouve === null) {
    ecarts.push(`${nom}: constante introuvable dans MenuTheme.java`);
    continue;
  }
  if (attendu !== trouve) {
    ecarts.push(
      `${nom} = ${trouve} mais --color-${tokenName} = ${attendu}`,
    );
  }
}

if (ecarts.length > 0) {
  console.error("La gamme du menu a derive de celle du launcher:\n");
  for (const e of ecarts) console.error(`  ${e}`);
  console.error(
    "\nLes deux doivent porter la meme valeur. Corriger celle qui a bouge --",
  );
  console.error(
    "et si le changement est voulu, le faire des deux cotes dans le meme commit.",
  );
  process.exit(1);
}

console.log(
  `Gamme accordee: ${Object.keys(PAIRES).length} constantes du menu ` +
    `identiques a leur jeton du launcher.`,
);
