/** Onglet « Versions » : fichiers récents compatibles avec la config de jeu. */
import { DownloadSimpleIcon as Download } from "@phosphor-icons/react";
import type { ModVersion } from "../../../../shared/api/modsClient";
import { openLink } from "./ui";

export function VersionsTab({ versions, gameVersion }: { versions: ModVersion[]; gameVersion?: string | undefined }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-neutral-400 pb-2 border-b border-divider">
        <span>Fichiers récents compatibles avec Minecraft {gameVersion || "actuel"}</span>
        <span>{versions.length} versions disponibles</span>
      </div>

      {versions.length === 0 ? (
        <p className="text-neutral-400 text-center py-12 text-sm">
          Aucune version répertoriée pour cette configuration de jeu.
        </p>
      ) : (
        <div className="divide-y divide-divider/50 border border-divider rounded-xl overflow-hidden bg-surface/30">
          {versions.map((ver) => (
            <div
              key={ver.versionId}
              className="p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 hover:bg-well/50 transition-colors"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-ink text-sm truncate">{ver.name}</span>
                  <span className="px-1.5 py-0.5 text-[10px] bg-accent-900/50 border border-accent/40 text-accent-300 rounded font-mono">
                    {ver.versionNumber}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-neutral-400">
                  <span>{ver.gameVersions.join(", ")}</span>
                  <span>•</span>
                  <span className="capitalize">{ver.loaders.join(", ")}</span>
                  <span>•</span>
                  <span>{(ver.size / 1024 / 1024).toFixed(2)} Mo</span>
                </div>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                <button
                  type="button"
                  onClick={() => openLink(ver.downloadUrl)}
                  title="Télécharger le fichier .jar"
                  aria-label={`Télécharger ${ver.name}`}
                  className="p-2 rounded-lg border border-divider hover:border-accent text-neutral-300 hover:text-ink transition-colors"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
