/**
 * Vérification d'une session Minecraft via `hasJoined` des serveurs Mojang.
 * Prouve qu'un joueur possède bien le pseudo et l'UUID annoncés.
 */
import { env } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import { normalizeUuid } from "../../lib/uuid.js";

export interface VerifiedProfile {
  uuid: string;
  username: string;
}

export async function verifySession(
  username: string,
  serverId: string,
): Promise<VerifiedProfile | null> {
  const url = new URL("/session/minecraft/hasJoined", env.MOJANG_SESSION_BASE_URL);
  url.searchParams.set("username", username);
  url.searchParams.set("serverId", serverId);

  let response: Response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(10_000),
      headers: { accept: "application/json" },
    });
  } catch (err) {
    logger.warn({ err }, "Session Mojang injoignable");
    return null;
  }

  if (response.status === 204) {
    return null;
  }

  if (!response.ok) {
    logger.warn({ status: response.status }, "Reponse inattendue de la session Mojang");
    return null;
  }

  const body = (await response.json()) as { id?: unknown; name?: unknown };
  if (typeof body.id !== "string" || typeof body.name !== "string") {
    return null;
  }

  const uuid = normalizeUuid(body.id);
  if (!uuid) {
    return null;
  }

  return { uuid, username: body.name };
}
