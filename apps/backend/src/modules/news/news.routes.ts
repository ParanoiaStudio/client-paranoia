/**
 * Route /v1/news : actualités du client, relayées depuis l'API/le site.
 */
import { Router } from "express";
import { env } from "../../config/env.js";

export const newsRouter = Router();

let cached: { at: number; payload: unknown } | null = null;

newsRouter.get("/", async (_req, res) => {
  if (cached && Date.now() - cached.at < 300_000) {
    res.json(cached.payload);
    return;
  }
  try {
    const response = await fetch(env.NEWS_API_URL, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) {
      throw new Error(`Failed to fetch news: ${response.status}`);
    }
    
    const payload = await response.json();
    cached = { at: Date.now(), payload };
    res.json(payload);
  } catch (error) {
    console.warn("Could not fetch news from remote API, returning empty list.", error);
    res.json([]);
  }
});
