/**
 * Résout, pour chaque version de Minecraft supportée, les versions de
 * mappings Yarn, de Fabric Loader et de Fabric API à utiliser pour compiler.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const modRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

async function get(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": "paranoiaSMP/client-paranoia (build)" },
  });
  if (!response.ok) {
    throw new Error(`${url} a repondu ${response.status}`);
  }
  return response;
}

async function getJson(url) {
  return (await get(url)).json();
}

async function resolveYarn(minecraftVersion) {
  const builds = await getJson(
    `https://meta.fabricmc.net/v2/versions/yarn/${minecraftVersion}`,
  );
  if (!Array.isArray(builds) || builds.length === 0) {
    throw new Error(`aucun mapping yarn pour ${minecraftVersion}`);
  }
  return builds[0].version;
}

async function resolveLoader(minecraftVersion) {
  const entries = await getJson(
    `https://meta.fabricmc.net/v2/versions/loader/${minecraftVersion}`,
  );
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error(`aucun loader Fabric pour ${minecraftVersion}`);
  }
  const stable = entries.find((entry) => entry.loader?.stable);
  return (stable ?? entries[0]).loader.version;
}

async function resolveFabricApi(minecraftVersion) {
  const query = new URLSearchParams({
    game_versions: JSON.stringify([minecraftVersion]),
    loaders: JSON.stringify(["fabric"]),
  });
  const versions = await getJson(
    `https://api.modrinth.com/v2/project/fabric-api/version?${query}`,
  );
  if (!Array.isArray(versions) || versions.length === 0) {
    throw new Error(`aucune version de Fabric API pour ${minecraftVersion}`);
  }
  const sorted = [...versions].sort(
    (a, b) => Date.parse(b.date_published) - Date.parse(a.date_published),
  );
  return sorted[0].version_number;
}

async function targets() {
  const versionsDir = path.join(modRoot, "versions");
  const entries = await fs.readdir(versionsDir, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

async function main() {
  const minecraftVersions = await targets();
  if (minecraftVersions.length === 0) {
    throw new Error("aucun dossier dans versions/");
  }

  const skipped = [];

  for (const minecraftVersion of minecraftVersions) {
    let yarn;
    let loader;
    let fabricApi;

    try {
      [yarn, loader, fabricApi] = await Promise.all([
        resolveYarn(minecraftVersion),
        resolveLoader(minecraftVersion),
        resolveFabricApi(minecraftVersion),
      ]);
    } catch (err) {
      skipped.push(`${minecraftVersion} (${err.message})`);
      await fs.rm(
        path.join(modRoot, "versions", minecraftVersion, "versions.properties"),
        { force: true },
      );
      continue;
    }

    const contents = [
      "# Genere par scripts/resolve-fabric-versions.mjs -- ne pas editer a la main.",
      `minecraft_version=${minecraftVersion}`,
      `yarn_mappings=${yarn}`,
      `loader_version=${loader}`,
      `fabric_api_version=${fabricApi}`,
      "",
    ].join("\n");

    await fs.writeFile(
      path.join(modRoot, "versions", minecraftVersion, "versions.properties"),
      contents,
      "utf8",
    );

    console.log(
      `${minecraftVersion}: yarn=${yarn} loader=${loader} fabric-api=${fabricApi}`,
    );
  }

  for (const entry of skipped) {
    console.log(`::warning::pas encore outille par Fabric, ignore: ${entry}`);
  }

  await fs.mkdir(path.join(modRoot, "build"), { recursive: true });
  await fs.writeFile(
    path.join(modRoot, "build", "fabric-resolution.txt"),
    (skipped.length === 0
      ? ["Toutes les versions declarees ont ete resolues."]
      : skipped.map((entry) => `ignore: ${entry}`)
    ).join("\n") + "\n",
    "utf8",
  );

  if (skipped.length === minecraftVersions.length) {
    throw new Error("aucune version n'a pu etre resolue");
  }
}

main().catch((err) => {
  console.error(`Resolution des versions Fabric impossible: ${err.message}`);
  process.exit(1);
});
