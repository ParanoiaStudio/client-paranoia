/**
 * Routes /v1/cosmetics du backend local : relaient vers l'API Paranoia en
 * ajoutant le jeton du compte choisi (catalogue, profil, achat, équipement).
 */
import { Router } from "express";
import { z } from "zod";

import { activeAccountId, listAccounts, type StoredAccount } from "../auth/accounts.store.js";
import { sessionUtilisable } from "../auth/auth.session.js";
import {
  fetchCatalog,
  fetchProfile,
  ParanoiaApiError,
  purchase,
  setEquipped,
} from "./paranoiaApi.js";

export const cosmeticsRouter = Router();

async function resolveAccount(accountId: unknown): Promise<StoredAccount | null> {
  const accounts = listAccounts();
  const chosen =
    typeof accountId === "string" && accountId.length > 0
      ? accounts.find((account) => account.id === accountId)
      : (accounts.find((account) => account.id === activeAccountId()) ?? accounts[0]);
  if (!chosen) return null;
  // jeton expiré : renouvelé avant d'appeler l'API ; en cas d'échec, l'API répondra elle-même
  return sessionUtilisable(chosen.id).catch(() => chosen);
}

function fail(res: Parameters<Parameters<Router["get"]>[1]>[1], err: unknown): void {
  if (err instanceof ParanoiaApiError) {
    res.status(err.status === 401 ? 502 : err.status).json({ message: err.message });
    return;
  }

  res.status(502).json({
    message: "Service Paranoia injoignable. Reessaie dans un instant.",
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
  const account = await resolveAccount(req.query.accountId);
  if (!account) {
    res.status(409).json({ message: "Aucun compte Minecraft connecte" });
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
    res.status(400).json({ message: "Requete invalide" });
    return;
  }

  const account = await resolveAccount(parsed.data.accountId);
  if (!account) {
    res.status(409).json({ message: "Aucun compte Minecraft connecte" });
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
    res.status(400).json({ message: "Requete invalide" });
    return;
  }

  const account = await resolveAccount(parsed.data.accountId);
  if (!account) {
    res.status(409).json({ message: "Aucun compte Minecraft connecte" });
    return;
  }

  try {
    res.json(await setEquipped(account, parsed.data.ids));
  } catch (err) {
    fail(res, err);
  }
});
