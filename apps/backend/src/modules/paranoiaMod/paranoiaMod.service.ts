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
import { randomUUID } from "node:crypto";
import type { ClientModArtifact } from "@paranoia/contracts";
import { instanceDir, paranoiaDataDir } from "../launcher/paths.js";

const API = (process.env.PARANOIA_MOD_API ?? "https://paranoia-nametags.paranoiaclient-fr.workers.dev").replace(/\/+$/, "");
/** Manifestes publiés avant le champ « minecraft » : le jar était compilé pour 1.21.11. */
const DEFAULT_MINECRAFT = ["1.21.11"];

type UpdateManifest = { version: string; sha256: string; size: number; minecraft: string[] };

let cache: { at: number; manifest: UpdateManifest | null } | null = null;

export async function modManifest(): Promise<UpdateManifest | null> {
	if (cache && Date.now() - cache.at < 5 * 60_000) return cache.manifest;
	let manifest: UpdateManifest | null = null;
	try {
		const res = await fetch(`${API}/v1/update`, { signal: AbortSignal.timeout(8000) });
		if (res.ok) {
			const raw = (await res.json()) as Partial<UpdateManifest>;
			if (typeof raw.version === "string" && /^[0-9a-f]{64}$/i.test(raw.sha256 ?? "") && typeof raw.size === "number") {
				manifest = {
					version: raw.version,
					sha256: raw.sha256!.toLowerCase(),
					size: raw.size,
					minecraft: Array.isArray(raw.minecraft) && raw.minecraft.length ? raw.minecraft : DEFAULT_MINECRAFT,
				};
			}
		}
	} catch {
		// hors ligne : on garde le dernier manifeste connu, sinon pas de ParanoiaMod
		if (cache) return cache.manifest;
	}
	cache = { at: Date.now(), manifest };
	return manifest;
}

/** Le jar ParanoiaMod pour cette version de Minecraft, ou null si elle n'est pas couverte. */
export async function paranoiaModArtifact(minecraftVersion: string): Promise<ClientModArtifact | null> {
	const m = await modManifest();
	if (!m || !m.minecraft.includes(minecraftVersion)) return null;
	return {
		fileName: `ParanoiaMod-${m.version.replace(/[^0-9A-Za-z.+-]/g, "")}.jar`,
		downloadUrl: `${API}/v1/update/jar`,
		sha256: m.sha256,
		size: m.size,
	};
}

export async function paranoiaModVersions(): Promise<string[]> {
	return (await modManifest())?.minecraft ?? [];
}

/** Supprime du dossier runtime les jars ParanoiaMod d'autres versions. */
export function pruneOldJars(keep: string): void {
	const dir = path.join(paranoiaDataDir(), "runtime");
	try {
		for (const name of fs.readdirSync(dir)) {
			if (name !== keep && /^ParanoiaMod-.*\.jar$/i.test(name)) fs.rmSync(path.join(dir, name), { force: true });
		}
	} catch {
		// dossier absent : rien à nettoyer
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
