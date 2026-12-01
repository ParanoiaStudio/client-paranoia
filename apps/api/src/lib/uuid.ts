/**
 * Normalisation des UUID Minecraft (avec ou sans tirets, casse) vers une
 * forme unique ; renvoie null si la valeur n'est pas un UUID.
 */
const DASHED = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UNDASHED = /^[0-9a-f]{32}$/;

export function normalizeUuid(value: string): string | null {
  const lower = value.trim().toLowerCase();

  if (DASHED.test(lower)) {
    return lower;
  }

  if (UNDASHED.test(lower)) {
    return [
      lower.slice(0, 8),
      lower.slice(8, 12),
      lower.slice(12, 16),
      lower.slice(16, 20),
      lower.slice(20),
    ].join("-");
  }

  return null;
}
