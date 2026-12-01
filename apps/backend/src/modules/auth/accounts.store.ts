/**
 * Comptes Microsoft enregistrés sur la machine (fichier JSON) : liste,
 * lecture, sauvegarde, suppression, dédoublonnage par UUID.
 */
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { paranoiaDataDir } from "../launcher/paths.js";
import type { MinecraftAccountTokens } from "./auth.microsoft.js";

export interface StoredAccount {
  id: string;
  minecraftUuid: string;
  minecraftUsername: string;
  skinUrl: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
}

const DB_PATH = () => join(paranoiaDataDir(), "accounts.json");

function ensureStore() {
  const dir = dirname(DB_PATH());
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  if (!existsSync(DB_PATH())) {
    writeFileSync(DB_PATH(), "[]", { encoding: "utf-8", mode: 0o600 });
  }

  try {
    chmodSync(DB_PATH(), 0o600);
  } catch {
  }
}

function normalizeUuid(uuid: string): string {
  return (uuid || "").replace(/-/g, "").toLowerCase();
}

function deduplicate(accounts: StoredAccount[]): StoredAccount[] {
  const seen = new Set<string>();
  const clean: StoredAccount[] = [];
  for (const acc of accounts) {
    const key =
      normalizeUuid(acc.minecraftUuid) ||
      (acc.minecraftUsername || "").toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    clean.push(acc);
  }
  return clean;
}

function readAll(): StoredAccount[] {
  ensureStore();
  try {
    const parsed = JSON.parse(readFileSync(DB_PATH(), "utf-8"));
    if (!Array.isArray(parsed)) return [];
    const deduped = deduplicate(parsed as StoredAccount[]);
    if (deduped.length !== parsed.length) {
      writeAll(deduped);
    }
    return deduped;
  } catch {
    return [];
  }
}

function writeAll(accounts: StoredAccount[]) {
  ensureStore();
  writeFileSync(DB_PATH(), JSON.stringify(accounts, null, 2), {
    encoding: "utf-8",
    mode: 0o600,
  });
}

export function listAccounts(): StoredAccount[] {
  return readAll();
}

export function getAccount(id: string): StoredAccount | null {
  return readAll().find((account) => account.id === id) ?? null;
}

export function saveAccount(tokens: MinecraftAccountTokens): StoredAccount {
  const accounts = readAll();
  const targetUuid = normalizeUuid(tokens.minecraftUuid);
  const targetUser = (tokens.minecraftUsername || "").toLowerCase();

  const existing = accounts.find(
    (account) =>
      (targetUuid && normalizeUuid(account.minecraftUuid) === targetUuid) ||
      (targetUser &&
        (account.minecraftUsername || "").toLowerCase() === targetUser),
  );

  const account: StoredAccount = {
    id: existing?.id ?? randomUUID(),
    minecraftUuid: tokens.minecraftUuid,
    minecraftUsername: tokens.minecraftUsername,
    skinUrl: tokens.skinUrl ?? "",
    accessToken: tokens.minecraftAccessToken,
    refreshToken: tokens.microsoftRefreshToken,
    expiresAt: tokens.expiresAt,
  };

  const next = accounts.filter(
    (entry) =>
      entry.id !== account.id &&
      (!targetUuid || normalizeUuid(entry.minecraftUuid) !== targetUuid) &&
      (!targetUser ||
        (entry.minecraftUsername || "").toLowerCase() !== targetUser),
  );
  next.push(account);

  writeAll(next);
  return account;
}

export function deleteAccount(id: string): boolean {
  const accounts = readAll();
  const next = accounts.filter((account) => account.id !== id);
  if (next.length === accounts.length) {
    return false;
  }

  writeAll(next);
  if (activeAccountId() === id) {
    // Un compte actif qui n'existe plus laisserait le launcher pointer vers
    // du vide au prochain demarrage.
    setActiveAccountId(null);
  }
  return true;
}

/**
 * Le compte choisi, dans un fichier a lui.
 *
 * <p>L'interface du launcher gardait ce choix dans son `localStorage`, ou
 * personne d'autre ne peut le lire -- ni le mod en jeu, qui veut l'afficher,
 * ni le launcher lui-meme depuis une autre machine ou apres un nettoyage du
 * navigateur embarque. Dans un fichier, il appartient au client entier.
 *
 * <p>A cote de `accounts.json` plutot que dedans: celui-ci est une liste, et y
 * loger un champ unique demanderait de changer sa forme -- donc de lire
 * l'ancienne au premier demarrage apres la mise a jour, pour un gain nul.
 */
const ACTIVE_PATH = () => join(paranoiaDataDir(), "active-account.json");

export function activeAccountId(): string | null {
  try {
    const parsed = JSON.parse(readFileSync(ACTIVE_PATH(), "utf-8"));
    const id = (parsed as { id?: unknown }).id;
    return typeof id === "string" && id.length > 0 ? id : null;
  } catch {
    // Fichier absent au premier lancement, ou illisible: pas de choix connu.
    return null;
  }
}

/** @returns false si l'identifiant ne correspond a aucun compte enregistre. */
export function setActiveAccountId(id: string | null): boolean {
  if (id !== null && !readAll().some((account) => account.id === id)) {
    return false;
  }

  ensureStore();
  writeFileSync(ACTIVE_PATH(), JSON.stringify({ id }, null, 2), {
    encoding: "utf-8",
    mode: 0o600,
  });
  return true;
}

export function isExpired(account: StoredAccount, marginMs = 5 * 60 * 1000) {
  const expiry = Date.parse(account.expiresAt);
  if (Number.isNaN(expiry)) {
    return true;
  }
  return expiry - marginMs <= Date.now();
}

export function updateAccountSkin(id: string, skinUrl: string): StoredAccount | null {
  const accounts = readAll();
  const index = accounts.findIndex((account) => account.id === id);
  const current = accounts[index];
  if (!current) {
    return null;
  }

  const updated = { ...current, skinUrl };
  accounts[index] = updated;
  writeAll(accounts);
  return updated;
}
