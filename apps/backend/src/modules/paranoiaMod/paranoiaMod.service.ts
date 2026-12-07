/**
 * ParanoiaMod, le mod client du studio, est le mod que le launcher installe.
 *
 * - Le jar vient du serveur du mod (le même que son auto-update) : manifeste
 *   /v1/update (version, sha256, versions de Minecraft) puis /v1/update/jar.
 *   Le lancement le vérifie au SHA-256 avant de le charger.
 * - Ses modules se règlent depuis le launcher, jeu fermé : la liste vient de
 *   config/aurora-modules.json (écrit par le mod à chaque démarrage), l'état de
 *   config/aurora.json (la config du mod, dont on ne touche que « enabled »).
 */
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import type { ClientModArtifact } from "@paranoia/contracts";
import { instanceDir, paranoiaDataDir } from "../launcher/paths.js";

const API = (process.env.PARANOIA_MOD_API ?? "https://paranoia-nametags.paranoiaclient-fr.workers.dev").replace(/\/+$/, "");
/** Avant les jars par version, le serveur n'avait qu'un jar, compilé pour 1.21.11. */
const LEGACY_MINECRAFT = "1.21.11";
const TTL = 5 * 60_000;

type UpdateManifest = { version: string; sha256: string; size: number };

const manifests = new Map<string, { at: number; manifest: UpdateManifest | null }>();
let versionsCache: { at: number; list: string[] } | null = null;

async function getJson(url: string): Promise<unknown> {
	const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
	if (res.status === 404) return null;
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return res.json();
}

/**
 * Manifeste du jar ParanoiaMod d'une version de Minecraft (un jar par version : « 1.9.23+26.3 »).
 * null : version non couverte ; "offline" : serveur injoignable et rien en cache.
 */
export async function modManifest(mc: string, fresh = false): Promise<UpdateManifest | null | "offline"> {
	const hit = manifests.get(mc);
	if (!fresh && hit && Date.now() - hit.at < TTL) return hit.manifest;
	let manifest: UpdateManifest | null = null;
	try {
		const raw = (await getJson(`${API}/v1/update?mc=${encodeURIComponent(mc)}`)) as Partial<UpdateManifest> | null;
		const v = raw?.version;
		// jamais le jar d'une autre version : il planterait au démarrage. Sans « + », c'est l'ancien serveur (1.21.11).
		const forMc = typeof v === "string" && (v.endsWith(`+${mc}`) || (!v.includes("+") && mc === LEGACY_MINECRAFT));
		if (forMc && /^[0-9a-f]{64}$/i.test(raw!.sha256 ?? "") && typeof raw!.size === "number") {
			manifest = { version: v!, sha256: raw!.sha256!.toLowerCase(), size: raw!.size };
		}
	} catch {
		return hit ? hit.manifest : "offline";
	}
	manifests.set(mc, { at: Date.now(), manifest });
	return manifest;
}

const versionParts = (name: string) => (name.match(/\d+/g) ?? []).map(Number);
const newer = (a: string, b: string) => {
	const x = versionParts(a), y = versionParts(b);
	for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
	return 0;
};

/** Hors ligne : le jar le plus récent de cette version déjà dans runtime/ (téléchargé ou embarqué dans l'installeur). */
export function localParanoiaMod(minecraftVersion: string): ClientModArtifact | null {
	const dir = path.join(paranoiaDataDir(), "runtime");
	const suffix = `+${minecraftVersion}.jar`.toLowerCase();
	let names: string[];
	try {
		names = fs.readdirSync(dir).filter((n) => /^paranoiamod-.*\.jar$/i.test(n) && n.toLowerCase().endsWith(suffix));
	} catch {
		return null;
	}
	const best = names.sort(newer).at(-1);
	if (!best) return null;
	const data = fs.readFileSync(path.join(dir, best));
	return {
		fileName: best,
		downloadUrl: `${API}/v1/update/jar?mc=${encodeURIComponent(minecraftVersion)}`,
		sha256: createHash("sha256").update(data).digest("hex"),
		size: data.length,
	};
}

/** Le jar ParanoiaMod pour cette version de Minecraft, ou null si elle n'est pas couverte. */
export async function paranoiaModArtifact(minecraftVersion: string, fresh = false): Promise<ClientModArtifact | null> {
	const m = await modManifest(minecraftVersion, fresh);
	if (m === "offline") return localParanoiaMod(minecraftVersion);
	if (!m) return null;
	const version = m.version.includes("+") ? m.version : `${m.version}+${minecraftVersion}`;
	const fileName = `ParanoiaMod-${version.replace(/[^0-9A-Za-z.+-]/g, "")}.jar`;
	// Un jar plus récent posé à la main dans runtime/ (build de test) passe avant la version publiée.
	const local = localParanoiaMod(minecraftVersion);
	if (local && newer(local.fileName, fileName) > 0) return local;
	return {
		fileName,
		downloadUrl: `${API}/v1/update/jar?mc=${encodeURIComponent(minecraftVersion)}`,
		sha256: m.sha256,
		size: m.size,
	};
}

/** Versions de Minecraft qui ont un jar ParanoiaMod publié. */
export async function paranoiaModVersions(): Promise<string[]> {
	if (versionsCache && Date.now() - versionsCache.at < TTL) return versionsCache.list;
	try {
		const raw = (await getJson(`${API}/v1/update/versions`)) as { minecraft?: unknown } | null;
		const list = Array.isArray(raw?.minecraft) ? raw!.minecraft.filter((x): x is string => typeof x === "string") : [];
		versionsCache = { at: Date.now(), list: list.length ? list : (await paranoiaModArtifact(LEGACY_MINECRAFT)) ? [LEGACY_MINECRAFT] : [] };
	} catch {
		if (versionsCache) return versionsCache.list;
		return [];
	}
	return versionsCache.list;
}

/** Supprime du dossier runtime les anciens jars ParanoiaMod de la même version de Minecraft (les autres versions restent). */
export function pruneOldJars(keep: string, minecraftVersion: string): void {
	const dir = path.join(paranoiaDataDir(), "runtime");
	const suffix = `+${minecraftVersion}.jar`.toLowerCase();
	try {
		for (const name of fs.readdirSync(dir)) {
			const n = name.toLowerCase();
			if (name === keep || !/^paranoiamod-.*\.jar$/.test(n)) continue;
			if (n.endsWith(suffix) || !n.includes("+")) fs.rmSync(path.join(dir, name), { force: true });
		}
	} catch {
		// dossier absent : rien à nettoyer
	}
}

/**
 * Le launcher charge ParanoiaMod lui-même : une copie posée à la main dans mods/ ferait
 * planter Fabric (mod en double). Elle est renommée en .disabled, pas supprimée.
 */
export function disableInstanceCopies(gameDir: string, log: (line: string) => void): void {
	const dir = path.join(gameDir, "mods");
	try {
		for (const name of fs.readdirSync(dir)) {
			// Krypton et l'e4mc embarqué dans ParanoiaMod détournent le même chiffrement de connexion : monde et serveurs déconnectent.
			const reason = /^paranoiamod-.*\.jar$/i.test(name)
				? "ParanoiaMod est fourni par le launcher"
				: /^krypton[-_].*\.jar$/i.test(name)
					? "incompatible avec e4mc, embarque dans ParanoiaMod"
					: null;
			if (!reason) continue;
			fs.renameSync(path.join(dir, name), path.join(dir, `${name}.disabled`));
			log(`[Launcher] ${name} desactive dans l'instance : ${reason}`);
		}
	} catch {
		// pas de dossier mods : rien à faire
	}
}

// ---------------------------------------------------------------- modules

export type ModuleCategory = { id: string; label: string };
export type ModuleInfo = {
	id: string;
	name: string;
	category: string;
	group: string;
	groupOrder: number;
	enabledByDefault: boolean;
	hud: boolean;
	conflict?: string;
	enabled: boolean;
};
export type InstanceModules =
	| { available: false; reason: "never_launched" }
	| { available: true; modVersion: string; categories: ModuleCategory[]; modules: ModuleInfo[] };

function configPaths(profileId: string) {
	const dir = path.join(instanceDir(profileId), "config");
	return { dir, catalog: path.join(dir, "aurora-modules.json"), state: path.join(dir, "aurora.json") };
}

function readJson(file: string): Record<string, unknown> | null {
	try {
		const value = JSON.parse(fs.readFileSync(file, "utf8"));
		return value && typeof value === "object" && !Array.isArray(value) ? value : null;
	} catch {
		return null;
	}
}

export function readInstanceModules(profileId: string): InstanceModules {
	const { catalog, state } = configPaths(profileId);
	const cat = readJson(catalog) as { modVersion?: string; categories?: ModuleCategory[]; modules?: Omit<ModuleInfo, "enabled">[] } | null;
	if (!cat?.modules?.length || !cat.categories) return { available: false, reason: "never_launched" };
	const st = readJson(state) ?? {};
	const modules = cat.modules.map((m) => {
		const saved = st[m.id] as { enabled?: unknown } | undefined;
		return { ...m, enabled: typeof saved?.enabled === "boolean" ? saved.enabled : m.enabledByDefault };
	});
	return { available: true, modVersion: cat.modVersion ?? "?", categories: cat.categories, modules };
}

/** Change l'état on/off de modules. Le reste de aurora.json (positions, options) est conservé tel quel. */
export function setModulesEnabled(profileId: string, changes: Record<string, boolean>): InstanceModules {
	const current = readInstanceModules(profileId);
	if (!current.available) throw new Error("Lance l'instance une fois pour que ParanoiaMod publie la liste de ses modules.");
	const known = new Set(current.modules.map((m) => m.id));
	const { dir, state } = configPaths(profileId);
	const st = readJson(state) ?? {};
	for (const [id, enabled] of Object.entries(changes)) {
		if (!known.has(id)) continue;
		const entry = st[id] && typeof st[id] === "object" ? (st[id] as Record<string, unknown>) : {};
		st[id] = { ...entry, enabled };
	}
	fs.mkdirSync(dir, { recursive: true });
	const tmp = `${state}.${randomUUID()}.tmp`;
	fs.writeFileSync(tmp, JSON.stringify(st, null, 2));
	fs.renameSync(tmp, state);
	return readInstanceModules(profileId);
}

// ---------------------------------------------------------------- préréglages

export type ModulePreset = { id: string; name: string; enabled: string[]; createdAt: string };
const presetsFile = () => path.join(paranoiaDataDir(), "module-presets.json");

export function listPresets(): ModulePreset[] {
	try {
		const list = JSON.parse(fs.readFileSync(presetsFile(), "utf8"));
		return Array.isArray(list) ? list : [];
	} catch {
		return [];
	}
}

function savePresets(list: ModulePreset[]) {
	fs.mkdirSync(path.dirname(presetsFile()), { recursive: true });
	fs.writeFileSync(presetsFile(), JSON.stringify(list, null, 2));
}

/** Enregistre la sélection actuelle d'une instance sous un nom. */
export function savePresetFrom(profileId: string, name: string): ModulePreset {
	const current = readInstanceModules(profileId);
	if (!current.available) throw new Error("Aucun module à enregistrer pour cette instance.");
	const preset = { id: randomUUID(), name: name.trim().slice(0, 40), enabled: current.modules.filter((m) => m.enabled).map((m) => m.id), createdAt: new Date().toISOString() };
	savePresets([...listPresets(), preset]);
	return preset;
}

export function deletePreset(id: string) {
	savePresets(listPresets().filter((p) => p.id !== id));
}

/** Applique un préréglage (ou « default » : l'état d'origine de chaque module). */
export function applyPreset(profileId: string, presetId: string): InstanceModules {
	const current = readInstanceModules(profileId);
	if (!current.available) throw new Error("Lance l'instance une fois pour que ParanoiaMod publie la liste de ses modules.");
	let on: (m: ModuleInfo) => boolean;
	if (presetId === "default") on = (m) => m.enabledByDefault;
	else {
		const preset = listPresets().find((p) => p.id === presetId);
		if (!preset) throw new Error("Préréglage introuvable.");
		const set = new Set(preset.enabled);
		on = (m) => set.has(m.id);
	}
	return setModulesEnabled(profileId, Object.fromEntries(current.modules.map((m) => [m.id, on(m)])));
}
