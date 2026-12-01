/**
 * Lecture et validation (zod) des variables d'environnement de l'API.
 * Le processus refuse de démarrer si une valeur obligatoire est invalide.
 */
import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.string().default("8080"),
  HOST: z.string().default("127.0.0.1"),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),

  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(1),

  CORS_ALLOWED_ORIGINS: z.string().default(""),

  COSMETICS_FILE: z.string().default("./data/cosmetics.json"),

  COSMETICS_PUBLIC_URL: z.string().url().default("https://api.paranoiastudio.fr"),
  COSMETICS_ASSETS_DIR: z.string().default("./data/assets"),

  COSMETICS_STATE_FILE: z.string().default("./data/state.json"),

  PRESENCE_TTL_SECONDS: z.coerce.number().int().positive().default(90),
  HEARTBEAT_INTERVAL_SECONDS: z.coerce.number().int().positive().default(30),

  TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(43200),

  LOOKUP_MAX_UUIDS: z.coerce.number().int().positive().max(2000).default(500),

  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(120),

  ADMIN_KEY: z.string().min(16).optional(),

  EVENT_DIR: z.string().default("./data/event"),

  LAUNCHER_USERS_FILE: z.string().default("./data/launcher-users.json"),
  LAUNCHER_LOG_FILE: z.string().default("./data/launches.jsonl"),
  LAUNCHER_BANS_FILE: z.string().default("./data/bans.json"),

  MOJANG_SESSION_BASE_URL: z.string().url().default("https://sessionserver.mojang.com"),
});

const parsed = envSchema.parse(process.env);

export const env = {
  ...parsed,
  allowedOrigins: parsed.CORS_ALLOWED_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0),
};
