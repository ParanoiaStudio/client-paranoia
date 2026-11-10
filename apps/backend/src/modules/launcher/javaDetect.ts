/**
 * Détection des Java installés : variables d'environnement, dossiers
 * usuels, runtimes Mojang et JVM gérées par le launcher ; chaque binaire est sondé pour connaître sa version.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { paranoiaDataDir } from "./paths.js";

const execFileAsync = promisify(execFile);


export interface JavaTrouve {
  chemin: string;
  major: number;
  version: string;
  vendeur: string;
  arch: string;
  origine: string;
}

function nomBinaire(): string {
  return process.platform === "win32" ? "java.exe" : "java";
}

export function majorDepuisVersion(version: string): number {
  const propre = version.trim();
  const ancienne = /^1\.(\d+)/.exec(propre);
  if (ancienne) {
    return Number(ancienne[1]);
  }
  const moderne = /^(\d+)/.exec(propre);
  return moderne ? Number(moderne[1]) : 0;
}

export async function sondeJava(
  binaire: string,
  origine = "choisi a la main",
): Promise<JavaTrouve | null> {
  let sortie: string;
  try {
    const resultat = await execFileAsync(
      binaire,
      ["-XshowSettings:properties", "-version"],
      { timeout: 5000, windowsHide: true },
    );
    sortie = `${resultat.stdout}${resultat.stderr}`;
  } catch (err) {
    const avecSortie = err as { stdout?: string; stderr?: string };
    sortie = `${avecSortie?.stdout ?? ""}${avecSortie?.stderr ?? ""}`;
    if (!sortie.includes("java.version")) {
      return null;
    }
  }

  const propriete = (nom: string): string =>
    new RegExp(`^\\s*${nom}\\s*=\\s*(.+)$`, "m").exec(sortie)?.[1]?.trim() ?? "";

  const version = propriete("java.version");
  if (!version) {
    return null;
  }

  const major = majorDepuisVersion(version);
  if (major <= 0) {
    return null;
  }

  return {
    chemin: binaire,
    major,
    version,
    vendeur: propriete("java.vendor") || "inconnu",
    arch: propriete("os.arch") || "inconnu",
    origine,
  };
}

interface Candidat {
  chemin: string;
  origine: string;
}

function binaireDe(javaHome: string): string {
  return path.join(javaHome, "bin", nomBinaire());
}

async function sousDossiers(racine: string): Promise<string[]> {
  try {
    const entrees = await fs.readdir(racine, { withFileTypes: true });
    return entrees
      .filter((entree) => entree.isDirectory())
      .map((entree) => path.join(racine, entree.name));
  } catch {
    return [];
  }
}

async function runtimesMojang(racine: string): Promise<Candidat[]> {
  const trouves: Candidat[] = [];

  async function descends(dossier: string, profondeur: number): Promise<void> {
    if (profondeur > 5) {
      return;
    }
    const binaire = path.join(dossier, "bin", nomBinaire());
    try {
      await fs.access(binaire);
      trouves.push({ chemin: binaire, origine: "launcher Minecraft" });
      return;
    } catch {
    }
    for (const enfant of await sousDossiers(dossier)) {
      await descends(enfant, profondeur + 1);
    }
  }

  await descends(racine, 0);
  return trouves;
}

async function candidats(): Promise<Candidat[]> {
  const liste: Candidat[] = [];
  const home = os.homedir();

  for (const dossier of await sousDossiers(paranoiaDataDir())) {
    if (/^jre-\d+$/.test(path.basename(dossier))) {
      liste.push({ chemin: binaireDe(dossier), origine: "telecharge par Paranoia" });
    }
  }

  const javaHome = process.env.JAVA_HOME?.trim();
  if (javaHome) {
    liste.push({ chemin: binaireDe(javaHome), origine: "JAVA_HOME" });
  }

  const separateur = process.platform === "win32" ? ";" : ":";
  for (const dossier of (process.env.PATH ?? "").split(separateur)) {
    if (dossier.trim()) {
      liste.push({ chemin: path.join(dossier.trim(), nomBinaire()), origine: "PATH" });
    }
  }

  if (process.platform === "win32") {
    const programFiles = [
      process.env.ProgramFiles ?? "C:\\Program Files",
      process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)",
      path.join(process.env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"), "Programs"),
    ];
    const editeurs = [
      "Java",
      "Eclipse Adoptium",
      "Eclipse Foundation",
      "AdoptOpenJDK",
      "Microsoft",
      "Amazon Corretto",
      "Zulu",
      "BellSoft",
      "RedHat",
    ];
    for (const racine of programFiles) {
      for (const editeur of editeurs) {
        for (const dossier of await sousDossiers(path.join(racine, editeur))) {
          liste.push({ chemin: binaireDe(dossier), origine: path.basename(racine) + " / " + editeur });
        }
      }
    }

    liste.push(
      ...(await runtimesMojang(
        path.join(process.env.APPDATA ?? path.join(home, "AppData", "Roaming"), ".minecraft", "runtime"),
      )),
    );
    liste.push(
      ...(await runtimesMojang(
        path.join(process.env.ProgramFiles ?? "C:\\Program Files", "Minecraft Launcher", "runtime"),
      )),
    );
  }

  if (process.platform === "darwin") {
    for (const dossier of await sousDossiers("/Library/Java/JavaVirtualMachines")) {
      liste.push({
        chemin: binaireDe(path.join(dossier, "Contents", "Home")),
        origine: "systeme",
      });
    }
    for (const dossier of await sousDossiers(
      path.join(home, "Library", "Java", "JavaVirtualMachines"),
    )) {
      liste.push({
        chemin: binaireDe(path.join(dossier, "Contents", "Home")),
        origine: "utilisateur",
      });
    }
    liste.push(
      ...(await runtimesMojang(
        path.join(home, "Library", "Application Support", "minecraft", "runtime"),
      )),
    );
  }

  if (process.platform === "linux") {
    for (const racine of ["/usr/lib/jvm", "/usr/java", "/opt/java", "/opt"]) {
      for (const dossier of await sousDossiers(racine)) {
        liste.push({ chemin: binaireDe(dossier), origine: racine });
      }
    }
    for (const dossier of await sousDossiers(
      path.join(home, ".sdkman", "candidates", "java"),
    )) {
      liste.push({ chemin: binaireDe(dossier), origine: "SDKMAN" });
    }
    liste.push(
      ...(await runtimesMojang(path.join(home, ".minecraft", "runtime"))),
    );
  }

  return liste;
}

export async function detecteJava(): Promise<JavaTrouve[]> {
  let liste: Candidat[];
  try {
    liste = await candidats();
  } catch {
    return [];
  }

  const vus = new Set<string>();
  const aSonder: Candidat[] = [];
  for (const candidat of liste) {
    let reel: string;
    try {
      reel = await fs.realpath(candidat.chemin);
    } catch {
      continue;
    }
    const cle = process.platform === "win32" ? reel.toLowerCase() : reel;
    if (vus.has(cle)) {
      continue;
    }
    vus.add(cle);
    aSonder.push({ ...candidat, chemin: candidat.chemin });
  }

  const sondes = await Promise.all(
    aSonder.map((candidat) =>
      sondeJava(candidat.chemin, candidat.origine).catch(() => null),
    ),
  );

  return sondes
    .filter((java): java is JavaTrouve => java !== null)
    .sort((a, b) => b.major - a.major || a.chemin.localeCompare(b.chemin));
}

export async function javaInstallePour(major: number): Promise<JavaTrouve | null> {
  const tous = await detecteJava();
  return tous.find((java) => java.major === major) ?? null;
}
