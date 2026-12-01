/**
 * Construit l'application Express de l'API Paranoia : sécurité (helmet, CORS),
 * journaux HTTP, routes /v1/* (auth, cosmétiques, présence, utilisateurs,
 * launcher, événement), pages d'administration et gestion d'erreurs.
 */
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { resolve } from "node:path";

import { env } from "./config/env.js";
import { httpLogger, logger } from "./lib/logger.js";
import { rateLimit } from "./lib/rateLimit.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { cosmeticsRouter } from "./modules/cosmetics/cosmetics.routes.js";
import { adminEventPage, eventBannerDownload, eventPackDownload, eventRouter } from "./modules/event/event.routes.js";
import { adminLauncherPage, adminLauncherRouter, launcherRouter } from "./modules/launcher/launcher.routes.js";
import { presenceRouter } from "./modules/presence/presence.routes.js";
import { usersRouter } from "./modules/users/users.routes.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", env.TRUST_PROXY);
  app.disable("x-powered-by");

  app.use(httpLogger);

  app.use(express.json({ limit: "64kb" }));

  if (env.allowedOrigins.length > 0) {
    app.use(cors({ origin: env.allowedOrigins }));
  }

  app.use(rateLimit(env.RATE_LIMIT_PER_MINUTE));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  const IMAGE = /\.(png|jpe?g|webp)$/i;

  app.use(
    "/cosmetics",
    (req, res, next) => {
      if (!IMAGE.test(req.path)) {
        res.status(404).json({ error: "Texture inconnue" });
        return;
      }
      next();
    },
    express.static(resolve(env.COSMETICS_ASSETS_DIR), {
      index: false,
      dotfiles: "ignore",
      maxAge: "1h",
      setHeaders: (res) => {
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      },
    }),
    (_req, res) => {
      res.status(404).json({ error: "Texture inconnue" });
    },
  );

  app.use("/v1/auth", authRouter);
  app.use("/v1/presence", presenceRouter);
  app.use("/v1/users", usersRouter);
  app.use("/v1/cosmetics", cosmeticsRouter);
  app.use("/v1/event", eventRouter);
  app.get("/event/pack.mrpack", eventPackDownload);
  app.get("/event/banner", eventBannerDownload);
  app.get("/admin/event", adminEventPage);
  app.use("/v1/launcher", launcherRouter);
  app.use("/v1/admin/launcher-users", adminLauncherRouter);
  app.get("/admin/launcher", adminLauncherPage);

  app.use((_req, res) => {
    res.status(404).json({ error: "Route inconnue" });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    logger.error({ err }, "Erreur non geree");
    if (res.headersSent) {
      return;
    }
    res.status(500).json({ error: "Erreur interne du service. Reessaie dans un instant." });
  });

  return app;
}
