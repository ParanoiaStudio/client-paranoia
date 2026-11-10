/**
 * Couche HTTP vers le backend local : URL de base, attente de disponibilité
 * et `apiRequest` qui lève `ErreurApi` avec un message lisible.
 */
export const DEFAULT_API_BASE_URL = "http://127.0.0.1:47820";

const API_BASE_URL =
  import.meta.env?.VITE_PARANOIA_API_BASE_URL ||
  import.meta.env?.PARANOIA_API_BASE_URL ||
  DEFAULT_API_BASE_URL;

export { API_BASE_URL };

export class ErreurApi extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ErreurApi";
    this.status = status;
  }
}

async function errorMessage(response: Response): Promise<string> {
  const body = await response.text();

  try {
    const parsed = JSON.parse(body) as { message?: string };
    if (parsed.message) {
      return parsed.message;
    }
  } catch {
  }

  return body || `${response.status} ${response.statusText}`;
}

export async function waitForApi(timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  let delay = 50;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${API_BASE_URL}/health`);
      if (response.ok) {
        return;
      }
      lastError = new Error(`health ${response.status}`);
    } catch (err) {
      lastError = err;
    }

    await new Promise((resolve) => setTimeout(resolve, delay));
    delay = Math.min(delay * 1.5, 400);
  }

  throw new Error(
    `Le service local n'a pas demarre (${API_BASE_URL}). ` +
      `Derniere erreur: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
  );
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    throw new ErreurApi(await errorMessage(response), response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
