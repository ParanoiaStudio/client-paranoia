/**
 * Détection et installation des runtimes Java gérés par le launcher
 * (Java 8, 17, 21, 25). Expose la liste trouvée et l'état des installations.
 */
import { useEffect, useState } from "react";
import {
  detecterJava as demandeLesJava,
  installerJava,
  type JavaTrouve,
} from "../../../../shared/api/launcherClient";
import { MANAGED_JAVA_TARGETS } from "../parametres.constants";

export function useJavaInstaller() {
  const [found, setFound] = useState<JavaTrouve[] | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [installing, setInstalling] = useState<Record<number, boolean>>({});
  const [installingAll, setInstallingAll] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    demandeLesJava()
      .then((javas) => {
        if (!cancelled) setFound(javas);
      })
      .catch(() => {
        if (!cancelled) setFound([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setBusy = (major: number, busy: boolean) =>
    setInstalling((prev) => ({ ...prev, [major]: busy }));

  async function refresh() {
    setDetecting(true);
    try {
      setFound(await demandeLesJava());
    } catch {
      setFound([]);
    } finally {
      setDetecting(false);
    }
  }

  async function install(major: number) {
    setBusy(major, true);
    setNotice(null);
    try {
      await installerJava(major);
      setFound(await demandeLesJava());
      setNotice(`Java ${major} a été téléchargé et installé avec succès.`);
    } catch (e) {
      setNotice(`Erreur lors de l'installation de Java ${major} : ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(major, false);
    }
  }

  /** Installe séquentiellement toutes les versions recommandées manquantes. */
  async function installAll() {
    setInstallingAll(true);
    setNotice(null);
    let ok = 0;
    for (const target of MANAGED_JAVA_TARGETS) {
      if (found?.some((j) => j.major === target.major)) continue;
      setBusy(target.major, true);
      try {
        await installerJava(target.major);
        ok++;
      } catch (e) {
        console.error(`Échec pour Java ${target.major}:`, e);
      } finally {
        setBusy(target.major, false);
      }
    }
    setFound(await demandeLesJava());
    setInstallingAll(false);
    setNotice(
      ok > 0
        ? `${ok} version(s) de Java installée(s) avec succès !`
        : "Toutes les versions recommandées de Java sont déjà installées.",
    );
  }

  return { found, detecting, installing, installingAll, notice, refresh, install, installAll };
}
