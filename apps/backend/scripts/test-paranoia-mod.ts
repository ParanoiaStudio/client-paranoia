// Test local du choix du jar ParanoiaMod par version (faux serveur, dossiers temporaires) :
//   pnpm exec tsx scripts/test-paranoia-mod.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const sha = "a".repeat(64);
const manifests: Record<string, unknown> = {
	"1.21.11": { version: "1.9.23+1.21.11", sha256: sha, size: 1 },
	"26.3": { version: "1.9.23+1.21.11", sha256: sha, size: 1 }, // mauvais jar : refusé
};
let offline = false;
globalThis.fetch = (async (url: string) => {
	if (offline) throw new Error("offline");
	const u = new URL(url);
	if (u.pathname === "/v1/update/versions") return new Response(JSON.stringify({ minecraft: ["1.21.11", "26.2"] }));
	const m = manifests[u.searchParams.get("mc") ?? ""];
	return m ? new Response(JSON.stringify(m)) : new Response("{}", { status: 404 });
}) as typeof fetch;

const svc = await import("../src/modules/paranoiaMod/paranoiaMod.service.js");

const a = await svc.paranoiaModArtifact("1.21.11");
assert.equal(a?.fileName, "ParanoiaMod-1.9.23+1.21.11.jar");
assert.match(a!.downloadUrl, /\/v1\/update\/jar\?mc=1\.21\.11$/);
assert.equal(await svc.paranoiaModArtifact("26.3"), null);
assert.equal(await svc.paranoiaModArtifact("26.2"), null);
assert.deepEqual(await svc.paranoiaModVersions(), ["1.21.11", "26.2"]);

const game = fs.mkdtempSync(path.join(os.tmpdir(), "pm-"));
fs.mkdirSync(path.join(game, "mods"));
for (const f of ["ParanoiaMod-1.9.22+1.21.11.jar", "sodium.jar"]) fs.writeFileSync(path.join(game, "mods", f), "");
const logs: string[] = [];
svc.disableInstanceCopies(game, (l) => logs.push(l));
assert.deepEqual(fs.readdirSync(path.join(game, "mods")).sort(), ["ParanoiaMod-1.9.22+1.21.11.jar.disabled", "sodium.jar"]);
assert.equal(logs.length, 1);
const data = fs.mkdtempSync(path.join(os.tmpdir(), "pd-"));
process.env.APPDATA = data;
const rt = path.join(data, ".paranoia-client", "runtime");
fs.mkdirSync(rt, { recursive: true });
for (const f of ["ParanoiaMod-1.9.21.jar", "ParanoiaMod-1.9.22+1.21.11.jar", "ParanoiaMod-1.9.23+1.21.11.jar", "ParanoiaMod-1.9.23+26.3.jar", "paranoia-client-0.5.0+1.21.11.jar"])
	fs.writeFileSync(path.join(rt, f), "");
svc.pruneOldJars("ParanoiaMod-1.9.23+1.21.11.jar", "1.21.11");
assert.deepEqual(fs.readdirSync(rt).sort(), ["ParanoiaMod-1.9.23+1.21.11.jar", "ParanoiaMod-1.9.23+26.3.jar", "paranoia-client-0.5.0+1.21.11.jar"]);
// hors ligne : jar le plus récent de la version déjà dans runtime/ (26.4 jamais demandée : pas de cache)
fs.writeFileSync(path.join(rt, "ParanoiaMod-1.9.9+26.4.jar"), "old");
fs.writeFileSync(path.join(rt, "ParanoiaMod-1.9.24+26.4.jar"), "new");
offline = true;
const off = await svc.paranoiaModArtifact("26.4");
assert.equal(off?.fileName, "ParanoiaMod-1.9.24+26.4.jar");
assert.equal(off?.size, 3);
assert.equal(await svc.paranoiaModArtifact("1.20.1"), null);
console.log("test-paranoia-mod ok");
