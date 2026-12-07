// Télécharge les jars ParanoiaMod publiés (un par version de Minecraft) pour les embarquer dans
// l'installeur : apps/launcher/src-tauri/resources/paranoia-mod/. Chaque jar est vérifié (taille + SHA-256).
// Usage : node scripts/fetch-paranoia-mod.mjs
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API = (process.env.PARANOIA_MOD_API ?? "https://paranoia-nametags.paranoiaclient-fr.workers.dev").replace(/\/+$/, "");
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir = path.join(root, "apps/launcher/src-tauri/resources/paranoia-mod");

const get = async (url) => {
	const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
	if (!res.ok) throw new Error(`${url} : HTTP ${res.status}`);
	return res;
};

fs.mkdirSync(dir, { recursive: true });
for (const f of fs.readdirSync(dir)) if (f.endsWith(".jar")) fs.rmSync(path.join(dir, f));

const { minecraft } = await (await get(`${API}/v1/update/versions`)).json();
for (const mc of minecraft) {
	const q = `?mc=${encodeURIComponent(mc)}`;
	const m = await (await get(`${API}/v1/update${q}`)).json();
	if (!String(m.version).endsWith(`+${mc}`)) throw new Error(`${mc} : le serveur annonce ${m.version}`);
	const jar = Buffer.from(await (await get(`${API}/v1/update/jar${q}`)).arrayBuffer());
	const sha = createHash("sha256").update(jar).digest("hex");
	if (jar.length !== m.size || sha !== m.sha256.toLowerCase()) throw new Error(`${mc} : jar invalide`);
	const name = `ParanoiaMod-${String(m.version).replace(/[^0-9A-Za-z.+-]/g, "")}.jar`;
	fs.writeFileSync(path.join(dir, name), jar);
	console.log(`${name} (${jar.length} octets)`);
}
