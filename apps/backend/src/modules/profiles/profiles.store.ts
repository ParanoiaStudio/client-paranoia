/**
 * Stockage des profils d'instance (fichier JSON) : lecture, création avec
 * identifiant unique, mise à jour et date de dernière partie.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { instanceDir, paranoiaDataDir } from "../launcher/paths.js";
import { readList, writeList } from "../launcher/jsonList.js";

export interface StoredLauncherProfile {
  id: string;
  name: string;
  minecraftVersion: string;
  profileTypeId: string;
  graphicsModeId: string;
  favorite: boolean;
  /** 0 = réglage global */
  ramMb: number;
  /** vide = réglage global */
  resolution: string;
  v?: 2;
  optionsTxtPath?: string | undefined;
  createdAt: string;
  updatedAt: string;
  lastPlayedAt?: string | undefined;
}

const DB_PATH = join(paranoiaDataDir(), "profiles.json");

function ensureStore() {
  const dir = dirname(DB_PATH);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  if (!existsSync(DB_PATH)) {
    writeFileSync(DB_PATH, "[]", "utf-8");
  }
}

// Avant la v2, chaque instance portait 4096 / 1920x1080 sans que le joueur l'ait
// choisi, et les réglages globaux ne servaient à rien. Ces valeurs deviennent « global ».
function migrate(p: StoredLauncherProfile): StoredLauncherProfile {
  if (p.v === 2) return p;
  return {
    ...p,
    v: 2,
    ramMb: p.ramMb === 4096 ? 0 : p.ramMb,
    resolution: p.resolution === "1920x1080" ? "" : p.resolution,
  };
}

function readAll(): StoredLauncherProfile[] {
  ensureStore();
  return readList<StoredLauncherProfile>(DB_PATH).map(migrate);
}

function writeAll(profiles: StoredLauncherProfile[]) {
  ensureStore();
  writeList(DB_PATH, profiles);
}

/** Fenêtre propre à l'instance (« 1600x900 »), sinon celle des réglages. */
export function windowSize(resolution: string, fallback: { width: number; height: number }) {
  const own = /^\s*(\d{3,4})\s*[x×]\s*(\d{3,4})\s*$/i.exec(resolution);
  return own
    ? { width: Number(own[1]), height: Number(own[2]) }
    : { width: fallback.width, height: fallback.height };
}

export function listProfiles(): StoredLauncherProfile[] {
  return readAll().sort((a, b) => {
    if (a.lastPlayedAt && b.lastPlayedAt) {
      return b.lastPlayedAt.localeCompare(a.lastPlayedAt);
    }
    if (a.lastPlayedAt) return -1;
    if (b.lastPlayedAt) return 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function markProfilePlayed(profileId: string): void {
  const profiles = readAll();
  const index = profiles.findIndex((p) => p.id === profileId);
  if (index < 0) {
    return;
  }

  profiles[index] = {
    ...profiles[index],
    lastPlayedAt: new Date().toISOString(),
  } as StoredLauncherProfile;
  writeAll(profiles);
}

function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "instance";
}

function generateProfileId(name: string, existingIds: Set<string>): string {
  const base = slugify(name);
  // Une instance supprimée garde son dossier : la suivante ne doit pas en hériter.
  const taken = (id: string) => existingIds.has(id) || existsSync(instanceDir(id));
  if (!taken(base)) {
    return base;
  }
  let counter = 2;
  while (taken(`${base}-${counter}`)) {
    counter++;
  }
  return `${base}-${counter}`;
}

export function createProfile(
  input: Omit<
    StoredLauncherProfile,
    "id" | "favorite" | "createdAt" | "updatedAt"
  >,
): StoredLauncherProfile {
  const profiles = readAll();
  const now = new Date().toISOString();
  const existingIds = new Set(profiles.map((p) => p.id));
  const profile: StoredLauncherProfile = {
    id: generateProfileId(input.name, existingIds),
    favorite: profiles.length === 0,
    createdAt: now,
    updatedAt: now,
    v: 2,
    ...input,
  };

  profiles.push(profile);
  writeAll(profiles);
  return profile;
}

export function updateProfile(
  profileId: string,
  patch: Partial<
    Pick<
      StoredLauncherProfile,
      | "name"
      | "minecraftVersion"
      | "profileTypeId"
      | "graphicsModeId"
      | "ramMb"
      | "resolution"
    >
  >,
): StoredLauncherProfile | null {
  const profiles = readAll();
  const index = profiles.findIndex((p) => p.id === profileId);
  if (index < 0) {
    return null;
  }

  const updated = { ...profiles[index], ...patch, updatedAt: new Date().toISOString() } as StoredLauncherProfile;

  profiles[index] = updated;
  writeAll(profiles);
  return updated;
}

export function deleteProfile(profileId: string): boolean {
  const profiles = readAll();
  const next = profiles.filter((p) => p.id !== profileId);

  if (next.length === profiles.length) {
    return false;
  }

  if (!next.some((p) => p.favorite) && next.length > 0) {
    next[0] = {
      ...next[0],
      favorite: true,
      updatedAt: new Date().toISOString(),
    } as StoredLauncherProfile;
  }

  writeAll(next);
  return true;
}

export function duplicateProfile(
  profileId: string,
): StoredLauncherProfile | null {
  const profiles = readAll();
  const source = profiles.find((p) => p.id === profileId);
  if (!source) {
    return null;
  }

  const now = new Date().toISOString();
  const existingIds = new Set(profiles.map((p) => p.id));
  const newName = `${source.name} (copy)`;
  const duplicate: StoredLauncherProfile = {
    ...source,
    id: generateProfileId(newName, existingIds),
    name: newName,
    favorite: false,
    createdAt: now,
    updatedAt: now,
  };

  profiles.push(duplicate);
  writeAll(profiles);
  return duplicate;
}

export function setFavorite(profileId: string): StoredLauncherProfile | null {
  const profiles = readAll();
  let selected: StoredLauncherProfile | null = null;
  const now = new Date().toISOString();

  const next = profiles.map((profile) => {
    const favorite = profile.id === profileId;
    if (favorite) {
      selected = { ...profile, favorite: true, updatedAt: now };
      return selected;
    }

    if (profile.favorite) {
      return { ...profile, favorite: false, updatedAt: now };
    }

    return profile;
  });

  if (!selected) {
    return null;
  }

  writeAll(next);
  return selected;
}

export function exportProfile(profileId: string): StoredLauncherProfile | null {
  return readAll().find((p) => p.id === profileId) ?? null;
}

export function importProfile(
  profile: Omit<
    StoredLauncherProfile,
    "id" | "favorite" | "createdAt" | "updatedAt"
  >,
): StoredLauncherProfile {
  return createProfile(profile);
}
