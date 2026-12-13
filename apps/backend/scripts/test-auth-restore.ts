/**
 * Test : restauration de la session au démarrage (comptes enregistrés,
 * jetons expirés, renouvellement) avec un faux serveur Microsoft.
 */

import http from "node:http";

let echecs = 0;

function verifie(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  ok    ${message}`);
    return;
  }
  echecs++;
  console.log(`  ECHEC ${message}`);
}

const PORT = 47820;

interface Reglage {
  demarreApres: number;
  comptes?: number[];
}

interface Faux {
  appels: string[];
  ferme: () => Promise<void>;
}

const DEUX_COMPTES = [
  {
    id: "id-un",
    minecraftUuid: "uuid-un",
    minecraftUsername: "Joueur",
    skinUrl: "",
    accessToken: "jeton-un",
    refreshToken: "refresh-un",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  },
  {
    id: "id-deux",
    minecraftUuid: "uuid-deux",
    minecraftUsername: "Amie",
    skinUrl: "",
    accessToken: "jeton-deux",
    refreshToken: "refresh-deux",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  },
];

function sers(reglage: Reglage): Faux {
  const appels: string[] = [];
  let listesServies = 0;

  const serveur = http.createServer((req, res) => {
    const chemin = (req.url ?? "").split("?")[0] ?? "";
    appels.push(chemin);
    req.resume();

    if (chemin === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ status: "ok", service: "paranoia-backend" }));
    }

    if (chemin === "/v1/auth/accounts") {
      const prevu = reglage.comptes?.[listesServies++];
      if (prevu && prevu !== 200) {
        res.writeHead(prevu, { "content-type": "application/json" });
        return res.end(JSON.stringify({ message: "pas maintenant" }));
      }
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(DEUX_COMPTES));
    }

    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ message: "chemin inconnu" }));
  });

  const minuteur = setTimeout(() => {
    serveur.listen(PORT, "127.0.0.1");
  }, reglage.demarreApres);

  return {
    appels,
    ferme: () =>
      new Promise((resoudre) => {
        clearTimeout(minuteur);
        if (!serveur.listening) {
          return resoudre();
        }
        serveur.close(() => resoudre());
      }),
  };
}

let compteur = 0;

async function charge() {
  compteur++;
  return import(
    `../../launcher/src/shared/api/authClient.ts?essai=${compteur}`
  );
}

async function principal() {
  console.log("\n--- le service demarre en retard: on l'attend");
  {
    const faux = sers({ demarreApres: 1200 });
    const client = await charge();

    const debut = Date.now();
    const comptes = await client.comptesEnregistres(10_000);
    const duree = Date.now() - debut;

    verifie(
      comptes.length === 2,
      `les deux comptes enregistres sont rendus (${comptes.length})`,
    );
    verifie(
      duree >= 1000,
      `l'appel a bien attendu le service (${duree} ms)`,
    );
    verifie(
      faux.appels.filter((a) => a === "/health").length >= 1,
      "la sante a ete interrogee avant la liste",
    );
    verifie(
      faux.appels[faux.appels.length - 1] === "/v1/auth/accounts",
      "la liste n'est demandee qu'ensuite",
    );
    await faux.ferme();
  }

  console.log("\n--- le service est deja la: aucune attente");
  {
    const faux = sers({ demarreApres: 0 });
    await new Promise((resoudre) => setTimeout(resoudre, 200));
    const client = await charge();

    const debut = Date.now();
    const comptes = await client.comptesEnregistres(10_000);
    const duree = Date.now() - debut;

    verifie(comptes.length === 2, "les comptes arrivent");
    verifie(duree < 500, `et sans attente inutile (${duree} ms)`);
    await faux.ferme();
  }

  console.log("\n--- la liste echoue une fois, puis repond");
  {
    const faux = sers({ demarreApres: 0, comptes: [503] });
    await new Promise((resoudre) => setTimeout(resoudre, 200));
    const client = await charge();

    const comptes = await client.comptesEnregistres(10_000);
    verifie(
      comptes.length === 2,
      "le second essai rattrape l'echec, sans rien demander au joueur",
    );
    verifie(
      faux.appels.filter((a) => a === "/v1/auth/accounts").length === 2,
      "deux essais, pas plus",
    );
    await faux.ferme();
  }

  console.log("\n--- le service ne demarre pas: l'echec doit se voir");
  {
    const faux = sers({ demarreApres: 60_000 });
    const client = await charge();

    let leve = false;
    try {
      await client.comptesEnregistres(1_500);
    } catch {
      leve = true;
    }

    verifie(
      leve,
      "UNE ERREUR EST LEVEE, et non une liste vide -- c'est tout l'objet de ce banc",
    );
    await faux.ferme();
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
