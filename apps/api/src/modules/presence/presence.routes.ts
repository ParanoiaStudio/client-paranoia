/**
 * Routes /v1/presence : battement de cœur d'un joueur connecté et nombre de
 * joueurs en ligne.
 */
import { Router } from "express";

import { env } from "../../config/env.js";
import { requireToken } from "../auth/requireToken.js";
import { onlineCount, touch } from "./presence.store.js";

export const presenceRouter = Router();

presenceRouter.post("/heartbeat", requireToken, (req, res) => {
  touch(req.profile!.uuid);

  res.json({ intervalSeconds: env.HEARTBEAT_INTERVAL_SECONDS });
});

presenceRouter.get("/count", (_req, res) => {
  res.json({ online: onlineCount() });
});
