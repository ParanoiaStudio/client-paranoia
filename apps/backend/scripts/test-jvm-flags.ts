/**
 * Test : les arguments JVM générés sont acceptés par une vraie JVM
 * (ignoré si aucune JVM n'est disponible).
 */

import { execFileSync, spawnSync } from "node:child_process";
import { ALL_TUNING_FLAGS, tuningFlags } from "../src/modules/launcher/jvmFlags.js";
import {
  estUnAncienDefaut,
  settingsSchema,
} from "../src/modules/settings/settings.store.js";

const JAVA = process.env.JAVA_BIN ?? "java";

const ENV = (() => {
  const propre = { ...process.env };
  delete propre.JAVA_TOOL_OPTIONS;
  return propre;
})();

let echecs = 0;

function verifie(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  ok    ${message}`);
    return;
  }
  echecs++;
  console.log(`  ECHEC ${message}`);
}

function refusDe(args: string[]): string | null {
  try {
    execFileSync(JAVA, [...args, "-version"], {
      stdio: "pipe",
      env: ENV,
      timeout: 60_000,
    });
    return null;
  } catch (err) {
    const sortie = err as { stderr?: Buffer; stdout?: Buffer; message?: string };
    const texte =
      sortie.stderr?.toString() || sortie.stdout?.toString() || sortie.message || "";
    return texte.split("\n").find((l) => l.trim().length > 0)?.trim() ?? "refus sans message";
  }
}

function jvmDisponible(): boolean {
  try {
    execFileSync(JAVA, ["-version"], {
      stdio: "pipe",
      env: ENV,
      timeout: 60_000,
    });
    return true;
  } catch {
    return false;
  }
}

console.log("--- la liste elle-meme");

verifie(ALL_TUNING_FLAGS.length > 0, "la liste n'est pas vide");
verifie(
  tuningFlags(21).join(" ") === ALL_TUNING_FLAGS.join(" "),
  "tuningFlags(21) rend bien la liste complete",
);
verifie(
  tuningFlags(25).join(" ") === ALL_TUNING_FLAGS.join(" "),
  "tuningFlags(25) rend bien la liste complete",
);

for (const absurde of [0, -1, 7, Number.NaN, Number.POSITIVE_INFINITY]) {
  verifie(
    tuningFlags(absurde).length === 0,
    `tuningFlags(${absurde}) ne pose aucun drapeau`,
  );
}

verifie(
  !ALL_TUNING_FLAGS.some((f) => f.includes("Unlock")),
  "aucun drapeau n'ouvre les options experimentales",
);
verifie(
  new Set(ALL_TUNING_FLAGS).size === ALL_TUNING_FLAGS.length,
  "aucun drapeau n'est repete",
);

console.log("\n--- le champ des parametres");

verifie(
  settingsSchema.parse({}).jvmArgs === "",
  "le champ du joueur est vide par defaut",
);
verifie(estUnAncienDefaut("-XX:+UseG1GC"), "le tout premier defaut est reconnu");
verifie(
  estUnAncienDefaut(
    "-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:+DisableExplicitGC" +
      " -XX:+PerfDisableSharedMem -XX:MaxGCPauseMillis=50 -XX:G1HeapRegionSize=8M",
  ),
  "le jeu de six drapeaux est reconnu",
);
verifie(
  estUnAncienDefaut("  -XX:+UseG1GC   -XX:+ParallelRefProcEnabled " +
    "-XX:+DisableExplicitGC -XX:+PerfDisableSharedMem -XX:MaxGCPauseMillis=50 " +
    "-XX:G1HeapRegionSize=8M  "),
  "un espacement different est reconnu quand meme",
);
verifie(
  !estUnAncienDefaut("-Xss2M"),
  "une valeur saisie par le joueur n'est pas effacee",
);
verifie(
  !estUnAncienDefaut("-XX:+UseG1GC -Xss2M"),
  "un defaut auquel le joueur a ajoute quelque chose n'est pas efface",
);

console.log("\n--- la vraie JVM");

if (!jvmDisponible()) {
  console.log(`  saute  aucune JVM a « ${JAVA} »: les lancements ne sont pas eprouves`);
} else {
  const sonde = spawnSync(JAVA, ["-version"], {
    env: ENV,
    encoding: "utf-8",
    timeout: 60_000,
  });
  const version = `${sonde.stderr ?? ""}${sonde.stdout ?? ""}`
    .split("\n")
    .find((l) => l.trim().length > 0)
    ?.trim();
  console.log(`  JVM    ${JAVA} -- ${version ?? "version illisible"}`);

  for (const flag of ALL_TUNING_FLAGS) {
    const refus = refusDe([flag]);
    verifie(refus === null, `${flag}${refus ? ` -- ${refus}` : ""}`);
  }

  const memoire = ["-Xmx4096M", "-Xms2048M"];
  const refusEnsemble = refusDe([...ALL_TUNING_FLAGS, ...memoire]);
  verifie(
    refusEnsemble === null,
    `la liste entiere avec ${memoire.join(" ")}${refusEnsemble ? ` -- ${refusEnsemble}` : ""}`,
  );

  verifie(
    refusDe([...ALL_TUNING_FLAGS, "-XX:G1NewSizePercent=30"]) !== null,
    "un drapeau experimental est bien refuse sans deverrouillage",
  );
  verifie(
    refusDe([...ALL_TUNING_FLAGS, ...memoire, "-XX:+UseZGC"]) !== null,
    "UseZGC ne s'ajoute pas a ce jeu: changer de ramasse-miettes le remplace",
  );
}

// Un autre GC demandé par le joueur retire nos réglages G1 ; redemander G1 les garde.
if (tuningFlags(21, ["-XX:+UseZGC"]).length !== 0 || tuningFlags(21, ["-XX:+UseG1GC", "-Xss2m"]).length === 0) {
  throw new Error("GC du joueur mal pris en compte");
}

console.log(
  echecs === 0
    ? "\nTout est vert."
    : `\n${echecs} verification(s) en echec.`,
);
process.exit(echecs === 0 ? 0 : 1);
