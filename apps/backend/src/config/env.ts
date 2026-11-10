/**
 * Lecture et validation (zod) des variables d'environnement du backend
 * local (ports, URL de l'API, Microsoft, dossiers de données).
 */
import "dotenv/config";
import { z } from "zod";

const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:1420",
  "http://127.0.0.1:1420",
  "tauri://localhost",
  "http://tauri.localhost",
  "https://tauri.localhost",
  "null",
];

const envSchema = z.object({
  PORT: z.string().default("47820"),
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  CORS_ALLOWED_ORIGINS: z.string().default(""),

  DATABASE_URL: z.string().min(1).optional(),
  JWT_SECRET: z.string().min(16).optional(),
  MICROSOFT_CLIENT_ID: z.string().min(1).optional(),
  MICROSOFT_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_REDIRECT_URI: z.string().url().optional(),

  SITE_API_URL: z.string().url().default("https://paranoiastudio.fr/api"),

  BAN_API_URL: z.string().url().optional(),

  NEWS_API_URL: z.string().url().optional(),

  SHOP_API_URL: z.string().url().optional(),

  BUG_REPORT_API_URL: z.string().url().optional(),

  BUG_REPORT_WEBHOOK_URL: z.string().url().optional(),

  CRASH_REPORT_WEBHOOK_URL: z.string().url().optional(),
  LAUNCHER_API_SECRET: z.string().optional(),
});

const parsed = envSchema.parse(process.env);

export const env = {
  ...parsed,
  SITE_API_URL: parsed.SITE_API_URL.replace(/\/$/, ""),
  BAN_API_URL: parsed.BAN_API_URL || `${parsed.SITE_API_URL.replace(/\/$/, "")}/launcher/verify`,
  NEWS_API_URL: parsed.NEWS_API_URL || `${parsed.SITE_API_URL}/news`,
  SHOP_API_URL: parsed.SHOP_API_URL || `${parsed.SITE_API_URL}/shop`,
  BUG_REPORT_API_URL:
    parsed.BUG_REPORT_API_URL || `${parsed.SITE_API_URL}/reports/bug`,
  BUG_REPORT_WEBHOOK_URL:
    parsed.BUG_REPORT_WEBHOOK_URL || process.env.DISCORD_BUG_WEBHOOK_URL,
  CRASH_REPORT_WEBHOOK_URL:
    parsed.CRASH_REPORT_WEBHOOK_URL || `${parsed.SITE_API_URL}/telemetry/crash-report`,
  LAUNCHER_API_SECRET: parsed.LAUNCHER_API_SECRET || "",
  allowedOrigins: [
    ...DEFAULT_ALLOWED_ORIGINS,
    ...parsed.CORS_ALLOWED_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
  ],
};
