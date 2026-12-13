/**
 * Routes /v1/auth du backend : URL de connexion Microsoft, callback,
 * liste des comptes, suppression et renouvellement d'un compte.
 */
import { Router, type Response } from "express";
import { z } from "zod";
import {
  getMicrosoftAuthorizeUrl,
  completeMicrosoftCallback,
  startDeviceLogin,
  pollDeviceLogin,
  EchecRenouvellement,
  type MinecraftAccountTokens,
} from "./auth.microsoft.js";
import { sessionUtilisable } from "./auth.session.js";
import { logToFile } from "../launcher/launcher.logs.js";
import { paranoiaDataDir } from "../launcher/paths.js";
import { checkBan, permanentBan } from "../launcher/banCheck.js";
import { createAuthState, consumeAuthState, safeEquals } from "./auth.state.js";
import {
  activeAccountId,
  deleteAccount,
  listAccounts,
  saveAccount,
  setActiveAccountId,
} from "./accounts.store.js";

export const authRouter = Router();

const ALLOWED_REDIRECT_URIS = new Set([
  "https://login.live.com/oauth20_desktop.srf",
]);

const logAuth = (msg: string) => logToFile(paranoiaDataDir(), `[AUTH] ${msg}`);

const callbackSchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
  redirectUri: z.string().url(),
});

/** Enregistre le compte qui vient de se connecter, sauf s'il est banni. */
async function finaliseConnexion(res: Response, tokens: MinecraftAccountTokens) {
  const account = saveAccount(tokens);
  const reason = await checkBan(account);
  if (reason) {
    deleteAccount(account.id);
    return res.status(403).json({ banned: true, message: `Vous êtes banni. Raison : ${reason}`, reason, permanent: permanentBan !== null });
  }
  return res.json(account);
}

authRouter.post("/microsoft/device", async (_req, res, next) => {
  try {
    return res.json(await startDeviceLogin());
  } catch (err) {
    logAuth(`code de connexion echec: ${err instanceof Error ? err.message : String(err)}`);
    return next(err);
  }
});

authRouter.post("/microsoft/device/poll", async (req, res, next) => {
  try {
    const { deviceCode } = z.object({ deviceCode: z.string().min(1) }).parse(req.body);
    const tokens = await pollDeviceLogin(deviceCode);
    if (!tokens) return res.status(202).json({ pending: true });
    return await finaliseConnexion(res, tokens);
  } catch (err) {
    logAuth(`connexion par code echec: ${err instanceof Error ? err.message : String(err)}`);
    return next(err);
  }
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
      logAuth(`callback 400: state ${issued ? "redirectUri different" : "inconnu ou expire"}`);
      return res
        .status(400)
        .json({ message: "invalid or expired authentication state" });
    }

    const tokens = await completeMicrosoftCallback({
      code: body.code,
      state: body.state,
      redirectUri: body.redirectUri,
    });

    return await finaliseConnexion(res, tokens);
  } catch (err) {
    logAuth(`callback echec: ${err instanceof Error ? err.message : String(err)}`);
    return next(err);
  }
});

authRouter.get("/accounts", (_req, res) => {
  return res.json(listAccounts());
});

/**
 * Les memes comptes, sans un seul secret.
 *
 * <p>La route ci-dessus rend les jetons: celui de Minecraft, vivant, et celui
 * de renouvellement Microsoft, qui vaut un compte entier. C'est ce qu'il faut
 * a l'interface du launcher, qui lance le jeu avec. Ce n'est pas ce qu'il faut
 * au mod en jeu, qui ne veut qu'afficher des pseudonymes -- et qui tourne dans
 * un processus partage avec tous les mods que le joueur a installes.
 *
 * <p>Deux routes plutot qu'une, donc, et celle-ci ne porte rien qu'on
 * regretterait de voir passer.
 */
authRouter.get("/accounts/summary", (_req, res) => {
  const actif = activeAccountId();
  return res.json(
    listAccounts().map((compte) => ({
      id: compte.id,
      minecraftUsername: compte.minecraftUsername,
      minecraftUuid: compte.minecraftUuid,
      active: compte.id === actif,
    })),
  );
});

/**
 * Le compte a utiliser au prochain lancement.
 *
 * <p>Ne change rien a la partie en cours: la session de Minecraft est fixee au
 * demarrage du jeu. C'est un choix enregistre, que le launcher relira.
 */
authRouter.put("/accounts/:id/active", (req, res) => {
  if (!setActiveAccountId(req.params.id)) {
    return res.status(404).json({ message: "account not found" });
  }
  return res.status(204).send();
});

/** Le compte choisi, ou null si aucun ne l'a encore ete. */
authRouter.get("/accounts/active", (_req, res) => {
  return res.json({ id: activeAccountId() });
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
