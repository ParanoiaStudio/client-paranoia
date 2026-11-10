/**
 * Routes /v1/cosmetics : catalogue, profil du joueur (solde, possédés,
 * équipés), achat et équipement (un objet par type, 16 maximum).
 */
import { Router } from "express";
import { z } from "zod";

import { requireToken } from "../auth/requireToken.js";
import {
  balanceOf,
  catalogItems,
  equippedFor,
  isAdmin,
  itemById,
  ownedBy,
} from "./cosmetics.store.js";
import { mutate } from "./state.store.js";

export const cosmeticsRouter = Router();

cosmeticsRouter.get("/catalog", (_req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  res.json(catalogItems());
});

cosmeticsRouter.get("/me", requireToken, (req, res) => {
  const uuid = req.profile!.uuid;

  res.json({
    uuid,
    username: req.profile!.username,
    balance: balanceOf(uuid),
    admin: isAdmin(uuid),
    owned: ownedBy(uuid),
    equipped: equippedFor(uuid),
  });
});

const purchaseSchema = z.object({ id: z.string().min(1) });

cosmeticsRouter.post("/purchase", requireToken, (req, res) => {
  const parsed = purchaseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Requete invalide" });
    return;
  }

  const uuid = req.profile!.uuid;
  const item = itemById(parsed.data.id);
  if (!item) {
    res.status(404).json({ error: "Cosmetique inconnu" });
    return;
  }

  if (ownedBy(uuid).includes(item.id)) {
    res.json({ balance: balanceOf(uuid), owned: ownedBy(uuid), deja: true });
    return;
  }

  const admin = isAdmin(uuid);
  const balance = balanceOf(uuid);

  if (!admin && (balance ?? 0) < item.price) {
    res.status(402).json({ error: "Paracoins insuffisants", balance, price: item.price });
    return;
  }

  mutate(uuid, (current) => ({
    ...current,
    spent: admin ? current.spent : current.spent + item.price,
    owned: [...current.owned, item.id],
  }));

  res.json({ balance: balanceOf(uuid), owned: ownedBy(uuid) });
});

const equipSchema = z.object({ ids: z.array(z.string()).max(16) });

cosmeticsRouter.put("/equipped", requireToken, (req, res) => {
  const parsed = equipSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Requete invalide" });
    return;
  }

  const uuid = req.profile!.uuid;
  const owned = new Set(ownedBy(uuid));
  const parType = new Map<string, string>();

  for (const id of parsed.data.ids) {
    const item = itemById(id);
    if (!item) {
      res.status(404).json({ error: `Cosmetique inconnu: ${id}` });
      return;
    }
    if (!owned.has(id)) {
      res.status(403).json({ error: `Cosmetique non possede: ${id}` });
      return;
    }
    parType.set(item.type, id);
  }

  mutate(uuid, (current) => ({ ...current, equipped: [...parType.values()] }));
  res.json({ equipped: equippedFor(uuid) });
});

cosmeticsRouter.delete("/equipped", requireToken, (req, res) => {
  const uuid = req.profile!.uuid;
  const type = typeof req.query.type === "string" ? req.query.type : null;

  const kept = type
    ? equippedFor(uuid).filter((id) => itemById(id)?.type !== type)
    : [];

  mutate(uuid, (current) => ({ ...current, equipped: kept }));
  res.json({ equipped: equippedFor(uuid) });
});
