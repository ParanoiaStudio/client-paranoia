/**
 * Limiteur de débit en mémoire par IP : `rateLimit(n)` refuse au-delà de
 * n requêtes par minute. Suffisant pour une seule instance (pas de Redis).
 */
import type { NextFunction, Request, Response } from "express";

interface Window {
  count: number;
  resetAt: number;
}

export function rateLimit(perMinute: number) {
  const windows = new Map<string, Window>();

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, window] of windows) {
      if (window.resetAt <= now) {
        windows.delete(key);
      }
    }
  }, 60_000);
  sweep.unref();

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction) {
    const key = req.ip ?? "inconnu";
    const now = Date.now();
    const window = windows.get(key);

    if (!window || window.resetAt <= now) {
      windows.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }

    window.count += 1;
    if (window.count > perMinute) {
      res
        .status(429)
        .set("Retry-After", String(Math.ceil((window.resetAt - now) / 1000)))
        .json({ error: "Trop de requetes" });
      return;
    }

    next();
  };
}
