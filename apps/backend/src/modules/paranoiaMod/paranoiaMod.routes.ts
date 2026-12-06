/**
 * Routes des modules ParanoiaMod d'une instance et des préréglages de modules.
 */
import { Router } from "express";
import { z } from "zod";
import {
	applyPreset,
	deletePreset,
	listPresets,
	modManifest,
	readInstanceModules,
	savePresetFrom,
	setModulesEnabled,
} from "./paranoiaMod.service.js";

export const paranoiaModRouter = Router();

paranoiaModRouter.get("/", async (_req, res, next) => {
	try {
		const m = await modManifest();
		res.json(m ? { version: m.version, minecraftVersions: m.minecraft } : { version: null, minecraftVersions: [] });
	} catch (e) {
		next(e);
	}
});

paranoiaModRouter.get("/instances/:profileId/modules", (req, res) => {
	res.json(readInstanceModules(req.params.profileId));
});

const patchSchema = z.object({ changes: z.record(z.string().max(64), z.boolean()) });
paranoiaModRouter.patch("/instances/:profileId/modules", (req, res) => {
	const { changes } = patchSchema.parse(req.body);
	try {
		res.json(setModulesEnabled(req.params.profileId, changes));
	} catch (e) {
		res.status(409).json({ message: e instanceof Error ? e.message : String(e) });
	}
});

paranoiaModRouter.get("/presets", (_req, res) => {
	res.json(listPresets());
});

const presetSchema = z.object({ profileId: z.string().min(1), name: z.string().trim().min(1).max(40) });
paranoiaModRouter.post("/presets", (req, res) => {
	const { profileId, name } = presetSchema.parse(req.body);
	try {
		res.json(savePresetFrom(profileId, name));
	} catch (e) {
		res.status(409).json({ message: e instanceof Error ? e.message : String(e) });
	}
});

paranoiaModRouter.delete("/presets/:id", (req, res) => {
	deletePreset(req.params.id);
	res.json({ status: "deleted" });
});

paranoiaModRouter.post("/instances/:profileId/presets/:presetId/apply", (req, res) => {
	try {
		res.json(applyPreset(req.params.profileId, req.params.presetId));
	} catch (e) {
		res.status(409).json({ message: e instanceof Error ? e.message : String(e) });
	}
});
