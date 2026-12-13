/**
 * Conflits de mods d'une instance, détectés avant le lancement à partir des
 * fabric.mod.json : doublons, mod prévu pour une autre version de Minecraft ou
 * de Fabric, dépendance absente ou dans la mauvaise version, mods incompatibles.
 * Chaque problème vient avec des corrections, appliquées seulement quand le
 * joueur les valide ; un mod retiré est alors supprimé du dossier mods.
 */
import fs from "node:fs";
import path from "node:path";
import AdmZip from "adm-zip";
import { instanceDir, paranoiaDataDir } from "../launcher/paths.js";
import { hashFile, resolveInsideRoot } from "../launcher/verifiedDownload.js";
import { compareVersions, describePredicate, satisfies } from "./fabricVersion.js";
import { loadModsMetadata, saveModsMetadata } from "./modrinth.metadata.js";
import { downloadVersion, modrinthGet, modrinthPost, removeMod, toModVersion, type ModVersion } from "./modrinth.service.js";

type Predicate = string | string[];

type ModJson = {
	id: string;
	version: string;
	name: string;
	provides: string[];
	depends: Record<string, Predicate>;
	breaks: Record<string, Predicate>;
	conflicts: Record<string, Predicate>;
};

/** Un mod chargé par Fabric : un jar du dossier mods, ou un jar qu'il embarque. */
type LoadedMod = ModJson & { file: string; nested: boolean };

type TopJar = { file: string; mtime: number; mod: ModJson; all: LoadedMod[] };

export type ConflictAction =
	| { type: "delete"; file: string }
	| { type: "install"; versionId: string };

export type ConflictOption = {
	id: string;
	label: string;
	actions: ConflictAction[];
};

export type ConflictKind =
	| "duplicate"
	| "wrong_minecraft"
	| "wrong_loader"
	| "missing_dependency"
	| "wrong_dependency_version"
	| "incompatible";

export type ConflictIssue = {
	id: string;
	kind: ConflictKind;
	/** false : Fabric se contente d'un avertissement (« conflicts »), le jeu peut démarrer. */
	blocking: boolean;
	title: string;
	explanation: string;
	files: string[];
	options: ConflictOption[];
	/** Option conseillée, appliquée par « Tout corriger » ; null si c'est au joueur de choisir. */
	recommended: string | null;
};

export type ConflictReport = {
	minecraftVersion: string;
	loaderVersion: string | null;
	modCount: number;
	issues: ConflictIssue[];
};

function asRecord(value: unknown): Record<string, Predicate> {
	if (!value || typeof value !== "object" || Array.isArray(value)) return {};
	const out: Record<string, Predicate> = {};
	for (const [k, v] of Object.entries(value)) {
		if (typeof v === "string" || (Array.isArray(v) && v.every((x) => typeof x === "string"))) out[k] = v as Predicate;
	}
	return out;
}

function parseModJson(text: string): ModJson | null {
	let meta: any;
	try {
		meta = JSON.parse(text);
	} catch {
		try {
			// Certains mods ont des retours à la ligne bruts dans leurs chaînes, que Fabric tolère.
			meta = JSON.parse(text.replace(/[\u0000-\u001f]/g, " "));
		} catch {
			return null;
		}
	}
	if (typeof meta?.id !== "string") return null;
	return {
		id: meta.id,
		version: typeof meta.version === "string" ? meta.version : "0",
		name: typeof meta.name === "string" && meta.name.trim() ? meta.name.trim() : meta.id,
		provides: Array.isArray(meta.provides) ? meta.provides.filter((p: unknown) => typeof p === "string") : [],
		depends: asRecord(meta.depends),
		breaks: asRecord(meta.breaks),
		conflicts: asRecord(meta.conflicts),
	};
}

/** Le mod du jar puis, récursivement, ceux qu'il embarque (champ "jars"). */
function readJar(zip: AdmZip, file: string, nested: boolean, depth = 0): LoadedMod[] {
	const entry = zip.getEntry("fabric.mod.json");
	if (!entry) return [];
	const raw = entry.getData().toString("utf8");
	const mod = parseModJson(raw);
	if (!mod) return [];
	const out: LoadedMod[] = [{ ...mod, file, nested }];
	if (depth > 3) return out;
	let jars: unknown = [];
	try {
		jars = JSON.parse(raw).jars;
	} catch {}
	for (const j of Array.isArray(jars) ? jars : []) {
		const inner = typeof j?.file === "string" ? zip.getEntry(j.file) : null;
		if (!inner) continue;
		try {
			out.push(...readJar(new AdmZip(inner.getData()), file, true, depth + 1));
		} catch {}
	}
	return out;
}

const scanned = new Map<string, { stamp: string; all: LoadedMod[] }>();

function scanJars(modsDir: string): TopJar[] {
	if (!fs.existsSync(modsDir)) return [];
	const jars: TopJar[] = [];
	for (const entry of fs.readdirSync(modsDir, { withFileTypes: true })) {
		if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".jar")) continue;
		const full = path.join(modsDir, entry.name);
		try {
			const stat = fs.statSync(full);
			const stamp = `${stat.size}:${stat.mtimeMs}`;
			let all = scanned.get(full)?.stamp === stamp ? scanned.get(full)!.all : null;
			if (!all) {
				all = readJar(new AdmZip(full), entry.name, false);
				scanned.set(full, { stamp, all });
			}
			const top = all[0];
			if (top) jars.push({ file: entry.name, mtime: stat.mtimeMs, mod: top, all });
		} catch {
			// Jar illisible : Fabric le signalera lui-même, on ne devine rien.
		}
	}
	return jars;
}

/** Loader Fabric qui sera lancé : celui du catalogue, sinon le plus récent déjà installé. */
export function resolveLoaderVersion(mc: string, wanted: string | null | undefined): string | null {
	if (wanted) return wanted;
	const dir = path.join(paranoiaDataDir(), "versions");
	if (!fs.existsSync(dir)) return null;
	const suffix = `-${mc}`;
	const found = fs
		.readdirSync(dir)
		.filter((n) => n.startsWith("fabric-loader-") && n.endsWith(suffix))
		.map((n) => n.slice("fabric-loader-".length, -suffix.length))
		.sort(compareVersions);
	return found.at(-1) ?? null;
}

/** Le launcher ajoute Fabric API s'il manque : ses modules ne sont pas des dépendances absentes. */
function providedByLauncher(id: string, hasFabricApi: boolean): boolean {
	if (hasFabricApi) return false;
	return id === "fabric" || id === "fabric-api" || id.startsWith("fabric-");
}

type Modrinth = {
	/** sha1 du jar → version Modrinth du même projet compatible avec l'instance (si différente). */
	updates: Map<string, ModVersion>;
	/** sha1 du jar → version Modrinth actuelle (pour lire ses dépendances). */
	current: Map<string, any>;
	offline: boolean;
};

async function lookupModrinth(hashes: string[], mc: string): Promise<Modrinth> {
	const result: Modrinth = { updates: new Map(), current: new Map(), offline: false };
	if (hashes.length === 0) return result;
	try {
		const [updates, current] = await Promise.all([
			modrinthPost<Record<string, any>>("/version_files/update", {
				hashes,
				algorithm: "sha1",
				loaders: ["fabric"],
				game_versions: [mc],
			}),
			modrinthPost<Record<string, any>>("/version_files", { hashes, algorithm: "sha1" }),
		]);
		for (const [hash, raw] of Object.entries(updates)) {
			const v = toModVersion(raw);
			if (v && current[hash]?.id !== v.versionId) result.updates.set(hash, v);
		}
		for (const [hash, raw] of Object.entries(current)) result.current.set(hash, raw);
	} catch {
		result.offline = true;
	}
	return result;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Projet Modrinth qui fournit le mod `id` pour cette version de Minecraft. */
async function findDependency(id: string, mc: string, hints: string[]): Promise<{ title: string; version: ModVersion } | null> {
	const tryProject = async (projectId: string, mustMatch: boolean) => {
		const project = await modrinthGet<any>(`/project/${encodeURIComponent(projectId)}`, {}).catch(() => null);
		if (!project?.id) return null;
		if (mustMatch && ![project.slug, project.title, project.id].some((s: string) => norm(s ?? "") === norm(id) || norm(s ?? "").includes(norm(id)))) {
			return null;
		}
		const versions = await modrinthGet<any[]>(`/project/${encodeURIComponent(project.id)}/version`, {
			loaders: JSON.stringify(["fabric"]),
			game_versions: JSON.stringify([mc]),
		}).catch(() => []);
		const v = versions.map(toModVersion).find((x): x is ModVersion => x !== null);
		return v ? { title: String(project.title ?? id), version: v } : null;
	};
	return (await tryProject(id, false))
		?? (await (async () => {
			for (const hint of hints) {
				const found = await tryProject(hint, true);
				if (found) return found;
			}
			// Une seule dépendance requise sur Modrinth : c'est forcément elle.
			return hints.length === 1 && hints[0] ? tryProject(hints[0], false) : null;
		})());
}

const remove = (file: string): ConflictAction => ({ type: "delete", file });

export async function analyzeInstance(profileId: string, mc: string, loaderVersion: string | null, lookup = true): Promise<ConflictReport> {
	const modsDir = path.join(instanceDir(profileId), "mods");
	const jars = scanJars(modsDir);
	const issues: ConflictIssue[] = [];

	// 1. Doublons : on garde la version la plus récente (à défaut, le fichier le plus récent).
	const byId = new Map<string, TopJar[]>();
	for (const j of jars) byId.set(j.mod.id, [...(byId.get(j.mod.id) ?? []), j]);
	const dropped = new Set<string>();
	for (const [id, group] of byId) {
		if (group.length < 2) continue;
		const sorted = [...group].sort((a, b) => compareVersions(b.mod.version, a.mod.version) || b.mtime - a.mtime);
		const keep = sorted[0]!;
		for (const j of sorted.slice(1)) dropped.add(j.file);
		issues.push({
			id: `duplicate:${id}`,
			kind: "duplicate",
			// Fabric charge de lui-même la version la plus récente : le jeu démarre, mais le dossier est encombré.
			blocking: false,
			title: `${keep.mod.name} est installé ${group.length} fois`,
			explanation: `Le dossier mods contient plusieurs versions de ${keep.mod.name} (${sorted.map((j) => j.mod.version).join(", ")}). Une seule est chargée : les autres ne servent à rien et peuvent prêter à confusion.`,
			files: sorted.map((j) => j.file),
			options: sorted.map((j, i) => ({
				id: `keep:${j.file}`,
				label: `Garder la version ${j.mod.version}${i === 0 ? " (la plus récente)" : ""}`,
				actions: sorted.filter((o) => o !== j).map((o) => remove(o.file)),
			})),
			recommended: `keep:${keep.file}`,
		});
	}

	const active = jars.filter((j) => !dropped.has(j.file));
	const loaded = active.flatMap((j) => j.all);
	const providers = new Map<string, LoadedMod[]>();
	for (const m of loaded) {
		for (const id of [m.id, ...m.provides]) providers.set(id, [...(providers.get(id) ?? []), m]);
	}
	const hasFabricApi = providers.has("fabric-api");
	const builtins = new Map<string, string>([["minecraft", mc]]);
	if (loaderVersion) builtins.set("fabricloader", loaderVersion);

	const hashes = new Map<string, string>();
	if (lookup) await Promise.all(active.map(async (j) => hashes.set(j.file, await hashFile(path.join(modsDir, j.file), "sha1"))));
	const modrinth = lookup ? await lookupModrinth([...hashes.values()], mc) : { updates: new Map(), current: new Map(), offline: true };
	const updateOf = (file: string) => modrinth.updates.get(hashes.get(file) ?? "");
	const updateOption = (j: TopJar, why: string): ConflictOption | null => {
		const v = updateOf(j.file);
		return v
			? { id: `update:${j.file}`, label: `Télécharger ${j.mod.name} ${v.versionNumber} ${why}`, actions: [{ type: "install", versionId: v.versionId }, remove(j.file)] }
			: null;
	};
	const removeOption = (j: TopJar): ConflictOption => ({ id: `remove:${j.file}`, label: `Supprimer ${j.mod.name}`, actions: [remove(j.file)] });
	const topOf = (m: LoadedMod) => active.find((j) => j.file === m.file)!;
	const seen = new Set<string>();

	for (const j of active) {
		const m = j.mod;
		for (const [dep, predicate] of Object.entries(m.depends)) {
			if (dep === "java") continue;
			// Fournis par Fabric Loader lui-meme : jamais absents, meme quand sa version est encore inconnue.
			if ((dep === "fabricloader" || dep === "mixinextras") && !builtins.has(dep) && !providers.has(dep)) continue;
			const wanted = describePredicate(predicate);

			const builtin = builtins.get(dep);
			if (builtin !== undefined) {
				if (satisfies(builtin, predicate)) continue;
				const isMc = dep === "minecraft";
				const update = updateOption(j, isMc ? `(pour Minecraft ${mc})` : "(compatible)");
				// Une autre copie du même mod (souvent embarquée dans un autre jar) convient : Fabric la prendra.
				const alternative = loaded.find((o) => o.id === m.id && o.file !== j.file && satisfies(builtin, o.depends[dep] ?? "*"));
				const altNote = alternative
					? ` Une version compatible (${alternative.version}${alternative.nested ? `, incluse dans ${topOf(alternative).mod.name}` : ""}) sera utilisée à la place : ce fichier ne sert à rien.`
					: "";
				issues.push({
					id: `${isMc ? "mc" : "loader"}:${j.file}`,
					kind: isMc ? "wrong_minecraft" : "wrong_loader",
					blocking: !alternative,
					title: isMc ? `${m.name} n'est pas fait pour Minecraft ${mc}` : `${m.name} demande une autre version de Fabric`,
					explanation: isMc
						? `Ce fichier de ${m.name} (version ${m.version}) est prévu pour Minecraft ${wanted}, alors que cette instance est en ${mc}.${altNote}`
						: `${m.name} demande Fabric Loader ${wanted}, l'instance utilise ${builtin}.${altNote}`,
					files: [j.file],
					options: alternative ? [removeOption(j)] : [...(update ? [update] : []), removeOption(j)],
					recommended: alternative ? `remove:${j.file}` : (update?.id ?? `remove:${j.file}`),
				});
				continue;
			}

			const found = providers.get(dep);
			if (!found || found.length === 0) {
				if (providedByLauncher(dep, hasFabricApi)) continue;
				const key = `missing:${dep}`;
				const existing = issues.find((i) => i.id === key);
				if (existing) {
					existing.files.push(j.file);
					existing.options.push(removeOption(j));
					existing.explanation = existing.explanation.replace(/ a besoin /, ` et ${m.name} ont besoin `);
					continue;
				}
				const hints = (modrinth.current.get(hashes.get(j.file) ?? "")?.dependencies ?? [])
					.filter((d: any) => d.dependency_type === "required" && d.project_id)
					.map((d: any) => String(d.project_id));
				const dl = modrinth.offline ? null : await findDependency(dep, mc, hints);
				const install: ConflictOption | null = dl
					? { id: `install:${dep}`, label: `Installer ${dl.title} ${dl.version.versionNumber}`, actions: [{ type: "install", versionId: dl.version.versionId }] }
					: null;
				issues.push({
					id: key,
					kind: "missing_dependency",
					blocking: true,
					title: `Il manque ${dl?.title ?? dep}`,
					explanation: `${m.name} a besoin de « ${dl?.title ?? dep} » (${wanted}) pour fonctionner, et il n'est pas installé.${
						dl ? "" : modrinth.offline ? " Modrinth est injoignable : impossible de le chercher pour l'instant." : " Il n'a pas été trouvé sur Modrinth pour cette version."
					}`,
					files: [j.file],
					options: [...(install ? [install] : []), removeOption(j)],
					recommended: install?.id ?? `remove:${j.file}`,
				});
				continue;
			}

			if (found.some((p) => satisfies(p.version, predicate))) continue;
			const provider = found[0]!;
			const providerJar = topOf(provider);
			const key = `depver:${j.file}:${dep}`;
			if (seen.has(key)) continue;
			seen.add(key);
			const options: ConflictOption[] = [];
			if (!provider.nested) {
				const u = updateOption(providerJar, `(dernière version pour Minecraft ${mc})`);
				if (u) options.push(u);
			}
			const selfUpdate = updateOption(j, `(dernière version pour Minecraft ${mc})`);
			if (selfUpdate) options.push(selfUpdate);
			options.push(removeOption(j));
			issues.push({
				id: key,
				kind: "wrong_dependency_version",
				blocking: true,
				title: `${m.name} demande une autre version de ${provider.name}`,
				explanation: `${m.name} a besoin de ${provider.name} ${wanted}, mais la version installée est ${provider.version}${
					provider.nested ? ` (incluse dans ${providerJar.mod.name})` : ""
				}.`,
				files: [j.file, providerJar.file],
				options,
				recommended: options[0]?.id ?? null,
			});
		}

		for (const [field, blocking] of [["breaks", true], ["conflicts", false]] as const) {
			for (const [other, predicate] of Object.entries(m[field])) {
				for (const p of providers.get(other) ?? []) {
					const pj = topOf(p);
					if (pj.file === j.file || !satisfies(p.version, predicate)) continue;
					const pair = [j.file, pj.file].sort().join("|");
					if (seen.has(`pair:${pair}`)) continue;
					seen.add(`pair:${pair}`);
					issues.push({
						id: `incompatible:${pair}`,
						kind: "incompatible",
						blocking,
						title: `${m.name} et ${pj.mod.name} ne vont pas ensemble`,
						explanation: blocking
							? `${m.name} indique qu'il ne fonctionne pas avec ${pj.mod.name}${p.nested ? ` (inclus dans ${pj.mod.name})` : ""}. Il faut en supprimer un des deux.`
							: `${m.name} signale des problèmes connus avec ${pj.mod.name}. Le jeu peut démarrer, mais mieux vaut n'en garder qu'un.`,
						files: [j.file, pj.file],
						options: [removeOption(j), removeOption(pj)],
						recommended: null,
					});
				}
			}
		}
	}

	return { minecraftVersion: mc, loaderVersion, modCount: active.length, issues };
}

export type FixResult = { applied: number; failed: { label: string; error: string }[] };

/**
 * Applique des corrections. Dans chaque groupe (= une option choisie), les
 * téléchargements passent d'abord : si l'un échoue, rien n'est supprimé.
 */
export async function applyFixes(profileId: string, groups: { label: string; actions: ConflictAction[] }[]): Promise<FixResult> {
	const modsDir = path.join(instanceDir(profileId), "mods");
	const result: FixResult = { applied: 0, failed: [] };
	const done = new Set<string>();
	for (const group of groups) {
		try {
			const metadata = await loadModsMetadata(profileId, "mod");
			for (const a of group.actions) {
				if (a.type !== "install" || done.has(`i:${a.versionId}`)) continue;
				const raw = await modrinthGet<any>(`/version/${encodeURIComponent(a.versionId)}`, {});
				const version = toModVersion(raw);
				if (!version) throw new Error("version introuvable sur Modrinth");
				const installed = await downloadVersion(profileId, version, "mod");
				// Même nom de fichier que l'ancien : il vient d'être remplacé, il ne faut pas le supprimer.
				done.add(`d:${installed.fileName}`);
				const project = await modrinthGet<any>(`/project/${encodeURIComponent(raw.project_id)}`, {}).catch(() => null);
				metadata[installed.fileName] = {
					...(project?.title ? { name: project.title } : {}),
					...(project?.icon_url ? { iconUrl: project.icon_url } : {}),
					projectId: raw.project_id,
				};
				done.add(`i:${a.versionId}`);
			}
			await saveModsMetadata(profileId, metadata, "mod");
			for (const a of group.actions) {
				if (a.type !== "delete" || done.has(`d:${a.file}`)) continue;
				const file = path.basename(a.file);
				if (!file.toLowerCase().endsWith(".jar")) throw new Error(`fichier refusé: ${file}`);
				const target = resolveInsideRoot(modsDir, file);
				if (!(await removeMod(profileId, file, "mod"))) throw new Error(`${file} introuvable`);
				// removeMod ignore les échecs d'effacement (fichier verrouillé si le jeu tourne).
				if (fs.existsSync(target)) throw new Error(`${file} n'a pas pu être supprimé (le jeu est-il encore ouvert ?)`);
				done.add(`d:${a.file}`);
			}
			result.applied++;
		} catch (err) {
			result.failed.push({ label: group.label, error: err instanceof Error ? err.message : String(err) });
		}
	}
	return result;
}
