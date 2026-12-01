/**
 * Route /v1/users/lookup : pour une liste d'UUID, renvoie les cosmétiques
 * équipés et le statut en ligne (utilisé par le mod client pour afficher les capes).
 */
import { Router } from "express";
import { z } from "zod";

import { env } from "../../config/env.js";
import { normalizeUuid } from "../../lib/uuid.js";
import { requireToken } from "../auth/requireToken.js";
import { equippedFor } from "../cosmetics/cosmetics.store.js";
import { isOnline } from "../presence/presence.store.js";

export const usersRouter = Router();

const lookupSchema = z.object({
  uuids: z.array(z.string()).max(env.LOOKUP_MAX_UUIDS),
});

usersRouter.post("/lookup", requireToken, (req, res) => {
  const parsed = lookupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Requete invalide" });
    return;
  }

  const users: string[] = [];
  const cosmetics: Record<string, string[]> = {};

  const asked = new Set<string>();
  for (const raw of parsed.data.uuids) {
    const uuid = normalizeUuid(raw);
    if (uuid) {
      asked.add(uuid);
    }
  }

  for (const uuid of asked) {
    if (!isOnline(uuid)) {
      continue;
    }

    users.push(uuid);

    const worn = equippedFor(uuid);
    if (worn.length > 0) {
      cosmetics[uuid] = worn;
    }
  }

  res.json({ users, cosmetics });
});
