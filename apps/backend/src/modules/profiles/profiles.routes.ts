/**
 * Routes /v1/profiles : liste, création, import, export, duplication,
 * favori, modification, suppression, dossier de l'instance et import des touches.
 */
import { Router } from "express";
import { z } from "zod";
import { ensureInstanceLayout, instanceDir } from "../launcher/paths.js";
import { ensureFabricApi } from "../launcher/fabricApi.js";
import { importProfilesFromPaths } from "./profiles.import.js";
import { importArchive, UnknownArchiveError } from "./archive.importer.js";
import { describeSource, inspectSourceInstance } from "./sourceInstance.js";
import { importKeybinds, KeybindImportError } from "./keybinds.service.js";
import { basename, dirname, join } from "node:path";
import { cp, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import axios from "axios";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { ensurePerformanceMods } from "../launcher/performanceMods.js";
import {
	createProfile,
	deleteProfile,
	duplicateProfile,
	exportProfile,
	importProfile,
	listProfiles,
	setFavorite,
	updateProfile,
} from "./profiles.store.js";
import { logger } from "../../logger.js";

export const profilesRouter = Router();

const identifierSchema = z.string().min(1).max(64).regex(/^[A-Za-z0-9._-]+$/);

const profileCreateSchema = z.object({
	name: z.string().min(1).max(64),
	minecraftVersion: identifierSchema,
	profileTypeId: identifierSchema,
	graphicsModeId: identifierSchema,
	ramMb: z.union([z.literal(0), z.number().int().min(1024).max(65536)]).default(0),
	resolution: z.union([z.literal(""), z.string().min(3).max(32)]).default(""),
	optionsTxtPath: z.string().max(1024).optional(),
});

const profilePatchSchema = profileCreateSchema.partial();

// Re-téléchargés par le launcher ou sans intérêt : des Go à ne pas recopier depuis .minecraft.
const NOT_INSTANCE_DATA = new Set(["versions", "assets", "libraries", "runtime", "webcache", "webcache2", "logs", "crash-reports", "downloads"]);

/** Copie entrée par entrée, pour qu'un fichier verrouillé n'interrompe pas tout. Rend les échecs. */
async function copyInstanceData(source: string, target: string): Promise<string[]> {
	const failed: string[] = [];
	for (const name of await readdir(source)) {
		if (NOT_INSTANCE_DATA.has(name)) continue;
		await cp(join(source, name), join(target, name), { recursive: true, force: false }).catch((err) => {
			logger.warn({ err }, `[Profils] copie impossible: ${name}`);
			failed.push(name);
		});
	}
	return failed;
}

profilesRouter.get("/", (_req, res) => {
	res.json(listProfiles());
});

profilesRouter.post("/import-paths", async (req, res) => {
	logger.info({ body: req.body }, "[Import] Requête reçue sur /import-paths");
	try {
		const { paths } = req.body;
		if (!Array.isArray(paths)) {
			console.error("[Import] Erreur: paths n'est pas un tableau");
			return res.status(400).json({ message: "paths array required" });
		}
		logger.info({ paths }, "[Import] Chemins à importer");
		const warnings = await importProfilesFromPaths(paths);
		logger.info("[Import] Import terminé avec succès !");
		res.json({ success: true, warnings });
	} catch (err) {
		logger.error({ err }, "[Import] Erreur");
		res
			.status(500)
			.json({ message: err instanceof Error ? err.message : String(err) });
	}
});


async function prepareInstance(
	profile: { id: string; minecraftVersion: string },
	options: { fabricApi?: boolean; performanceMods?: boolean } = {},
): Promise<void> {
	const { fabricApi = true, performanceMods = true } = options;
	await ensureInstanceLayout(profile.id);

	if (fabricApi) void ensureFabricApi(
		instanceDir(profile.id),
		profile.minecraftVersion,
		() => {},
	)
		.then((installed) => {
			logger.info(
				installed
					? `[Profils] Fabric API pret pour ${profile.id}`
					: `[Profils] pas de Fabric API pour Minecraft ${profile.minecraftVersion}`,
			);
		})
		.catch((err) => {
			console.warn(
				`[Profils] Fabric API non installe pour ${profile.id}:`,
				err,
			);
		});

	if (performanceMods) void ensurePerformanceMods(
		profile.id,
		instanceDir(profile.id),
		profile.minecraftVersion,
	).catch((err) => {
		console.warn(
			`[Profils] mods d'optimisation non installes pour ${profile.id}:`,
			err,
		);
	});
}

profilesRouter.post("/", async (req, res, next) => {
	try {
		const input = profileCreateSchema.parse(req.body);
		const profile = createProfile(input);
		await prepareInstance(profile);
		return res.status(201).json(profile);
	} catch (err) {
		return next(err);
	}
});

profilesRouter.get("/:id/folder", async (req, res) => {
	const profile = exportProfile(req.params.id);
	if (!profile) {
		return res.status(404).json({ message: "profile not found" });
	}

	await ensureInstanceLayout(profile.id);
	return res.json({ path: instanceDir(profile.id) });
});

profilesRouter.patch("/:id", (req, res) => {
	const patch = profilePatchSchema.parse(req.body) as any;
	const profile = updateProfile(req.params.id, patch);
	if (!profile) {
		return res.status(404).json({ message: "profile not found" });
	}

	if (patch.minecraftVersion) {
		void prepareInstance(profile);
	}

	return res.json(profile);
});

profilesRouter.delete("/:id", (req, res) => {
	const deleted = deleteProfile(req.params.id);
	if (!deleted) {
		return res.status(404).json({ message: "profile not found" });
	}

	return res.status(204).send();
});

profilesRouter.post("/:id/duplicate", async (req, res, next) => {
	try {
		const duplicated = duplicateProfile(req.params.id);
		if (!duplicated) {
			return res.status(404).json({ message: "profile not found" });
		}

		const sourceDir = instanceDir(req.params.id);
		const targetDir = instanceDir(duplicated.id);
		if (existsSync(sourceDir)) {
			try {
				await cp(sourceDir, targetDir, { recursive: true });
			} catch (e) {
				logger.warn({ err: e }, "[Profils] Erreur copie dossier instance");
			}
		}

		await prepareInstance(duplicated);
		return res.status(201).json(duplicated);
	} catch (err) {
		return next(err);
	}
});

profilesRouter.post("/:id/favorite", (req, res) => {
	const favorite = setFavorite(req.params.id);
	if (!favorite) {
		return res.status(404).json({ message: "profile not found" });
	}

	return res.json(favorite);
});

profilesRouter.get("/:id/export", (req, res) => {
	const profile = exportProfile(req.params.id);
	if (!profile) {
		return res.status(404).json({ message: "profile not found" });
	}

	return res.json(profile);
});



profilesRouter.post("/import-archive", async (req, res, next) => {
	try {
		const { archivePath } = req.body;
		if (!archivePath) {
			return res.status(400).json({ message: "archivePath is required" });
		}
		const { profile, warnings } = await importArchive(archivePath);
		return res.status(201).json({ ...profile, warnings });
	} catch (err) {
		if (err instanceof UnknownArchiveError) {
			return res.status(422).json({ message: err.message });
		}
		return next(err);
	}
});


profilesRouter.post("/import-url", async (req, res, next) => {
	let url: URL;
	try {
		url = new URL(String(req.body?.url));
	} catch {
		return res.status(400).json({ message: "Lien invalide" });
	}
	if (url.protocol !== "https:") {
		return res.status(400).json({ message: "Seuls les liens https sont acceptes" });
	}

	const file = join(tmpdir(), `paranoia-${randomUUID()}.mrpack`);
	try {
		const { data } = await axios.get<ArrayBuffer>(url.href, {
			responseType: "arraybuffer",
			timeout: 60_000,
			maxContentLength: 256 * 1024 * 1024,
		});
		writeFileSync(file, Buffer.from(data));
		const { profile, warnings } = await importArchive(file);
		return res.status(201).json({ ...profile, warnings });
	} catch (err) {
		if (err instanceof UnknownArchiveError) {
			return res.status(422).json({ message: err.message });
		}
		return next(err);
	} finally {
		rmSync(file, { force: true });
	}
});

profilesRouter.post("/inspect-sources", (req, res, next) => {
	try {
		const { paths } = z
			.object({ paths: z.array(z.string().max(1024)).max(300) })
			.parse(req.body);

		res.json(
			paths
				.filter((p) => basename(p) === "options.txt" && existsSync(p))
				.map((p) => describeSource(p)),
		);
	} catch (err) {
		next(err);
	}
});

const keybindsSchema = z
	.object({
		sourceProfileId: z.string().optional(),
		sourceOptionsPath: z.string().optional(),
	})
	.refine((v) => v.sourceProfileId || v.sourceOptionsPath, {
		message: "sourceProfileId ou sourceOptionsPath requis",
	});

profilesRouter.post("/:id/import-keybinds", (req, res, next) => {
	try {
		const profile = exportProfile(req.params.id);
		if (!profile) {
			return res.status(404).json({ message: "Profil introuvable" });
		}

		const input = keybindsSchema.parse(req.body);
		const sourceOptions = input.sourceProfileId
			? join(instanceDir(input.sourceProfileId), "options.txt")
			: (input.sourceOptionsPath as string);

		const result = importKeybinds(instanceDir(profile.id), sourceOptions);
		return res.json(result);
	} catch (err) {
		if (err instanceof KeybindImportError) {
			return res.status(422).json({ message: err.message });
		}
		return next(err);
	}
});

profilesRouter.post("/migrate", async (req, res, next) => {
	try {
		const input = profileCreateSchema.parse(req.body);
		const optionsPath = input.optionsTxtPath;
		if (!optionsPath) {
			return res
				.status(400)
				.json({ message: "optionsTxtPath is required for migration" });
		}

		const detected = inspectSourceInstance(optionsPath);
		const profile = createProfile({
			...input,
			name: detected.name ?? input.name,
			minecraftVersion: detected.minecraftVersion ?? input.minecraftVersion,
			profileTypeId: detected.profileTypeId ?? input.profileTypeId,
		});
		await ensureInstanceLayout(profile.id);
		const instDir = instanceDir(profile.id);

		const sourceDir = dirname(optionsPath);
		const failed = await copyInstanceData(sourceDir, instDir);

		await prepareInstance(profile, {
			fabricApi: profile.profileTypeId === "fabric",
			performanceMods: false,
		});
		const warnings = detected.unsupportedLoader
			? [`Le loader ${detected.unsupportedLoader} n'est pas gere: les mods de cette instance ne chargeront pas.`]
			: [];
		if (failed.length) warnings.push(`Non copie (fichier verrouille ou illisible) : ${failed.join(", ")}`);
		return res.status(201).json({ ...profile, warnings });
	} catch (err) {
		return next(err);
	}
});

profilesRouter.post("/import", async (req, res, next) => {
	try {
		const input = profileCreateSchema.parse(req.body);
		const profile = importProfile(input);
		await prepareInstance(profile);
		return res.status(201).json(profile);
	} catch (err) {
		return next(err);
	}
});
