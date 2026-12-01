/**
 * Test : application du préréglage graphique (options.txt) selon le mode choisi.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyGraphicsPreset } from "../src/modules/launcher/graphicsPreset.js";

const ATTENDU_PARTOUT = ["rawMouseInput:true", "maxFps:240"];
const JAMAIS = ["particles:", "entityDistanceScaling:", "simulationDistance:"];

let echecs = 0;

function verifie(condition: boolean, message: string) {
  if (!condition) {
    echecs++;
    console.log(`  ECHEC ${message}`);
  }
}

async function cas(nom: string, mode: string, depart: string | null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "preset-"));
  const options = path.join(dir, "options.txt");
  if (depart !== null) {
    fs.writeFileSync(options, depart);
  }

  await applyGraphicsPreset(dir, mode);

  const ecrit = fs.existsSync(options) ? fs.readFileSync(options, "utf-8") : "";
  const lignes = ecrit.split("\n").filter((l) => l.trim().length > 0);
  console.log(`\n--- ${nom}  (${lignes.length} lignes)`);
  for (const ligne of lignes.sort()) {
    console.log(`      ${ligne}`);
  }

  for (const attendu of ATTENDU_PARTOUT) {
    verifie(lignes.includes(attendu), `${nom}: ${attendu} absent`);
  }
  for (const interdit of JAMAIS) {
    verifie(
      !lignes.some((l) => l.startsWith(interdit)),
      `${nom}: ${interdit} ecrit alors qu'il retire de l'information`,
    );
  }

  const avant = ecrit;
  fs.writeFileSync(options, `${ecrit}maxFps:60\n`);
  await applyGraphicsPreset(dir, mode);
  const apres = fs.readFileSync(options, "utf-8");
  verifie(
    apres === `${avant}maxFps:60\n`,
    `${nom}: le second passage a rejoue le prereglage`,
  );

  return lignes;
}

const beauty = await cas("beauty (absent de PRESETS)", "beauty", null);
verifie(
  beauty.length === 2,
  `beauty devrait recevoir les deux reglages de latence et rien d'autre, recu ${beauty.length}`,
);

await cas("performance", "performance", null);
await cas("balanced", "balanced", null);
await cas("mode inconnu", "nawak", null);

const cite = await cas(
  "performance sur un options.txt cite",
  "performance",
  'graphicsMode:"fancy"\nmaxFps:120\nrawMouseInput:false\n',
);
verifie(
  cite.includes('graphicsMode:"fast"'),
  "la forme citee de graphicsMode n'a pas ete respectee",
);
verifie(
  !cite.some((l) => l === "maxFps:120" || l === "rawMouseInput:false"),
  "les anciennes valeurs n'ont pas ete remplacees mais dupliquees",
);

console.log(
  echecs === 0 ? "\nTout est vert." : `\n${echecs} verification(s) en echec.`,
);
process.exit(echecs === 0 ? 0 : 1);
