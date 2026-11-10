/**
 * Middleware Express : exige un jeton de session valide (en-tête Bearer)
 * et place le profil vérifié dans `req.profile`.
 */
import type { NextFunction, Request, Response } from "express";

import type { VerifiedProfile } from "./mojang.js";
import { resolveToken } from "./tokens.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      profile?: VerifiedProfile;
    }
  }
}

export function requireToken(req: Request, res: Response, next: NextFunction): void {
  const header = req.get("authorization");
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Jeton absent" });
    return;
  }

  const profile = resolveToken(header.slice("Bearer ".length).trim());
  if (!profile) {
    res.status(401).json({ error: "Jeton invalide ou expire" });
    return;
  }

  req.profile = profile;
  next();
}
