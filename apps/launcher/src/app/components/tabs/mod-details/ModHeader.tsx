/** En-tête de la fiche d'un mod : icône, titre, stats, bouton d'installation et onglets. */
import { CheckIcon as Check, CodeIcon as Code2, DownloadSimpleIcon as Download, FileTextIcon as FileText, ClockCounterClockwiseIcon as History, ImagesIcon as Images, InfoIcon as Info, CircleNotchIcon as Loader2, PlusIcon as Plus, ShieldIcon as Shield } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import type { ModProject, ModSearchHit } from "../../../../shared/api/modsClient";
import { openLink } from "./ui";

export type ActiveTab = "description" | "gallery" | "versions" | "info";

type Props = {
  hit: ModSearchHit;
  project: ModProject | null;
  versionCount: number;
  galleryCount: number;
  activeTab: ActiveTab;
  onTab: (tab: ActiveTab) => void;
  onInstall: () => void;
  isInstalling: boolean;
  isInstalled: boolean;
};

export function ModHeader({ hit, project, versionCount, galleryCount, activeTab, onTab, onInstall, isInstalling, isInstalled }: Props) {
  const { t } = useTranslation();
  const categories = project?.categories || hit.categories || [];

  const tabs: { id: ActiveTab; icon: typeof Info; label: string; hidden?: boolean }[] = [
    { id: "description", icon: FileText, label: "Description" },
    { id: "gallery", icon: Images, label: `Galerie (${galleryCount})`, hidden: galleryCount === 0 },
    { id: "versions", icon: History, label: `Versions ${versionCount > 0 ? `(${versionCount})` : ""}` },
    { id: "info", icon: Info, label: "Liens & Détails" },
  ];

  return (
    <div className="p-6 border-b border-divider bg-surface/50 shrink-0">
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
        {hit.iconUrl ? (
          <img
            src={hit.iconUrl}
            alt=""
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl shrink-0 object-cover bg-ground border border-divider shadow-md"
          />
        ) : (
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-well border border-divider shrink-0 flex items-center justify-center">
            <span className="text-3xl text-neutral-500 font-bold">?</span>
          </div>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <h2 className="text-xl sm:text-2xl font-bold text-ink truncate">{hit.title}</h2>
            {categories.slice(0, 3).map((cat) => (
              <span
                key={cat}
                className="px-2 py-0.5 text-[11px] font-semibold bg-accent-900/60 border border-accent-700/50 text-accent-300 rounded-md capitalize"
              >
                {cat}
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-neutral-400 mb-3">
            <span>{t("mods.by")} <strong className="text-neutral-200">{hit.author}</strong></span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <Download className="w-3.5 h-3.5 text-accent" />
              {hit.downloads.toLocaleString()} téléchargements
            </span>
            {project?.license?.name && (
              <>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5 text-neutral-400" />
                  {project.license.name}
                </span>
              </>
            )}
          </div>

          <p className="text-neutral-300 text-xs sm:text-sm line-clamp-2">{project?.description || hit.description}</p>
        </div>

        <div className="shrink-0 w-full sm:w-auto mt-2 sm:mt-0 flex sm:flex-col gap-2">
          <button
            type="button"
            onClick={onInstall}
            disabled={isInstalling || isInstalled}
            className="w-full sm:w-auto px-5 py-2.5 bg-accent text-on-accent disabled:opacity-50 disabled:bg-well disabled:text-neutral-500 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-all hover:brightness-110 shadow-sm"
          >
            {isInstalling ? <Loader2 className="w-4 h-4 animate-spin" /> : isInstalled ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{isInstalled ? "Déjà installé" : "Installer dans le profil"}</span>
          </button>

          {project?.source_url && (
            <button
              type="button"
              onClick={() => openLink(project.source_url)}
              className="hidden sm:flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-divider hover:border-neutral-600 text-xs text-neutral-300 hover:text-ink transition-colors"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Code source</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 mt-5 border-t border-divider pt-3">
        {tabs.filter((tab) => !tab.hidden).map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => onTab(id)}
            aria-pressed={activeTab === id}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === id
                ? "bg-accent/20 border border-accent text-ink"
                : "text-neutral-400 hover:text-ink hover:bg-well border border-transparent"
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
