/**
 * Paramètre `state` OAuth à usage unique (anti-CSRF) pour la connexion
 * Microsoft, avec expiration et comparaison en temps constant.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";

interface AuthStateRecord {
  redirectUri: string;
  createdAt: number;
}

const TTL_MS = 10 * 60 * 1000;
const stateStore = new Map<string, AuthStateRecord>();

function cleanup() {
  const now = Date.now();
  for (const [state, record] of stateStore.entries()) {
    if (now - record.createdAt > TTL_MS) {
      stateStore.delete(state);
    }
  }
}

export function createAuthState(redirectUri: string): string {
  cleanup();
  const state = randomBytes(24).toString("base64url");
  stateStore.set(state, { redirectUri, createdAt: Date.now() });
  return state;
}

export function consumeAuthState(
  state: string,
): { redirectUri: string } | null {
  cleanup();

  if (typeof state !== "string" || state.length === 0) {
    return null;
  }

  const record = stateStore.get(state);
  if (!record) {
    return null;
  }

  stateStore.delete(state);
  return { redirectUri: record.redirectUri };
}

export function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}
