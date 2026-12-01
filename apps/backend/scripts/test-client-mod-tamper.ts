/**
 * Test : un mod client modifié sur le disque est détecté (empreinte SHA-256
 * différente) et remplacé par la version officielle.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ensureClientMod, runtimeDir } from "../src/modules/launcher/clientMod.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "paranoia-tamper-"));
const officiel = Buffer.from("jar officiel");
const fileName = "paranoia-client-1.0.0+1.21.4.jar";
const clientMod = {
	fileName,
	sha256: createHash("sha256").update(officiel).digest("hex"),
	downloadUrl: "https://127.0.0.1:1/bloque.jar",
} as Parameters<typeof ensureClientMod>[1];
const target = path.join(runtimeDir(root), fileName);
fs.mkdirSync(runtimeDir(root), { recursive: true });
const noop = () => {};

try {
	fs.writeFileSync(target, "jar modifie");
	assert.equal(await ensureClientMod(root, clientMod, noop), null, "la copie modifiee n'est pas chargee");
	assert.equal(fs.existsSync(target), false, "la copie modifiee est effacee");

	fs.writeFileSync(path.join(runtimeDir(root), "paranoia-client-autre.jar"), "jar pirate");
	assert.equal(await ensureClientMod(root, clientMod, noop), null, "un autre jar pose a cote n'est pas charge");

	fs.writeFileSync(target, officiel);
	assert.equal(await ensureClientMod(root, clientMod, noop), target, "la copie officielle est gardee");
	console.log("client mod tamper: ok");
} finally {
	fs.rmSync(root, { recursive: true, force: true });
}
