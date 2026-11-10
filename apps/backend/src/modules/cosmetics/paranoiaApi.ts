/**
 * Client de l'API Paranoia : authentifie un compte (défi Mojang puis jeton),
 * met le jeton en cache et rejoue la requête si le jeton a expiré.
 */
import type { StoredAccount } from "../auth/accounts.store.js";
import { EchecRenouvellement } from "../auth/auth.microsoft.js";
import { sessionUtilisable } from "../auth/auth.session.js";

const DEFAULT_BASE_URL = "https://api.paranoiastudio.fr";
const MOJANG_JOIN_URL = "https://sessionserver.mojang.com/session/minecraft/join";

export function baseUrl(): string {
  const configured = process.env.PARANOIA_API_BASE_URL?.trim() || DEFAULT_BASE_URL;
  return configured.endsWith("/") ? configured.slice(0, -1) : configured;
}

interface Session {
  token: string;
  expiresAt: number;
}

const sessions = new Map<string, Session>();

export class ParanoiaApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${baseUrl()}${path}`, {
    ...init,
    signal: AbortSignal.timeout(8_000),
    headers: { accept: "application/json", ...(init.headers ?? {}) },
  });

  if (!response.ok) {
    let detail = `Reponse ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) {
        detail = body.error;
      }
    } catch {
    }
    throw new ParanoiaApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

const pending = new Map<string, Promise<string>>();

function authenticate(stored: StoredAccount): Promise<string> {
  let p = pending.get(stored.id);
  if (!p) {
    p = doAuthenticate(stored).finally(() => pending.delete(stored.id));
    pending.set(stored.id, p);
  }
  return p;
}

async function doAuthenticate(stored: StoredAccount): Promise<string> {
  let account = stored;
  try {
    account = (await sessionUtilisable(stored.id)) ?? stored;
  } catch (err) {
    if (err instanceof EchecRenouvellement) {
      throw new ParanoiaApiError(
        409,
        "Session Minecraft expiree. Reconnecte ton compte dans le launcher.",
      );
    }
    throw err;
  }

  const { serverId } = await call<{ serverId: string }>("/v1/auth/begin", { method: "POST" });

  const join = await fetch(MOJANG_JOIN_URL, {
    method: "POST",
    signal: AbortSignal.timeout(8_000),
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      accessToken: account.accessToken,
      selectedProfile: account.minecraftUuid.replaceAll("-", ""),
      serverId,
    }),
  });

  if (join.status !== 204 && join.status !== 200) {
    throw new ParanoiaApiError(
      join.status,
      "Session Minecraft refusee par Mojang. Reconnecte ton compte dans le launcher.",
    );
  }

  const issued = await call<{ token: string; expiresIn: number }>("/v1/auth/complete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: account.minecraftUsername, serverId }),
  });

  sessions.set(account.id, {
    token: issued.token,
    expiresAt: Date.now() + (issued.expiresIn - 60) * 1000,
  });

  return issued.token;
}

async function tokenFor(account: StoredAccount): Promise<string> {
  const existing = sessions.get(account.id);
  if (existing && existing.expiresAt > Date.now()) {
    return existing.token;
  }
  return authenticate(account);
}

async function withToken<T>(account: StoredAccount, path: string, init: RequestInit = {}) {
  const request = async (token: string) =>
    call<T>(path, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}` } });

  try {
    return await request(await tokenFor(account));
  } catch (err) {
    if (err instanceof ParanoiaApiError && err.status === 401) {
      sessions.delete(account.id);
      return request(await authenticate(account));
    }
    throw err;
  }
}

export interface CosmeticsProfile {
  uuid: string;
  username: string;
  balance: number | null;
  admin: boolean;
  owned: string[];
  equipped: string[];
}

export function fetchCatalog() {
  return call<unknown[]>("/v1/cosmetics/catalog");
}

export function fetchProfile(account: StoredAccount) {
  return withToken<CosmeticsProfile>(account, "/v1/cosmetics/me");
}

export function purchase(account: StoredAccount, id: string) {
  return withToken<{ balance: number | null; owned: string[] }>(
    account,
    "/v1/cosmetics/purchase",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    },
  );
}

export function setEquipped(account: StoredAccount, ids: string[]) {
  return withToken<{ equipped: string[] }>(account, "/v1/cosmetics/equipped", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids }),
  });
}

export function resetSessions(): void {
  sessions.clear();
}
