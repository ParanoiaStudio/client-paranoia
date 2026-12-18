/**
 * Jeton partagé avec le launcher qui a démarré ce service : sans lui, un autre
 * programme ou un autre utilisateur du PC ne lit pas les comptes et ne change rien.
 * Sans PARANOIA_LOCAL_TOKEN (service lancé à la main), rien n'est exigé.
 */
import type { RequestHandler } from "express";

export const TOKEN_HEADER = "x-paranoia-token";

// appelées sans jeton : aucune ne donne de secret ni ne change quoi que ce soit
const OPEN: ReadonlyArray<readonly [string, RegExp]> = [
  ["GET", /^\/health$/],
  ["GET", /^\/v1\/catalog\/client-mod\/[^/]+$/],
];

export function localGuard(token: string | undefined): RequestHandler {
  return (req, res, next) => {
    if (!token || req.get(TOKEN_HEADER) === token) return next();
    if (OPEN.some(([method, path]) => method === req.method && path.test(req.path))) return next();
    return res.status(401).json({ message: "Ce service appartient a un autre launcher. Ferme-le puis relance." });
  };
}
