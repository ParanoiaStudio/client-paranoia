/**
 * Routes /v1/cosmetics du backend local : relaient vers l'API Paranoia en
 * ajoutant le jeton du compte choisi (catalogue, profil, achat, équipement).
 */
import { Router } from "express";
import { z } from "zod";

import { listAccounts, type StoredAccount } from "../auth/accounts.store.js";
import {
  fetchCatalog,
  fetchProfile,
  ParanoiaApiError,
  purchase,
  setEquipped,
} from "./paranoiaApi.js";

export const cosmeticsRouter = Router();

function resolveAccount(accountId: unknown): StoredAccount | null {
  const accounts = listAccounts();
  if (typeof accountId === "string" && accountId.length > 0) {
    return accounts.find((account) => account.id === accountId) ?? null;
  }
  return accounts[0] ?? null;
}

function fail(res: Parameters<Parameters<Router["get"]>[1]>[1], err: unknown): void {
  if (err instanceof ParanoiaApiError) {
    res.status(err.status === 401 ? 502 : err.status).json({ error: err.message });
    return;
  }

  res.status(502).json({
    error: "Service Paranoia injoignable. Reessaie dans un instant.",
  });
}

cosmeticsRouter.get("/catalog", async (_req, res) => {
  try {
    res.json(await fetchCatalog());
  } catch (err) {
    fail(res, err);
  }
});

cosmeticsRouter.get("/me", async (req, res) => {
  const account = resolveAccount(req.query.accountId);
  if (!account) {
    res.status(409).json({ error: "Aucun compte Minecraft connecte" });
    return;
  }

  try {
    res.json(await fetchProfile(account));
  } catch (err) {
    fail(res, err);
  }
});

const purchaseSchema = z.object({ id: z.string().min(1), accountId: z.string().optional() });

cosmeticsRouter.post("/purchase", async (req, res) => {
  const parsed = purchaseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Requete invalide" });
    return;
  }

  const account = resolveAccount(parsed.data.accountId);
  if (!account) {
    res.status(409).json({ error: "Aucun compte Minecraft connecte" });
    return;
  }

  try {
    res.json(await purchase(account, parsed.data.id));
  } catch (err) {
    fail(res, err);
  }
});

const equipSchema = z.object({
  ids: z.array(z.string()).max(16),
  accountId: z.string().optional(),
});

cosmeticsRouter.put("/equipped", async (req, res) => {
  const parsed = equipSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Requete invalide" });
    return;
  }

  const account = resolveAccount(parsed.data.accountId);
  if (!account) {
    res.status(409).json({ error: "Aucun compte Minecraft connecte" });
    return;
  }

  try {
    res.json(await setEquipped(account, parsed.data.ids));
  } catch (err) {
    fail(res, err);
  }
});
