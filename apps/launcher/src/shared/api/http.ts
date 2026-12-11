/**
 * Accès au backend Rust : `apiRequest` passe par la commande Tauri `api`
 * et lève `ErreurApi` avec un message lisible.
 */
import { invoke } from "@tauri-apps/api/core";

export class ErreurApi extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ErreurApi";
    this.status = status;
  }
}

type ErreurRust = { status: number; message: string };

function estErreurRust(err: unknown): err is ErreurRust {
  return typeof err === "object" && err !== null && "status" in err && "message" in err;
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  try {
    return await invoke<T>("api", {
      method: init?.method ?? "GET",
      path,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
    });
  } catch (err) {
    throw estErreurRust(err) ? new ErreurApi(err.message, err.status) : err;
  }
}
