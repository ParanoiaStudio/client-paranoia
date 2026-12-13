/**
 * Routes /v1/mods : recherche, fiche projet, versions, installation d'un
 * mod ou d'un modpack et liste des contenus installés.
 */
import { Router } from "express";
import { z } from "zod";
import { exportProfile } from "../profiles/profiles.store.js";
import { ModpackError, installModpack } from "./modpacks.service.js";
import { UnknownArchiveError } from "../profiles/archive.importer.js";
import { getManifest } from "../catalog/catalog.routes.js";
import { analyzeInstance, applyFixes, resolveLoaderVersion } from "./modConflicts.js";
import {
  getProject,
  installMod,
  listInstalledMods,
  listProjectVersions,
  removeMod,
  searchMods,
  toggleMod,
  ModToggleConflictError,
  type ModContentType,
} from "./modrinth.service.js";

export const modsRouter = Router();

const searchSchema = z.object({
  query: z.string().max(120).default(""),
  gameVersion: z.string().max(32).optional(),
  loader: z.string().max(32).optional(),
  projectType: z.enum(["mod", "shader", "resourcepack", "datapack", "modpack"]).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(1000).default(0),
});

const installSchema = z.object({
  profileId: z.string().min(1),
  projectId: z.string().min(1),
  versionId: z.string().min(1),
  gameVersion: z.string().max(32).optional(),
  loader: z.string().max(32).optional(),
  projectType: z.enum(["mod", "shader", "resourcepack", "datapack"]).optional(),
});

modsRouter.get("/search", async (req, res, next) => {
  try {
    const params = searchSchema.parse(req.query);
    return res.json(await searchMods(params));
  } catch (err) {
    return next(err);
  }
});

modsRouter.get("/projects/:projectId", async (req, res, next) => {
  try {
    return res.json(await getProject(req.params.projectId));
  } catch (err) {
    return next(err);
  }
});

modsRouter.get("/projects/:projectId/versions", async (req, res, next) => {
  try {
    const gameVersion =
      typeof req.query.gameVersion === "string" ? req.query.gameVersion : undefined;
    const loader =
      typeof req.query.loader === "string" ? req.query.loader : undefined;

    return res.json(
      await listProjectVersions(req.params.projectId, { gameVersion, loader }),
    );
  } catch (err) {
    return next(err);
  }
});

modsRouter.post("/install", async (req, res, next) => {
  try {
    const body = installSchema.parse(req.body);

    if (!exportProfile(body.profileId)) {
      return res.status(404).json({ message: "profile not found" });
    }

    return res.status(201).json(await installMod(body));
  } catch (err) {
    return next(err);
  }
});

const modpackSchema = z.object({
  projectId: z.string().min(1),
  versionId: z.string().min(1).optional(),
  gameVersion: z.string().max(32).optional(),
  name: z.string().min(1).max(80).optional(),
});

modsRouter.post("/modpacks/install", async (req, res, next) => {
  try {
    const { profile, warnings } = await installModpack(modpackSchema.parse(req.body));
    return res.status(201).json({ ...profile, warnings });
  } catch (err) {
    if (err instanceof ModpackError || err instanceof UnknownArchiveError) {
      return res.status(422).json({ message: err.message });
    }
    return next(err);
  }
});

modsRouter.get("/installed/:profileId", async (req, res, next) => {
  try {
    if (!exportProfile(req.params.profileId)) {
      return res.status(404).json({ message: "profile not found" });
    }
    const type = (req.query.type as ModContentType) || "mod";
    return res.json(await listInstalledMods(req.params.profileId, type));
  } catch (err) {
    return next(err);
  }
});

modsRouter.post("/installed/:profileId/:fileName/toggle", async (req, res, next) => {
  try {
    const type = ((req.body?.type ?? req.query?.type) as ModContentType) || "mod";
    const updated = await toggleMod(req.params.profileId, req.params.fileName, type);
    if (!updated) {
      return res.status(404).json({ message: "mod not found" });
    }
    return res.json(updated);
  } catch (err) {
    if (err instanceof ModToggleConflictError) return res.status(409).json({ message: err.message });
    return next(err);
  }
});

modsRouter.delete("/installed/:profileId/:fileName", async (req, res, next) => {
  try {
    const type = (req.query.type as ModContentType) || "mod";
    const removed = await removeMod(req.params.profileId, req.params.fileName, type);
    if (!removed) {
      return res.status(404).json({ message: "mod not found" });
    }
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
});

// Conflits de mods d'une instance, vérifiés avant chaque lancement.
modsRouter.get("/conflicts/:profileId", async (req, res, next) => {
  try {
    const profile = exportProfile(req.params.profileId);
    if (!profile) {
      return res.status(404).json({ message: "profile not found" });
    }
    const manifest = getManifest(profile.minecraftVersion, profile.profileTypeId, profile.graphicsModeId);
    const loader = resolveLoaderVersion(profile.minecraftVersion, manifest.fabricLoaderVersion);
    // Modrinth ne sert qu'à proposer des correctifs : inutile de l'interroger si rien n'est à corriger.
    const quick = await analyzeInstance(profile.id, profile.minecraftVersion, loader, false);
    return res.json(quick.issues.length ? await analyzeInstance(profile.id, profile.minecraftVersion, loader) : quick);
  } catch (err) {
    return next(err);
  }
});

const fixSchema = z.object({
  groups: z
    .array(
      z.object({
        label: z.string().max(300),
        actions: z
          .array(
            z.discriminatedUnion("type", [
              z.object({ type: z.literal("delete"), file: z.string().min(1).max(255) }),
              z.object({ type: z.literal("install"), versionId: z.string().regex(/^[A-Za-z0-9]{1,64}$/) }),
            ]),
          )
          .max(50),
      }),
    )
    .max(100),
});

modsRouter.post("/conflicts/:profileId/fix", async (req, res, next) => {
  try {
    if (!exportProfile(req.params.profileId)) {
      return res.status(404).json({ message: "profile not found" });
    }
    const body = fixSchema.parse(req.body);
    return res.json(await applyFixes(req.params.profileId, body.groups));
  } catch (err) {
    return next(err);
  }
});
