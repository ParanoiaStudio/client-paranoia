/**
 * Présence en mémoire : un joueur est « en ligne » s'il a émis un battement
 * de cœur récemment. Purge des entrées expirées.
 */
import { env } from "../../config/env.js";

const online = new Map<string, number>();

const sweep = setInterval(() => {
  const now = Date.now();
  for (const [uuid, expiresAt] of online) {
    if (expiresAt <= now) {
      online.delete(uuid);
    }
  }
}, 30_000);
sweep.unref();

export function touch(uuid: string): void {
  online.set(uuid, Date.now() + env.PRESENCE_TTL_SECONDS * 1000);
}

export function isOnline(uuid: string): boolean {
  const expiresAt = online.get(uuid);
  if (expiresAt === undefined) {
    return false;
  }

  if (expiresAt <= Date.now()) {
    online.delete(uuid);
    return false;
  }

  return true;
}

export function onlineCount(): number {
  const now = Date.now();
  let count = 0;
  for (const expiresAt of online.values()) {
    if (expiresAt > now) {
      count += 1;
    }
  }
  return count;
}

export function resetPresence(): void {
  online.clear();
}
