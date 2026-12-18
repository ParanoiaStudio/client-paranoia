/**
 * Arguments JVM de réglage (pauses GC courtes) choisis selon la version de Java.
 */

const PAUSES_COURTES = [
  "-XX:+UseG1GC",

  "-XX:+ParallelRefProcEnabled",

  "-XX:+DisableExplicitGC",

  "-XX:+PerfDisableSharedMem",

  "-XX:MaxGCPauseMillis=50",

  "-XX:G1HeapRegionSize=8M",
];

const PAUSES_RARES = [
  "-XX:G1ReservePercent=20",

  "-XX:G1RSetUpdatingPauseTimePercent=5",

  "-XX:InitiatingHeapOccupancyPercent=15",

  "-XX:+AlwaysPreTouch",
];

export function tuningFlags(javaMajor: number, userArgs: string[] = []): string[] {
  // Deux ramasse-miettes choisis = Java refuse de démarrer : celui du joueur gagne.
  const otherGc = userArgs.some((a) => /^-XX:\+Use(?!G1GC$)\w+GC$/.test(a));
  if (otherGc || !Number.isFinite(javaMajor) || javaMajor < 8) {
    return [];
  }

  return [...PAUSES_COURTES, ...PAUSES_RARES];
}

export const ALL_TUNING_FLAGS = [...PAUSES_COURTES, ...PAUSES_RARES];
