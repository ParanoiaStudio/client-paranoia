/**
 * Routes /v1/settings : lecture et écriture des réglages du launcher.
 */
import { Router } from "express";
import { readSettings, writeSettings } from "./settings.store.js";

export const settingsRouter = Router();

settingsRouter.get("/", (_req, res) => {
  res.json(readSettings());
});

settingsRouter.put("/", (req, res) => {
  res.json(writeSettings(req.body));
});
