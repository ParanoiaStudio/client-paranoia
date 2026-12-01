/**
 * Journaux structurés (pino) du backend ; niveau réglé par LOG_LEVEL.
 */
import pino from "pino";

export const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
