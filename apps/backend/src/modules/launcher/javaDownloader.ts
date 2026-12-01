/**
 * Téléchargement d'un JRE Temurin (Adoptium) pour l'OS courant, extraction
 * et vérification ; renvoie le chemin du binaire java.
 */
import axios from "axios";
import AdmZip from "adm-zip";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createWriteStream, existsSync } from "node:fs";
import { pipeline } from "node:stream/promises";

const execFileAsync = promisify(execFile);


type JavaTarget = {
  os: "windows" | "mac" | "linux";
  arch: "x64" | "aarch64";
  archive: "zip" | "tar.gz";
};

export type JavaInstall = {
  home: string;
  java: string;
  javaw: string;
};

function detectTarget(): JavaTarget {
  if (process.arch !== "x64" && process.arch !== "arm64") {
    throw new Error(
      `Architecture non supportee pour le telechargement de Java: ${process.arch}`,
    );
  }

  const arch: JavaTarget["arch"] = process.arch === "arm64" ? "aarch64" : "x64";

  switch (process.platform) {
    case "win32":
      return { os: "windows", arch, archive: "zip" };
    case "darwin":
      return { os: "mac", arch, archive: "tar.gz" };
    case "linux":
      return { os: "linux", arch, archive: "tar.gz" };
    default:
      throw new Error(
        `Systeme non supporte pour le telechargement de Java: ${process.platform}`,
      );
  }
}

function adoptiumUrl(
  major: number,
  target: JavaTarget,
  imageType: "jre" | "jdk" = "jre",
): string {
  return (
    `https://api.adoptium.net/v3/binary/latest/${major}/ga/` +
    `${target.os}/${target.arch}/${imageType}/hotspot/normal/eclipse`
  );
}

function installLayout(home: string): JavaInstall {
  if (process.platform === "win32") {
    return {
      home,
      java: path.join(home, "bin", "java.exe"),
      javaw: path.join(home, "bin", "javaw.exe"),
    };
  }

  const base =
    process.platform === "darwin" ? path.join(home, "Contents", "Home") : home;
  const java = path.join(base, "bin", "java");
  return { home, java, javaw: java };
}

async function extractArchive(
  archivePath: string,
  target: JavaTarget,
  destination: string,
): Promise<void> {
  if (target.archive === "zip") {
    new AdmZip(archivePath).extractAllTo(destination, true);
    return;
  }

  await execFileAsync("tar", ["-xzf", archivePath, "-C", destination]);
}

async function findExtractedRuntime(
  targetDir: string,
  major: number,
  before: Set<string>,
): Promise<string> {
  const entries = await fs.readdir(targetDir, { withFileTypes: true });
  const matchesMajor = (name: string) =>
    name.startsWith(`jdk-${major}`) ||
    name.startsWith(`jdk${major}u`) ||
    name.startsWith(`jre-${major}`) ||
    name.startsWith(`jre${major}u`);

  let candidate = entries.find(
    (entry) => entry.isDirectory() && !before.has(entry.name) && matchesMajor(entry.name),
  );

  if (!candidate) {
    candidate = entries.find((entry) => entry.isDirectory() && matchesMajor(entry.name));
  }

  if (!candidate) {
    throw new Error("Impossible de trouver le dossier Java extrait");
  }

  return path.join(targetDir, candidate.name);
}

export async function ensureJava(
  major: number,
  targetDir: string,
  onProgress: (status: string, percentage: number) => void,
): Promise<JavaInstall> {
  const javaHome = path.join(targetDir, `jre-${major}`);
  const existing = installLayout(javaHome);

  if (existsSync(existing.java)) {
    if (process.platform !== "win32") {
      await fs.chmod(existing.java, 0o755).catch(() => {});
    }
    return existing;
  }

  const target = detectTarget();
  onProgress(`Telechargement de Java ${major}...`, 0);

  await fs.mkdir(targetDir, { recursive: true });
  const archivePath = path.join(targetDir, `jre-${major}.${target.archive}`);

  let response;
  try {
    response = await axios({
      url: adoptiumUrl(major, target, "jre"),
      method: "GET",
      responseType: "stream",
      maxRedirects: 5,
      timeout: 120_000,
    });
  } catch (err) {
    try {
      response = await axios({
        url: adoptiumUrl(major, target, "jdk"),
        method: "GET",
        responseType: "stream",
        maxRedirects: 5,
        timeout: 120_000,
      });
    } catch {
      throw new Error(
        `Java ${major} indisponible au telechargement (${target.os}/${target.arch}). ` +
          `Detail: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  const totalLength = Number.parseInt(
    (response.headers["content-length"] as string) || "0",
    10,
  );
  let downloadedLength = 0;

  response.data.on("data", (chunk: Buffer) => {
    downloadedLength += chunk.length;
    if (totalLength > 0) {
      onProgress(
        `Telechargement de Java ${major}...`,
        Math.round((downloadedLength / totalLength) * 100),
      );
    }
  });

  await pipeline(response.data, createWriteStream(archivePath));

  onProgress(`Extraction de Java ${major}...`, 100);

  const before = new Set(
    (await fs.readdir(targetDir, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name),
  );

  await extractArchive(archivePath, target, targetDir);

  const extracted = await findExtractedRuntime(targetDir, major, before);
  await fs.rename(extracted, javaHome);
  await fs.unlink(archivePath);

  const install = installLayout(javaHome);
  if (!existsSync(install.java)) {
    throw new Error(
      `L'executable Java ${major} est introuvable apres l'installation (${install.java})`,
    );
  }

  if (process.platform !== "win32") {
    await fs.chmod(install.java, 0o755);
    const jspawnhelper = path.join(javaHome, "lib", "jspawnhelper");
    if (existsSync(jspawnhelper)) {
      await fs.chmod(jspawnhelper, 0o755).catch(() => {});
    }
  }

  return install;
}
