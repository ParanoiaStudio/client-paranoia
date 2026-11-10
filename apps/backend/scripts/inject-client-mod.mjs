/**
 * Copie le mod client Paranoia dans les ressources du launcher et calcule
 * son empreinte SHA-256 pour la vérification au téléchargement.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const catalogPath = path.join(
  backendRoot, "..", "..", "examples", "remote-config", "install-catalog.json");

async function sha256(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(await fs.readFile(filePath));
  return hash.digest("hex");
}

function minecraftVersionOf(fileName) {
  const match = /\+([0-9][0-9.]*)\.jar$/.exec(fileName);
  return match ? match[1] : null;
}

async function collectJars(directory) {
  const jars = new Map();

  async function walk(current) {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
        continue;
      }
      if (!entry.name.endsWith(".jar") || entry.name.endsWith("-sources.jar")) {
        continue;
      }
      const version = minecraftVersionOf(entry.name);
      if (version) {
        jars.set(version, full);
      }
    }
  }

  await walk(directory);
  return jars;
}

async function main() {
  const [directory, tag, repository] = process.argv.slice(2);
  if (!directory || !tag || !repository) {
    throw new Error("usage: inject-client-mod.mjs <dossier-des-jars> <tag> <owner/repo>");
  }

  const jars = await collectJars(directory);
  if (jars.size === 0) {
    throw new Error(`aucun jar de mod trouve dans ${directory}`);
  }

  const catalog = JSON.parse(await fs.readFile(catalogPath, "utf8"));
  const described = new Map();

  for (const [minecraftVersion, jarPath] of jars) {
    const fileName = path.basename(jarPath);
    described.set(minecraftVersion, {
      fileName,
      downloadUrl:
        `https://github.com/${repository}/releases/download/${tag}/${fileName}`,
      sha256: await sha256(jarPath),
      size: (await fs.stat(jarPath)).size,
    });
  }

  let injected = 0;
  let skipped = 0;

  for (const entry of catalog.entries) {
    const clientMod = described.get(entry.minecraftVersion);
    if (clientMod) {
      entry.clientMod = clientMod;
      injected++;
    } else {
      delete entry.clientMod;
      skipped++;
    }
  }

  await fs.writeFile(catalogPath, JSON.stringify(catalog, null, 2) + "\n");

  console.log(`Mod client injecte dans ${injected} entrees, ${skipped} sans mod.`);
  for (const [version, clientMod] of described) {
    console.log(`  ${version}: ${clientMod.fileName} (${clientMod.sha256.slice(0, 12)}...)`);
  }
}

main().catch((err) => {
  console.error(`Injection du mod client impossible: ${err.message}`);
  process.exit(1);
});
