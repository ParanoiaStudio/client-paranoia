/**
 * Journaux structurés (pino) pour l'API et middleware HTTP associé.
 */
import pino from "pino";
import type { IncomingMessage, ServerResponse } from "node:http";
import { pinoHttp } from "pino-http";

import { env } from "../config/env.js";

export const logger = pino({
  level: env.NODE_ENV === "production" ? "info" : "debug",
});

export const httpLogger = pinoHttp({
  logger,
  serializers: {
    req: (req: IncomingMessage) => ({ method: req.method, path: req.url?.split("?")[0] }),
    res: (res: ServerResponse) => ({ statusCode: res.statusCode }),
  },
});
