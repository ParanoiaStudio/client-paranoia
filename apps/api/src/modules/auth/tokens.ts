/**
 * Défis et jetons de session en mémoire : émission, consommation unique du
 * défi, résolution du jeton (avec expiration) et remise à zéro pour les tests.
 */
import { randomBytes } from "node:crypto";

import { env } from "../../config/env.js";
import type { VerifiedProfile } from "./mojang.js";

interface Session extends VerifiedProfile {
  expiresAt: number;
}

const challenges = new Map<string, number>();
const sessions = new Map<string, Session>();

const sweep = setInterval(() => {
  const now = Date.now();
  for (const [id, expiresAt] of challenges) {
    if (expiresAt <= now) {
      challenges.delete(id);
    }
  }
  for (const [token, session] of sessions) {
    if (session.expiresAt <= now) {
      sessions.delete(token);
    }
  }
}, 60_000);
sweep.unref();

export function issueChallenge(): string {
  const serverId = randomBytes(16).toString("hex");
  challenges.set(serverId, Date.now() + 60_000);
  return serverId;
}

export function consumeChallenge(serverId: string): boolean {
  const expiresAt = challenges.get(serverId);
  if (expiresAt === undefined) {
    return false;
  }

  challenges.delete(serverId);
  return expiresAt > Date.now();
}

export function issueToken(profile: VerifiedProfile): { token: string; expiresIn: number } {
  const token = randomBytes(32).toString("base64url");
  sessions.set(token, {
    ...profile,
    expiresAt: Date.now() + env.TOKEN_TTL_SECONDS * 1000,
  });

  return { token, expiresIn: env.TOKEN_TTL_SECONDS };
}

export function resolveToken(token: string): VerifiedProfile | null {
  const session = sessions.get(token);
  if (!session) {
    return null;
  }

  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }

  return { uuid: session.uuid, username: session.username };
}

export function resetAuthState(): void {
  challenges.clear();
  sessions.clear();
}
