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
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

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
      setNotice({ ok: true, text: `Java ${major} a été téléchargé et installé avec succès.` });
    } catch (e) {
      setNotice({ ok: false, text: `Erreur lors de l'installation de Java ${major} : ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(major, false);
    }
  }

  /** Installe séquentiellement toutes les versions recommandées manquantes. */
  async function installAll() {
    setInstallingAll(true);
    setNotice(null);
    let ok = 0;
    const failed: number[] = [];
    try {
      for (const target of MANAGED_JAVA_TARGETS) {
        if (found?.some((j) => j.major === target.major)) continue;
        setBusy(target.major, true);
        try {
          await installerJava(target.major);
          ok++;
        } catch (e) {
          console.error(`Échec pour Java ${target.major}:`, e);
          failed.push(target.major);
        } finally {
          setBusy(target.major, false);
        }
      }
      setFound(await demandeLesJava());
      setNotice({
        ok: !failed.length,
        text: failed.length
          ? `Échec de l'installation de Java ${failed.join(", ")}. Vérifie ta connexion Internet puis réessaie.`
          : ok > 0
            ? `${ok} version(s) de Java installée(s) avec succès !`
            : "Toutes les versions recommandées de Java sont déjà installées.",
      });
    } catch (e) {
      setNotice({ ok: false, text: `Détection de Java impossible : ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setInstallingAll(false);
    }
  }

  return { found, detecting, installing, installingAll, notice, refresh, install, installAll };
}
