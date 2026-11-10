/**
 * Routes /v1/auth du backend : URL de connexion Microsoft, callback,
 * liste des comptes, suppression et renouvellement d'un compte.
 */
import { Router } from "express";
import { z } from "zod";
import {
  getMicrosoftAuthorizeUrl,
  completeMicrosoftCallback,
  EchecRenouvellement,
} from "./auth.microsoft.js";
import { sessionUtilisable } from "./auth.session.js";
import { checkBan, permanentBan } from "../launcher/banCheck.js";
import { createAuthState, consumeAuthState, safeEquals } from "./auth.state.js";
import {
  deleteAccount,
  listAccounts,
  saveAccount,
} from "./accounts.store.js";

export const authRouter = Router();

const ALLOWED_REDIRECT_URIS = new Set([
  "https://login.live.com/oauth20_desktop.srf",
]);

const callbackSchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
  redirectUri: z.string().url(),
});

authRouter.get("/microsoft/url", (req, res, next) => {
  try {
    const redirectUri = req.query.redirectUri;
    if (typeof redirectUri !== "string" || redirectUri.length === 0) {
      return res.status(400).json({ message: "Missing redirectUri" });
    }

    if (!ALLOWED_REDIRECT_URIS.has(redirectUri)) {
      return res.status(400).json({ message: "redirectUri not allowed" });
    }

    const state = createAuthState(redirectUri);
    return res.json(getMicrosoftAuthorizeUrl(redirectUri, state));
  } catch (err) {
    return next(err);
  }
});

authRouter.post("/microsoft/callback", async (req, res, next) => {
  try {
    const body = callbackSchema.parse(req.body);

    const issued = consumeAuthState(body.state);
    if (!issued || !safeEquals(issued.redirectUri, body.redirectUri)) {
      return res
        .status(400)
        .json({ message: "invalid or expired authentication state" });
    }

    const tokens = await completeMicrosoftCallback({
      code: body.code,
      state: body.state,
      redirectUri: body.redirectUri,
    });

    const account = saveAccount(tokens);
    const reason = await checkBan(account);
    if (reason) {
      deleteAccount(account.id);
      return res.status(403).json({ banned: true, message: `Vous êtes banni. Raison : ${reason}`, reason, permanent: permanentBan !== null });
    }
    return res.json(account);
  } catch (err) {
    return next(err);
  }
});

authRouter.get("/accounts", (_req, res) => {
  return res.json(listAccounts());
});

authRouter.delete("/accounts/:id", (req, res) => {
  if (!deleteAccount(req.params.id)) {
    return res.status(404).json({ message: "account not found" });
  }
  return res.status(204).send();
});

authRouter.post("/accounts/:id/refresh", async (req, res, next) => {
  try {
    const session = await sessionUtilisable(req.params.id);
    if (!session) {
      return res.status(404).json({ message: "account not found" });
    }
    const reason = await checkBan(session);
    if (reason) {
      return res.status(403).json({ banned: true, message: `Vous êtes banni. Raison : ${reason}`, reason, permanent: permanentBan !== null });
    }
    return res.json(session);
  } catch (err) {
    if (err instanceof EchecRenouvellement) {
      if (err.definitif) {
        return res
          .status(401)
          .json({ message: "session expired, sign in again" });
      }
      return res.status(503).json({
        message: `session non renouvelee: ${err.message}`,
        retriable: true,
      });
    }
    return next(err);
  }
});
