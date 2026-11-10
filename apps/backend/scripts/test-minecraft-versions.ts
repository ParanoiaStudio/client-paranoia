/**
 * Test : liste des versions Minecraft (release, snapshot) construite à
 * partir d'un faux manifeste Mojang.
 */

import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

let echecs = 0;

function verifie(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  ok    ${message}`);
    return;
  }
  echecs++;
  console.log(`  ECHEC ${message}`);
}

interface Entree {
  id: string;
  type: string;
  releaseTime: string;
}

interface Manifeste {
  latest: { release?: string; snapshot?: string };
  versions: Entree[];
}

function version(id: string, type: string, date: string): Entree {
  return { id, type, releaseTime: `${date}T00:00:00+00:00` };
}

function manifesteOrdinaire(): Manifeste {
  return {
    latest: { release: "26.3", snapshot: "26.4-pre1" },
    versions: [
      version("26.4-pre1", "snapshot", "2026-10-01"),
      version("1.21.11", "release", "2026-08-20"),
      version("26.3", "release", "2026-09-28"),
      version("26w39a", "snapshot", "2026-09-24"),
      version("26.2", "release", "2026-09-10"),
      version("1.21.8", "release", "2026-06-02"),
    ],
  };
}

function sers(manifeste: unknown): Promise<{ url: string; ferme: () => void }> {
  const serveur = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(manifeste));
  });
  return new Promise((resoudre) => {
    serveur.listen(0, "127.0.0.1", () => {
      const adresse = serveur.address();
      const port = typeof adresse === "object" && adresse ? adresse.port : 0;
      resoudre({
        url: `http://127.0.0.1:${port}/version_manifest_v2.json`,
        ferme: () => serveur.close(),
      });
    });
  });
}

let compteur = 0;
async function charge(options: { manifestUrl: string; donnees: string }) {
  process.env.MINECRAFT_VERSION_MANIFEST_URL = options.manifestUrl;
  process.env.XDG_DATA_HOME = options.donnees;
  compteur++;
  return import(`../src/modules/catalog/minecraftVersions.js?essai=${compteur}`);
}

function dossierJetable(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "versions-"));
}

const INJOIGNABLE = "http://127.0.0.1:1/version_manifest_v2.json";

async function principal() {
  console.log("\n--- manifeste ordinaire");
  {
    const serveur = await sers(manifesteOrdinaire());
    const donnees = dossierJetable();
    const mod = await charge({ manifestUrl: serveur.url, donnees });

    const releases = await mod.minecraftReleasesOrFallback(["secours"]);
    const snapshot = await mod.latestSnapshotOrNull();

    verifie(
      releases.join(",") === "26.3,26.2,1.21.11,1.21.8",
      `les releases sortent de la plus recente a la plus ancienne (${releases.join(", ")})`,
    );
    verifie(
      !releases.includes("26.4-pre1") && !releases.includes("26w39a"),
      "aucune snapshot dans la liste des releases",
    );
    verifie(snapshot === "26.4-pre1", `derniere snapshot proposee (${snapshot})`);
    verifie(
      (await mod.minecraftVersionType("26.4-pre1")) === "snapshot",
      "le type d'une snapshot est « snapshot »",
    );
    verifie(
      (await mod.minecraftVersionType("26.3")) === "release",
      "le type d'une release est « release »",
    );
    verifie(
      (await mod.minecraftVersionType("1.4.7")) === "release",
      "une version inconnue est traitee comme une release",
    );
    serveur.ferme();
  }

  console.log("\n--- le jour d'une sortie: latest.snapshot vaut la release");
  {
    const manifeste = manifesteOrdinaire();
    manifeste.latest = { release: "26.3", snapshot: "26.3" };
    const serveur = await sers(manifeste);
    const mod = await charge({ manifestUrl: serveur.url, donnees: dossierJetable() });

    verifie(
      (await mod.latestSnapshotOrNull()) === null,
      "aucune snapshot proposee quand elle est la release elle-meme",
    );
    verifie(
      (await mod.minecraftReleasesOrFallback(["secours"]))[0] === "26.3",
      "la liste des releases n'en est pas affectee",
    );
    serveur.ferme();
  }

  console.log("\n--- latest.snapshot annonce une version typee release");
  {
    const manifeste = manifesteOrdinaire();
    manifeste.latest = { release: "26.2", snapshot: "26.3" };
    const serveur = await sers(manifeste);
    const mod = await charge({ manifestUrl: serveur.url, donnees: dossierJetable() });

    verifie(
      (await mod.latestSnapshotOrNull()) === null,
      "une release annoncee comme snapshot est refusee",
    );
    serveur.ferme();
  }

  console.log("\n--- hors ligne, avec le cache ecrit par un passage precedent");
  {
    const donnees = dossierJetable();
    const serveur = await sers(manifesteOrdinaire());
    const enLigne = await charge({ manifestUrl: serveur.url, donnees });
    await enLigne.minecraftReleasesOrFallback(["secours"]);
    serveur.ferme();

    const horsLigne = await charge({ manifestUrl: INJOIGNABLE, donnees });
    const releases = await horsLigne.minecraftReleasesOrFallback(["secours"]);
    const snapshot = await horsLigne.latestSnapshotOrNull();

    verifie(
      releases.join(",") === "26.3,26.2,1.21.11,1.21.8",
      "la derniere liste connue est rendue, et non celle figee a la compilation",
    );
    verifie(
      snapshot === "26.4-pre1",
      `la derniere snapshot connue survit aussi au redemarrage (${snapshot})`,
    );
    verifie(
      (await horsLigne.minecraftVersionType("26.4-pre1")) === "snapshot",
      "et son type reste connu hors ligne",
    );
  }

  console.log("\n--- hors ligne, sans cache");
  {
    const mod = await charge({ manifestUrl: INJOIGNABLE, donnees: dossierJetable() });
    const releases = await mod.minecraftReleasesOrFallback(["1.21.11", "1.21.8"]);

    verifie(
      releases.join(",") === "1.21.11,1.21.8",
      "on retombe sur la liste fournie par le catalogue embarque",
    );
    verifie(
      (await mod.latestSnapshotOrNull()) === null,
      "aucune snapshot proposee: mieux vaut rien qu'un identifiant invente",
    );
    verifie(
      (await mod.minecraftVersionType("1.21.11")) === "release",
      "le type reste « release » faute de mieux",
    );
  }

  console.log("\n--- manifeste sans aucune release");
  {
    const serveur = await sers({ latest: {}, versions: [version("26w40a", "snapshot", "2026-10-02")] });
    const mod = await charge({ manifestUrl: serveur.url, donnees: dossierJetable() });

    const releases = await mod.minecraftReleasesOrFallback(["1.21.11"]);
    verifie(
      releases.join(",") === "1.21.11",
      "un manifeste vide de releases ne vide pas la liste du launcher",
    );
    let leve = false;
    try {
      await mod.fetchMinecraftReleases();
    } catch {
      leve = true;
    }
    verifie(leve, "fetchMinecraftReleases echoue clairement plutot que de rendre une liste vide");
    serveur.ferme();
  }

  console.log(
    echecs === 0
      ? "\nTous les scenarios sont verts"
      : `\n${echecs} verification(s) en echec`,
  );
  process.exit(echecs === 0 ? 0 : 1);
}

principal().catch((err) => {
  console.error(err);
  process.exit(1);
});
