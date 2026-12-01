/**
 * Hook de mise à jour automatique (plugin updater Tauri) : vérification,
 * téléchargement avec progression, redémarrage.
 */
import { useCallback, useEffect, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { stopAllGames } from "../../shared/api/launcherClient";

export type UpdateState =
  | { status: "idle" }
  | { status: "available"; version: string; notes: string }
  | { status: "downloading"; percent: number }
  | { status: "ready" }
  | {
      status: "error";
      message: string;
      downloadUrl?: string | undefined;
      isPackageFormatError?: boolean | undefined;
    };

const CHECK_EVERY_MS = 5 * 60 * 1000;

export function useUpdater() {
  const [state, setState] = useState<UpdateState>({ status: "idle" });
  const [update, setUpdate] = useState<Update | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function lookForUpdate() {
      try {
        const found = await check();
        if (cancelled || !found) {
          return;
        }

        setUpdate((current) => current ?? found);
        setState((current) =>
          current.status === "idle"
            ? { status: "available", version: found.version, notes: found.body ?? "" }
            : current,
        );
      } catch (err) {
        console.warn("Verification de mise a jour impossible:", err);
      }
    }

    lookForUpdate();
    const timer = setInterval(lookForUpdate, CHECK_EVERY_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const install = useCallback(async () => {
    if (!update) {
      return;
    }

    try {
      await stopAllGames().catch((err) => console.warn("Arret du jeu impossible:", err));

      let downloaded = 0;
      let total = 0;

      await update.downloadAndInstall((event) => {
        switch (event.event) {
          case "Started":
            total = event.data.contentLength ?? 0;
            setState({ status: "downloading", percent: 0 });
            break;
          case "Progress":
            downloaded += event.data.chunkLength;
            setState({
              status: "downloading",
              percent: total > 0 ? Math.round((downloaded / total) * 100) : 0,
            });
            break;
          case "Finished":
            setState({ status: "ready" });
            break;
        }
      });

      await relaunch();
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      const isFormatError = raw.toLowerCase().includes("invalid updater binary format");
      setState({
        status: "error",
        message: isFormatError
          ? "Ce launcher est installe via un paquet systeme (.deb). Les mises a jour automatiques directes necessitent la version AppImage. Telechargez le nouveau paquet .deb ou lancez la version AppImage."
          : raw,
        downloadUrl: isFormatError
          ? "https://github.com/paranoiaSMP/client-paranoia/releases/latest"
          : undefined,
        isPackageFormatError: isFormatError,
      });
    }
  }, [update]);

  useEffect(() => {
    if (state.status === "available") void install();
  }, [state.status, install]);

  const dismiss = useCallback(() => {
    setUpdate(null);
    setState((current) => (current.status === "error" ? { status: "idle" } : current));
  }, []);

  return { state, install, dismiss };
}
