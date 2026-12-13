/**
 * Intervalles de version Fabric, puis (si PROFILE est donné) analyse des
 * conflits d'une instance. À lancer sur une copie : APPDATA=<copie> PROFILE=<id>.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import AdmZip from "adm-zip";
import { compareVersions, satisfies } from "../src/modules/mods/fabricVersion.js";

const ok: [string, string | string[]][] = [
	["1.21.11", "1.21.11"],
	["1.21.11", ">=1.21.10"],
	["1.21.11", "~1.21"],
	["1.21.11", "1.21.x"],
	["1.21.11", "*"],
	["1.21.11", ">=1.21 <1.22"],
	["1.21.11", ["1.20.1", "1.21.11"]],
	["0.141.7+1.21.11", ">=0.100.0"],
	["2.0.8+1.21.11", "^2.0.0"],
	["0.20.1", ">=0.15.0"],
];
const ko: [string, string | string[]][] = [
	["1.21.11", "1.20.1"],
	["1.21.11", "~1.20"],
	["1.21.11", ">=1.20 <1.21"],
	["1.21.11", "1.20.x"],
	["3.0.0", "^2.0.0"],
	["0.14.0", ">=0.15.0"],
	["1.0.0-beta.1", ">=1.0.0"],
];
for (const [v, p] of ok) assert.ok(satisfies(v, p), `${v} devrait satisfaire ${JSON.stringify(p)}`);
for (const [v, p] of ko) assert.ok(!satisfies(v, p), `${v} ne devrait pas satisfaire ${JSON.stringify(p)}`);
assert.ok(compareVersions("1.12.2", "1.9.4") > 0);
assert.ok(compareVersions("1.0.0", "1.0.0-rc.1") > 0);
console.log("intervalles de version: ok");

// Loader inconnu (premier lancement) : ce qu'il fournit lui-meme ne doit pas etre declare absent.
{
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "conflits-"));
	const env = { APPDATA: process.env.APPDATA, XDG_DATA_HOME: process.env.XDG_DATA_HOME, HOME: process.env.HOME };
	Object.assign(process.env, { APPDATA: tmp, XDG_DATA_HOME: tmp, HOME: tmp });
	const { analyzeInstance } = await import("../src/modules/mods/modConflicts.js");
	const { instanceDir } = await import("../src/modules/launcher/paths.js");
	const mods = path.join(instanceDir("t"), "mods");
	assert.ok(mods.startsWith(tmp), "le test ne doit pas ecrire dans la vraie instance");
	fs.mkdirSync(mods, { recursive: true });
	const jar = new AdmZip();
	jar.addFile("fabric.mod.json", Buffer.from(JSON.stringify({ id: "a", version: "1", depends: { fabricloader: ">=0.14.21", mixinextras: "*" } })));
	jar.writeZip(path.join(mods, "a.jar"));
	assert.deepEqual((await analyzeInstance("t", "1.21.11", null, false)).issues, []);
	fs.rmSync(tmp, { recursive: true, force: true });
	for (const [k, v] of Object.entries(env)) v === undefined ? delete process.env[k] : (process.env[k] = v);
	console.log("loader inconnu: ok");
}

const profile = process.env.PROFILE;
if (profile) {
	const { analyzeInstance, resolveLoaderVersion } = await import("../src/modules/mods/modConflicts.js");
	const mc = process.env.MC ?? "1.21.11";
	const report = await analyzeInstance(profile, mc, resolveLoaderVersion(mc, null));
	for (const i of report.issues) {
		console.log(`\n[${i.kind}${i.blocking ? "" : ", non bloquant"}] ${i.title}\n  ${i.explanation}`);
		for (const o of i.options) console.log(`  ${o.id === i.recommended ? "*" : "-"} ${o.label}  ${JSON.stringify(o.actions)}`);
	}
	console.log(`\n${report.modCount} mods, loader ${report.loaderVersion}, ${report.issues.length} probleme(s)`);
	if (process.env.FIX === "1") {
		const { applyFixes } = await import("../src/modules/mods/modConflicts.js");
		const groups = report.issues.flatMap((i) => {
			const o = i.options.find((x) => x.id === i.recommended) ?? (i.blocking ? i.options.at(-1) : undefined);
			return o ? [{ label: o.label, actions: o.actions }] : [];
		});
		console.log("correction:", JSON.stringify(await applyFixes(profile, groups)));
	}
}
