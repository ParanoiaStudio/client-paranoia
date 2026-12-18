/**
 * Liste JSON sur disque avec une copie de secours : un fichier abîmé est mis
 * de côté et la copie reprend sa place, au lieu d'être écrasé par une liste vide.
 */
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

function parseList<T>(file: string): T[] | null {
  try {
    const value: unknown = JSON.parse(readFileSync(file, "utf-8"));
    return Array.isArray(value) ? (value as T[]) : null;
  } catch {
    return null;
  }
}

export function readList<T>(path: string): T[] {
  if (!existsSync(path)) return [];
  const list = parseList<T>(path);
  if (list) return list;

  const aside = `${path}.corrupt-${Date.now()}`;
  renameSync(path, aside);
  const backup = parseList<T>(`${path}.bak`);
  console.warn(`[stockage] ${path} illisible, mis de côté dans ${aside}${backup ? ", copie de secours restaurée" : ""}`);
  if (backup) copyFileSync(`${path}.bak`, path);
  return backup ?? [];
}

export function writeList(path: string, list: unknown[], mode = 0o644): void {
  writeFileSync(`${path}.tmp`, JSON.stringify(list, null, 2), { encoding: "utf-8", mode });
  renameSync(`${path}.tmp`, path);
  // après l'écriture, pour qu'un compte supprimé ne survive pas dans la copie
  copyFileSync(path, `${path}.bak`);
}
