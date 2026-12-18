/**
 * Routes /v1/cosmetics : catalogue, profil du joueur (solde, possédés,
 * équipés), achat et équipement (un objet par type, 16 maximum).
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import express, { Router } from "express";
import { z } from "zod";

import { env } from "../../config/env.js";
import { requireAdmin } from "../event/event.routes.js";

import { requireToken } from "../auth/requireToken.js";
import {
  balanceOf,
  catalogItems,
  equippedFor,
  isAdmin,
  itemById,
  loadCosmetics,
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

/* Publication par l'admin (x-admin-key): image + entrée dans cosmetics.json, rechargé aussitôt. */
const TYPES = ["cape", "wings", "halo", "hat", "particle", "emote", "back", "pet", "shield"] as const;
const RARITIES = ["common", "rare", "epic", "legendary"] as const;

const publishSchema = z.object({
  id: z.string().regex(/^[a-z0-9_]{2,40}$/),
  type: z.enum(TYPES),
  name: z.string().trim().min(1).max(64),
  rarity: z.enum(RARITIES),
  price: z.coerce.number().int().min(0).max(1_000_000),
});

function imageExt(b: Buffer): "png" | "jpg" | "webp" | null {
  if (b.length > 12 && b.toString("latin1", 1, 4) === "PNG") return "png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8) return "jpg";
  if (b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}

// shortcut: lecture-modification-écriture sans verrou, une seule instance et un seul admin à la fois.
function editFile(change: (items: Record<string, unknown>[]) => Record<string, unknown>[]): void {
  const path = resolve(env.COSMETICS_FILE);
  const data = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  data.items = change(Array.isArray(data.items) ? data.items : []);
  writeFileSync(path, JSON.stringify(data, null, 2));
  loadCosmetics();
}

cosmeticsRouter.put(
  "/admin/item",
  requireAdmin,
  express.raw({ type: () => true, limit: "3mb" }),
  (req, res) => {
    const parsed = publishSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: "Parametres invalides (id, type, name, rarity, price)" });
      return;
    }
    const body = req.body as Buffer;
    const ext = Buffer.isBuffer(body) ? imageExt(body) : null;
    if (!ext || !Buffer.isBuffer(body)) {
      res.status(422).json({ error: "Image png, jpg ou webp attendue (3 Mo max)" });
      return;
    }
    const item = parsed.data;
    for (const old of ["png", "jpg", "webp"]) rmSync(join(resolve(env.COSMETICS_ASSETS_DIR), `${item.id}.${old}`), { force: true });
    writeFileSync(join(resolve(env.COSMETICS_ASSETS_DIR), `${item.id}.${ext}`), body);
    const url = `${env.COSMETICS_PUBLIC_URL}/cosmetics/${item.id}.${ext}`;
    const entry = { ...item, previewUrl: url, textureUrl: url };
    editFile((items) => [...items.filter((i) => i.id !== item.id), entry]);
    res.json({ item: entry });
  },
);

cosmeticsRouter.delete("/admin/item", requireAdmin, (req, res) => {
  const id = String(req.query.id ?? "");
  if (!itemById(id)) {
    res.status(404).json({ error: "Cosmetique inconnu" });
    return;
  }
  for (const ext of ["png", "jpg", "webp"]) rmSync(join(resolve(env.COSMETICS_ASSETS_DIR), `${id}.${ext}`), { force: true });
  editFile((items) => items.filter((i) => i.id !== id));
  res.json({ ok: true });
});
