/**
 * État persistant des joueurs (solde, objets possédés et équipés) stocké en
 * JSON, avec écriture atomique et mutation via `mutate`.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { z } from "zod";

import { env } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import { normalizeUuid } from "../../lib/uuid.js";

const stateSchema = z.object({
  players: z
    .record(
      z.object({
        spent: z.number().int().min(0).default(0),
        owned: z.array(z.string()).default([]),
        equipped: z.array(z.string()).optional(),
      }),
    )
    .default({}),
});

export interface PlayerState {
  spent: number;
  owned: string[];
  equipped?: string[] | undefined;
}

type State = z.infer<typeof stateSchema>;

let state: State = { players: {} };

function statePath(): string {
  return resolve(env.COSMETICS_STATE_FILE);
}

export function loadState(): void {
  const path = statePath();

  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    logger.info({ path }, "Aucun etat de cosmetiques, on part de zero");
    state = { players: {} };
    return;
  }

  try {
    const parsed = stateSchema.parse(JSON.parse(raw));

    const players: State["players"] = {};
    for (const [rawUuid, entry] of Object.entries(parsed.players)) {
      const uuid = normalizeUuid(rawUuid);
      if (uuid) {
        players[uuid] = entry;
      }
    }
    state = { players };
  } catch (err) {
    logger.error({ err, path }, "Etat des cosmetiques illisible");
    throw err;
  }
}

export function playerState(uuid: string): PlayerState {
  return state.players[uuid] ?? { spent: 0, owned: [] };
}

export function mutate(uuid: string, change: (current: PlayerState) => PlayerState): PlayerState {
  const updated = change(playerState(uuid));

  const next: State = { players: { ...state.players, [uuid]: updated } };

  const path = statePath();
  const temporary = `${path}.tmp`;

  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(temporary, JSON.stringify(next, null, 2), "utf8");
    renameSync(temporary, path);
  } catch (err) {
    logger.error({ err, path }, "Ecriture de l'etat impossible");
    throw err;
  }

  state = next;
  return updated;
}

export function resetState(): void {
  state = { players: {} };
}
