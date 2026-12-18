/**
 * Catalogue de cosmétiques chargé depuis un fichier JSON validé (zod) et
 * rechargé à chaud ; expose recherche par id, admins et objets offerts.
 */
import { readFileSync, watch } from "node:fs";
import { resolve } from "node:path";

import { z } from "zod";

import { env } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import { normalizeUuid } from "../../lib/uuid.js";
import { playerState } from "./state.store.js";

const itemSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["cape", "wings", "halo", "hat", "particle", "emote", "back", "pet", "shield"]),
  name: z.string().min(1),
  previewUrl: z.string().url(),
  textureUrl: z.string().url().optional(),
  rarity: z.enum(["common", "rare", "epic", "legendary"]),
  price: z.number().int().min(0).default(0),
});

const fileSchema = z.object({
  admins: z.array(z.string()).default([]),
  items: z.array(itemSchema).default([]),
  players: z
    .record(
      z.object({
        balance: z.number().int().min(0).default(0),
        owned: z.array(z.string()).default([]),
        equipped: z.array(z.string()).default([]),
      }),
    )
    .default({}),
});

export type CosmeticDefinition = z.infer<typeof itemSchema>;

interface GrantedPlayer {
  balance: number;
  owned: string[];
  equipped: string[];
}

interface Catalog {
  items: CosmeticDefinition[];
  byId: Map<string, CosmeticDefinition>;
  admins: Set<string>;
  granted: Map<string, GrantedPlayer>;
}

let catalog: Catalog = {
  items: [],
  byId: new Map(),
  admins: new Set(),
  granted: new Map(),
};

export function loadCosmetics(): void {
  const path = resolve(env.COSMETICS_FILE);

  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch (err) {
    logger.info({ path }, "Aucun fichier de cosmetiques, catalogue vide");
    return;
  }

  let parsed: z.infer<typeof fileSchema>;
  try {
    parsed = fileSchema.parse(JSON.parse(raw));
  } catch (err) {
    logger.error({ err, path }, "Fichier de cosmetiques illisible, ancien catalogue conserve");
    return;
  }

  const known = new Set(parsed.items.map((item) => item.id));
  const granted = new Map<string, GrantedPlayer>();

  for (const [rawUuid, entry] of Object.entries(parsed.players)) {
    const uuid = normalizeUuid(rawUuid);
    if (!uuid) {
      logger.warn({ rawUuid }, "Identifiant de joueur ignore dans les cosmetiques");
      continue;
    }

    const owned = new Set(entry.owned);
    const worn = entry.equipped.filter((id) => {
      if (!known.has(id)) {
        logger.warn({ uuid, id }, "Cosmetique porte mais absent du catalogue");
        return false;
      }
      if (!owned.has(id)) {
        logger.warn({ uuid, id }, "Cosmetique porte mais non possede");
        return false;
      }
      return true;
    });

    granted.set(uuid, { balance: entry.balance, owned: [...owned], equipped: worn });
  }

  const admins = new Set<string>();
  for (const rawUuid of parsed.admins) {
    const uuid = normalizeUuid(rawUuid);
    if (uuid) {
      admins.add(uuid);
    } else {
      logger.warn({ rawUuid }, "Admin ignore: ce n'est pas un UUID");
    }
  }

  catalog = {
    items: parsed.items,
    byId: new Map(parsed.items.map((item) => [item.id, item])),
    admins,
    granted,
  };
  logger.info(
    { items: parsed.items.length, joueurs: granted.size, admins: admins.size },
    "Catalogue de cosmetiques charge",
  );
}

export function watchCosmetics(): void {
  const path = resolve(env.COSMETICS_FILE);

  try {
    let pending: NodeJS.Timeout | undefined;
    watch(path, () => {
      clearTimeout(pending);
      pending = setTimeout(loadCosmetics, 250);
    }).unref();
  } catch {
    logger.info({ path }, "Fichier de cosmetiques non surveille (absent au demarrage)");
  }
}

export function catalogItems(): CosmeticDefinition[] {
  return catalog.items;
}

export function itemById(id: string): CosmeticDefinition | undefined {
  return catalog.byId.get(id);
}

export function isAdmin(uuid: string): boolean {
  return catalog.admins.has(uuid);
}

export function grantedFor(uuid: string): GrantedPlayer {
  return catalog.granted.get(uuid) ?? { balance: 0, owned: [], equipped: [] };
}

export function ownedBy(uuid: string): string[] {
  const union = new Set(grantedFor(uuid).owned);
  for (const id of playerState(uuid).owned) {
    union.add(id);
  }
  // « mod_ » : les cosmétiques livrés avec ParanoiaMod, à tout le monde sans achat
  for (const item of catalog.items) {
    if (item.id.startsWith("mod_")) {
      union.add(item.id);
    }
  }
  return [...union];
}

export function balanceOf(uuid: string): number | null {
  if (isAdmin(uuid)) {
    return null;
  }
  return Math.max(0, grantedFor(uuid).balance - playerState(uuid).spent);
}

export function equippedFor(uuid: string): string[] {
  const chosen = playerState(uuid).equipped;
  const wanted = chosen ?? grantedFor(uuid).equipped;
  if (wanted.length === 0) {
    return [];
  }

  const owned = new Set(ownedBy(uuid));
  return wanted.filter((id) => owned.has(id) && catalog.byId.has(id));
}
