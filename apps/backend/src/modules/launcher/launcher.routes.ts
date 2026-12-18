/**
 * Routes /v1/launcher : détection et installation de Java, lancement et
 * annulation d'une partie, statut, journaux du jeu et état de bannissement.
 */
import { Router } from "express";
import { permanentBan } from "./banCheck.js";
import { z } from "zod";
import {
	getGameLogs,
	clearGameLogs,
	getLiteralLogFile,
} from "./launcher.service.js";
import { markProfilePlayed, windowSize } from "../profiles/profiles.store.js";
import { detecteJava, sondeJava } from "./javaDetect.js";
import { sessionDeLancement } from "../auth/auth.session.js";
import { EchecRenouvellement } from "../auth/auth.microsoft.js";
import { ensureJava } from "./javaDownloader.js";
import { instanceDir, paranoiaDataDir } from "./paths.js";
import { env } from "../../config/env.js";
import { checkBan } from "./banCheck.js";
import { addLog } from "./launcher.logs.js";
import { tuningFlags } from "./jvmFlags.js";
import { prepareInstanceOptions } from "./launcher.instance.js";
import { exportProfile } from "../profiles/profiles.store.js";
import { readSettings } from "../settings/settings.store.js";
import { getManifest } from "../catalog/catalog.routes.js";
import { disableInstanceCopies, paranoiaModArtifact } from "../paranoiaMod/paranoiaMod.service.js";
import { minecraftVersionType } from "../catalog/minecraftVersions.js";
import { setIdlePresence, setPlayingPresence } from "../discord/discord.service.js";

export const launcherRouter = Router();

const profileIdSchema = z
	.string()
	.min(1)
	.max(128)
	.regex(/^[A-Za-z0-9._-]+$/);

const playSchema = z.object({
	profileId: profileIdSchema,
	minecraftVersion: z.string().min(1).max(64).regex(/^[A-Za-z0-9._-]+$/),
	ramMb: z.union([z.literal(0), z.number().int().min(512).max(131072)]),
	account: z.object({
		id: z.string().optional(),
		minecraftUuid: z.string().min(1).max(64).regex(/^[A-Za-z0-9-]+$/),
		minecraftUsername: z.string().min(1).max(16),
		accessToken: z.string().min(1).max(4096),
	}),
});

launcherRouter.get("/java", async (_req, res, next) => {
	try {
		return res.json(await detecteJava());
	} catch (err) {
		return next(err);
	}
});

launcherRouter.post("/java/verifier", async (req, res, next) => {
	try {
		const { chemin } = z
			.object({ chemin: z.string().min(1).max(512) })
			.parse(req.body);
		return res.json(await sondeJava(chemin));
	} catch (err) {
		return next(err);
	}
});

launcherRouter.post("/java/install", async (req, res, next) => {
	try {
		const { major } = z
			.object({ major: z.number().int().min(7).max(30) })
			.parse(req.body);
		const install = await ensureJava(
			major,
			paranoiaDataDir(),
			(_text, _percentage) => {},
		);
		const sonde = await sondeJava(install.java, "telecharge par Paranoia");
		return res.json({
			success: true,
			java: sonde ?? {
				chemin: install.java,
				major,
				version: `${major}`,
				vendeur: "Eclipse Adoptium",
				arch: process.arch,
				origine: "telecharge par Paranoia",
			},
		});
	} catch (err) {
		return next(err);
	}
});

launcherRouter.get("/ban", (_req, res) => {
	res.json({ permanent: permanentBan !== null, reason: permanentBan });
});

launcherRouter.get("/logs", (_req, res) => {
	res.json({ logs: getGameLogs() });
});

launcherRouter.get("/logs/file", (req, res) => {
	const profileId =
		typeof req.query.profileId === "string"
			? profileIdSchema.parse(req.query.profileId)
			: undefined;
	const logFile = getLiteralLogFile(profileId);
	res.json(logFile);
});

launcherRouter.post("/logs/clear", (_req, res) => {
	clearGameLogs();
	res.json({ status: "cleared" });
});



// Le lancement lui-même est fait par Tauri (Rust) : ce plan lui donne tout ce qui vit côté Node.
launcherRouter.post("/plan", async (req, res, next) => {
	try {
		const body = playSchema.parse(req.body);
		const account = await sessionDeLancement(body.account);
		const profile = exportProfile(body.profileId);
		if (!profile) return res.status(404).json({ message: `Profile ${body.profileId} not found` });

		markProfilePlayed(body.profileId);
		const manifest = getManifest(profile.minecraftVersion, profile.profileTypeId, profile.graphicsModeId);
		// ParanoiaMod remplace l'ancien mod client là où il couvre la version ; ailleurs, l'ancien reste.
		// toujours redemandé au lancement : une version publiée il y a une minute doit être prise
		const paranoiaMod = await paranoiaModArtifact(profile.minecraftVersion, true);
		const clientMod = paranoiaMod ?? manifest.clientMod ?? null;
		const settings = readSettings();
		const userJvmArgs = settings.jvmArgs.split(/\s+/).filter(Boolean);
		const flags = tuningFlags(8, userJvmArgs);
		const gameDir = instanceDir(body.profileId);
		if (paranoiaMod) disableInstanceCopies(gameDir, addLog);
		await prepareInstanceOptions(gameDir, profile, settings, addLog);

		return res.json({
			profileId: body.profileId,
			minecraftVersion: body.minecraftVersion,
			versionType: await minecraftVersionType(body.minecraftVersion),
			account,
			rootPath: paranoiaDataDir(),
			gameDir,
			javaPath: settings.javaPath.trim(),
			javaMajorHint: manifest.requiredJavaMajor || 0,
			fabricLoaderVersion: manifest.fabricLoaderVersion ?? null,
			artifacts: manifest.artifacts,
			clientMod,
			ramMaxMb: body.ramMb || settings.ramMaxMb,
			ramMinMb: Math.min(settings.ramMinMb, body.ramMb || settings.ramMaxMb),
			...windowSize(profile.resolution, settings),
			fullscreen: settings.fullscreen,
			// le launcher installe et met à jour ParanoiaMod : son auto-update reste coupé
			tuningFlags: paranoiaMod ? [...flags, "-Daurora.managed=true"] : flags,
			userJvmArgs,
			banCheck: Boolean(env.BAN_API_URL),
		});
	} catch (err) {
		if (err instanceof EchecRenouvellement) {
			return res.status(err.definitif ? 401 : 503).json({
				message: err.definitif
					? "Session Microsoft expiree: reconnecte-toi pour jouer."
					: `Session non renouvelee (${err.message}). Reessaie dans un instant.`,
			});
		}
		return next(err);
	}
});

launcherRouter.post("/logs/append", (req, res) => {
	const { lines } = z.object({ lines: z.array(z.string().transform((line) => line.slice(0, 8192))).max(2000) }).parse(req.body);
	for (const line of lines) addLog(line);
	res.json({ status: "ok" });
});

launcherRouter.post("/ban/check", async (req, res) => {
	const { accessToken } = z.object({ accessToken: z.string().min(1).max(4096) }).parse(req.body);
	const reason = await checkBan({ accessToken });
	res.json({ reason, permanent: permanentBan !== null });
});

launcherRouter.post("/presence", (req, res) => {
	const body = z
		.object({ state: z.enum(["playing", "idle"]), version: z.string().max(64).optional(), username: z.string().max(16).optional() })
		.parse(req.body);
	if (body.state === "playing") setPlayingPresence(body.version ?? "", body.username ?? "");
	else setIdlePresence();
	res.json({ status: "ok" });
});
