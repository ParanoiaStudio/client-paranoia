/**
 * Fichiers abîmés, anciennes instances et renouvellements simultanés.
 * Dossier de données temporaire et réseau simulé : rien n'est touché.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import AdmZip from "adm-zip";
import axios from "axios";

const root = mkdtempSync(join(tmpdir(), "paranoia-bugs-"));
process.env.XDG_DATA_HOME = root;
process.env.APPDATA = root;
process.env.HOME = root;

const { readList, writeList } = await import("../src/modules/launcher/jsonList.js");
const { listProfiles, createProfile, windowSize } = await import("../src/modules/profiles/profiles.store.js");
const { saveAccount, listAccounts } = await import("../src/modules/auth/accounts.store.js");
const { sessionUtilisable } = await import("../src/modules/auth/auth.session.js");
const { paranoiaDataDir } = await import("../src/modules/launcher/paths.js");

try {
  const file = join(root, "list.json");
  writeList(file, [1, 2]);
  writeFileSync(file, "{pas du json");
  assert.deepEqual(readList(file), [1, 2], "la copie de secours revient");
  assert.deepEqual(readList(file), [1, 2], "et reste en place");
  assert.ok(readdirSync(root).some((n) => n.startsWith("list.json.corrupt-")), "l'abîmé est gardé");

  listProfiles(); // crée le dossier
  writeFileSync(
    join(paranoiaDataDir(), "profiles.json"),
    JSON.stringify([
      { id: "a", name: "a", ramMb: 4096, resolution: "1920x1080", createdAt: "1" },
      { id: "b", name: "b", ramMb: 8192, resolution: "1600x900", createdAt: "2" },
    ]),
  );
  const byId = new Map(listProfiles().map((p) => [p.id, p]));
  assert.deepEqual([byId.get("a")?.ramMb, byId.get("a")?.resolution], [0, ""]);
  assert.deepEqual([byId.get("b")?.ramMb, byId.get("b")?.resolution], [8192, "1600x900"]);
  const pinned = createProfile({
    name: "c", minecraftVersion: "1.21.11", profileTypeId: "vanilla", graphicsModeId: "fancy",
    ramMb: 4096, resolution: "1920x1080",
  });
  assert.equal(listProfiles().find((p) => p.id === pinned.id)?.ramMb, 4096, "un choix fait après la v2 reste");

  const settings = { width: 1280, height: 720 };
  assert.deepEqual(windowSize("1600x900", settings), { width: 1600, height: 900 });
  assert.deepEqual(windowSize("", settings), settings);
  assert.deepEqual(windowSize("n'importe quoi", settings), settings);

  const account = saveAccount({
    minecraftUuid: "0".repeat(32), minecraftUsername: "Testeur", skinUrl: "",
    minecraftAccessToken: "vieux", microsoftRefreshToken: "r1", expiresAt: "2000-01-01T00:00:00Z",
  });
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 20));
    return new Response(JSON.stringify({ error: "temporarily_unavailable" }), { status: 503 });
  }) as typeof fetch;
  await Promise.allSettled([1, 2, 3].map(() => sessionUtilisable(account.id)));
  assert.equal(calls, 3, "trois demandes simultanées, un seul renouvellement (3 essais)");
  await Promise.allSettled([sessionUtilisable(account.id)]);
  assert.equal(calls, 6, "une demande suivante recommence");
  assert.equal(listAccounts().length, 1, "une panne ne supprime pas le compte");
  if (process.platform !== "win32") {
    for (const name of ["accounts.json", "accounts.json.bak"]) {
      assert.equal(statSync(join(paranoiaDataDir(), name)).mode & 0o777, 0o600, `${name} reste privé`);
    }
  }

  const { toggleMod } = await import("../src/modules/mods/modrinth.service.js");
  const { importMrPack } = await import("../src/modules/profiles/mrpack.service.js");
  const { ensurePerformanceMods } = await import("../src/modules/launcher/performanceMods.js");
  const { instanceDir } = await import("../src/modules/launcher/paths.js");

  const modsDir = join(instanceDir(pinned.id), "mods");
  mkdirSync(modsDir, { recursive: true });
  writeFileSync(join(modsDir, "x.jar"), "nouveau");
  writeFileSync(join(modsDir, "x.jar.disabled"), "ancien");
  await assert.rejects(toggleMod(pinned.id, "x.jar"), /existe déjà/);
  await assert.rejects(toggleMod(pinned.id, "x.jar.disabled"), /existe déjà/);
  assert.equal(readFileSync(join(modsDir, "x.jar.disabled"), "utf-8"), "ancien", "rien n'est écrasé");

  // Modrinth simulé : une version de Sodium pour la nouvelle version, rien pour les autres.
  const jar = Buffer.from("jar");
  let asked: string[] = [];
  globalThis.fetch = (async (input: string | URL) => {
    const { pathname } = new URL(input);
    asked.push(pathname);
    const version = {
      id: "v2", project_id: "sodium", date_published: "2030-01-01",
      files: [{ filename: "sodium-neuf.jar", url: "https://cdn.modrinth.com/s.jar",
        hashes: { sha512: createHash("sha512").update(jar).digest("hex") } }],
    };
    if (pathname === "/v2/project/sodium/version") return Response.json([version]);
    if (pathname === "/v2/version/v2") return Response.json(version);
    return Response.json(pathname.endsWith("/version") ? [] : { title: "Sodium" });
  }) as typeof fetch;
  axios.defaults.adapter = async (config) => ({
    data: Readable.from([jar]), status: 200, statusText: "OK", headers: {}, config,
  });

  // Un .mrpack vanilla, ou livré avec son Fabric API, ne déclenche aucune installation.
  for (const dependencies of [{ minecraft: "1.21.1" }, { minecraft: "1.21.1", "fabric-loader": "1" }]) {
    const zip = new AdmZip();
    zip.addFile("modrinth.index.json", Buffer.from(JSON.stringify({ dependencies, files: [] })));
    zip.addFile("overrides/mods/fabric-api-pack.jar", jar);
    const pack = join(root, "pack.mrpack");
    zip.writeZip(pack);
    await importMrPack(pack);
  }
  assert.deepEqual(asked, [], "le Fabric API du pack reste");

  writeFileSync(join(modsDir, "sodium-vieux.jar"), jar);
  writeFileSync(join(modsDir, "lithium-vieux.jar"), jar);
  writeFileSync(
    join(instanceDir(pinned.id), ".paranoia-performance-mods.json"),
    JSON.stringify({ installed: ["sodium", "lithium", "krypton"] }),
  );
  await ensurePerformanceMods(pinned.id, instanceDir(pinned.id), "1.21.4");
  const after = readdirSync(modsDir);
  assert.ok(after.includes("sodium-neuf.jar") && !after.includes("sodium-vieux.jar"), "remplacé");
  assert.ok(after.includes("lithium-vieux.jar.disabled"), "sans version compatible : désactivé");
  assert.ok(!after.some((n) => n.startsWith("krypton")), "un mod retiré ne revient pas");
  asked = [];
  await ensurePerformanceMods(pinned.id, instanceDir(pinned.id), "1.21.4");
  assert.ok(!asked.includes("/v2/project/sodium/version"), "même version : rien à revérifier");

  const { localGuard } = await import("../src/config/localGuard.js");
  const passes = (token: string | undefined, method: string, path: string, sent?: string) => {
    let ok = false;
    const res = { status: () => ({ json: () => undefined }) };
    localGuard(token)({ method, path, get: () => sent } as never, res as never, () => (ok = true));
    return ok;
  };
  assert.equal(passes("t", "GET", "/v1/auth/accounts"), false, "les jetons ne sortent pas sans le secret");
  assert.equal(passes("t", "PUT", "/v1/settings", "faux"), false);
  assert.equal(passes("t", "GET", "/v1/auth/accounts", "t"), true);
  assert.equal(passes("t", "GET", "/health"), true, "la santé reste publique");
  assert.equal(passes("t", "PUT", "/v1/auth/accounts/x/active"), false);
  assert.equal(passes(undefined, "GET", "/v1/auth/accounts"), true);

  console.log("test-launcher-bugs : OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
