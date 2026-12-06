/**
 * Point d'entrée du backend local (sidecar du launcher) : monte les routes
 * /v1/* (auth, catalogue, cosmétiques, skins, actus, profils, mods,
 * lancement…) sur 127.0.0.1 avec CORS restreint au launcher.
 */
import cors from "cors";
import express from "express";
import { initDiscordRPC } from './modules/discord/discord.service.js';
import { pinoHttp } from "pino-http";
import { logger } from "./logger.js";
import { ZodError } from "zod";
import { fetchMinecraftReleases} from "./modules/catalog/minecraftVersions.js";
import { env } from "./config/env.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { catalogRouter } from "./modules/catalog/catalog.routes.js";
import { cosmeticsRouter } from "./modules/cosmetics/cosmetics.routes.js";
import { skinsRouter } from "./modules/skins/skins.routes.js";
import { newsRouter } from "./modules/news/news.routes.js";
import { profilesRouter } from "./modules/profiles/profiles.routes.js";
import { serverStatusRouter } from "./modules/server-status/server-status.routes.js";
import { telemetryRouter } from "./modules/telemetry/telemetry.routes.js";
import { updatesRouter } from "./modules/updates/updates.routes.js";
import { launcherRouter } from "./modules/launcher/launcher.routes.js";
import { modsRouter } from "./modules/mods/modrinth.routes.js";
import { paranoiaModRouter } from "./modules/paranoiaMod/paranoiaMod.routes.js";
import { settingsRouter } from "./modules/settings/settings.routes.js";
import { reportsRouter } from "./modules/reports/reports.routes.js";
import { ModrinthUnavailableError } from "./modules/mods/modrinth.service.js";



const app = express();

app.use(
  cors({
    origin(origin, callback) {
      callback(
        null,
        !origin ||
          origin === "null" ||
          origin.startsWith("tauri://") ||
          env.allowedOrigins.includes(origin),
      );
    },
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(pinoHttp({ logger }));

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "paranoia-backend" });
});

app.use("/v1/auth", authRouter);
app.use("/v1/catalog", catalogRouter);
app.use("/v1/cosmetics", cosmeticsRouter);
app.use("/v1/skins", skinsRouter);
app.use("/v1/news", newsRouter);
app.use("/v1/profiles", profilesRouter);
app.use("/v1/server-status", serverStatusRouter);
app.use("/v1/updates", updatesRouter);
app.use("/v1/telemetry", telemetryRouter);
app.use("/v1/launcher", launcherRouter);
app.use("/v1/mods", modsRouter);
app.use("/v1/paranoia-mod", paranoiaModRouter);
app.use("/v1/settings", settingsRouter);
app.use("/v1/reports", reportsRouter);
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (err instanceof ZodError) {
      return res.status(400).json({
        message: "validation error",
        issues: err.issues,
      });
    }

    if (err instanceof ModrinthUnavailableError) {
      logger.warn({ err }, "modrinth unavailable");
      return res.status(502).json({ message: err.message });
    }

    logger.error({ err }, "unhandled error");
    return res.status(500).json({ message: "internal server error" });
  },
);

initDiscordRPC();

app.listen(Number(env.PORT), () => {
  logger.info(`Paranoia API listening on :${env.PORT}`);
});

if (process.env.TAURI_SIDECAR === "true") {
  process.stdin.resume();
  process.stdin.on('end', () => {
    logger.info('Stdin closed by parent, shutting down backend...');
    process.exit(0);
  });
}
