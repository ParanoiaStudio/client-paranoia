/**
 * Fiche détaillée d'un mod Modrinth, ouverte depuis le catalogue.
 * Charge le projet via `useModDetails`, affiche l'en-tête (installation) et un
 * onglet parmi description, galerie, versions, liens. Les onglets vivent dans
 * `mod-details/`.
 */
import { useEffect, useMemo, useState } from "react";
import { CircleNotchIcon as Loader2, ArrowsClockwiseIcon as RefreshCw, XIcon as X } from "@phosphor-icons/react";
import { marked } from "marked";
import type { ModSearchHit } from "../../../shared/api/modsClient";
import { Modal } from "../Modal";
import { GalleryTab } from "./mod-details/GalleryTab";
import { InfoTab } from "./mod-details/InfoTab";
import { ModHeader, type ActiveTab } from "./mod-details/ModHeader";
import { VersionsTab } from "./mod-details/VersionsTab";
import { MARKDOWN_CLASS } from "./mod-details/ui";
import { useModDetails } from "./mod-details/useModDetails";

type Props = {
  hit: ModSearchHit | null;
  isOpen: boolean;
  onClose: () => void;
  onInstall: (hit: ModSearchHit) => void;
  isInstalling: boolean;
  isInstalled: boolean;
  gameVersion?: string | undefined;
  loader?: string | undefined;
};

export function ModDetailsModal({ hit, isOpen, onClose, onInstall, isInstalling, isInstalled, gameVersion, loader }: Props) {
  const { project, versions, loading, error, reload } = useModDetails(hit, isOpen, gameVersion, loader);
  const [activeTab, setActiveTab] = useState<ActiveTab>("description");
  const [selectedImage, setSelectedImage] = useState<{ url: string; title?: string | undefined } | null>(null);

  useEffect(() => {
    setActiveTab("description");
    setSelectedImage(null);
  }, [isOpen, hit?.projectId]);

  const renderedMarkdown = useMemo(() => {
    const raw = project?.body?.trim() || project?.description?.trim() || hit?.description || "";
    if (!raw) return "";
    try {
      return marked.parse(raw, { async: false, gfm: true, breaks: true }) as string;
    } catch {
      return `<p>${raw}</p>`;
    }
  }, [project?.body, project?.description, hit?.description]);

  if (!isOpen || !hit) return null;

  const gallery = project?.gallery || [];

  return (
    <>
      <Modal isOpen={isOpen} onClose={selectedImage ? () => setSelectedImage(null) : onClose} title={hit.title} maxWidth="max-w-5xl">
        <div className="flex flex-col h-full max-h-[80vh] overflow-hidden">
          <ModHeader
            hit={hit}
            project={project}
            versionCount={versions.length}
            galleryCount={gallery.length}
            activeTab={activeTab}
            onTab={setActiveTab}
            onInstall={() => onInstall(hit)}
            isInstalling={isInstalling}
            isInstalled={isInstalled}
          />

          <div className="flex-1 overflow-y-auto p-6">
            {loading ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3 text-neutral-400">
                <Loader2 className="w-8 h-8 animate-spin text-accent" />
                <p className="text-sm font-medium">Chargement des détails depuis Modrinth...</p>
              </div>
            ) : error ? (
              <div className="flex flex-col items-center justify-center py-16 gap-4 text-center">
                <p className="text-danger text-sm font-medium">{error}</p>
                <button
                  type="button"
                  onClick={reload}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-well hover:bg-neutral-800 text-neutral-200 text-xs font-semibold border border-divider transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Réessayer</span>
                </button>
              </div>
            ) : (
              <>
                {activeTab === "description" && (
                  <div className="max-w-4xl mx-auto">
                    {renderedMarkdown ? (
                      <div className={MARKDOWN_CLASS} dangerouslySetInnerHTML={{ __html: renderedMarkdown }} />
                    ) : (
                      <p className="text-neutral-400 text-center py-10">Aucune description disponible pour ce mod.</p>
                    )}
                  </div>
                )}
                {activeTab === "gallery" && <GalleryTab gallery={gallery} onSelect={setSelectedImage} />}
                {activeTab === "versions" && <VersionsTab versions={versions} gameVersion={gameVersion} />}
                {activeTab === "info" && <InfoTab hit={hit} project={project} />}
              </>
            )}
          </div>
        </div>
      </Modal>

      {selectedImage && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          onClick={() => setSelectedImage(null)}
        >
          <div className="relative max-w-5xl max-h-[90vh] flex flex-col items-center">
            <button
              type="button"
              onClick={() => setSelectedImage(null)}
              className="absolute -top-12 right-0 p-2 text-white/80 hover:text-white transition-colors"
              aria-label="Fermer la vue agrandie"
            >
              <X className="w-6 h-6" />
            </button>
            <img
              src={selectedImage.url}
              alt={selectedImage.title || "Image agrandie"}
              className="max-w-full max-h-[80vh] object-contain rounded-xl shadow-2xl border border-white/10"
              onClick={(e) => e.stopPropagation()}
            />
            {selectedImage.title && (
              <p className="mt-3 text-sm text-neutral-200 font-medium text-center">{selectedImage.title}</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
