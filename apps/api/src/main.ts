/**
 * Point d'entrée de l'API : charge les cosmétiques et l'état, démarre le
 * serveur HTTP sur le port configuré.
 */
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { loadCosmetics, watchCosmetics } from "./modules/cosmetics/cosmetics.store.js";
import { loadState } from "./modules/cosmetics/state.store.js";

loadState();
loadCosmetics();
watchCosmetics();

const app = createApp();

const server = app.listen(Number(env.PORT), env.HOST, () => {
  logger.info({ host: env.HOST, port: env.PORT }, "API Paranoia demarree");
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    logger.info({ signal }, "Arret demande");
    server.close(() => process.exit(0));
  });
}
