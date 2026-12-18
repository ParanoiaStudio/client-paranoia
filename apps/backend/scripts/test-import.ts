/** Import .mrpack incomplet, pack Forge refusé, et identifiant d'instance jamais réutilisé. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import AdmZip from "adm-zip";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "import-"));
process.env.APPDATA = process.env.XDG_DATA_HOME = process.env.HOME = data;
const { importArchive } = await import("../src/modules/profiles/archive.importer.js");
const { deleteProfile } = await import("../src/modules/profiles/profiles.store.js");
const { instanceDir } = await import("../src/modules/launcher/paths.js");

function pack(name: string, dependencies: Record<string, string>) {
  const zip = new AdmZip();
  const files = [
    // http est refusé : échec garanti sans réseau
    { path: "mods/casse.jar", downloads: ["http://exemple.invalid/casse.jar"], hashes: { sha512: "00" } },
    { path: "mods/serveur.jar", downloads: ["http://exemple.invalid/serveur.jar"], env: { client: "unsupported" } },
  ];
  zip.addFile("modrinth.index.json", Buffer.from(JSON.stringify({ name, dependencies, files })));
  zip.addFile("overrides/options.txt", Buffer.from("serveur"));
  zip.addFile("client-overrides/options.txt", Buffer.from("client"));
  const file = path.join(data, `${name}.mrpack`);
  zip.writeZip(file);
  return file;
}

const first = await importArchive(pack("Survie", { minecraft: "1.21.1" }));
assert.equal(first.warnings.length, 1);
assert.match(first.warnings[0]!, /casse\.jar/);
assert.doesNotMatch(first.warnings[0]!, /serveur\.jar/);
assert.equal(fs.readFileSync(path.join(instanceDir(first.profile.id), "options.txt"), "utf8"), "client");

await assert.rejects(importArchive(pack("Forge", { minecraft: "1.20.1", forge: "47" })), /Fabric/);

deleteProfile(first.profile.id);
const second = await importArchive(pack("Survie", { minecraft: "1.21.1" }));
assert.notEqual(second.profile.id, first.profile.id);

console.log("test-import ok");
process.exit(0);
