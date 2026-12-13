/** Section « Langue » : bascule français / anglais (appliquée immédiatement). */
import { GlobeIcon as Globe } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import type { Lang } from "./useSettingsForm";
import { FOCUS, SectionCard } from "./ui";

const LANGS: { id: Lang; label: string }[] = [
  { id: "fr", label: "Français" },
  { id: "en", label: "English" },
];

export function LanguageSection({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  const { t } = useTranslation();
  return (
    <SectionCard
      icon={Globe}
      title={t("settings.language")}
      description="Langue utilisée pour les menus, infobulles et libellés de l'application."
    >
      <div className="pt-3 border-t border-divider flex items-center justify-between gap-4">
        <span className="text-xs text-neutral-300 font-medium">Sélectionnez votre langue :</span>
        <div className="flex items-center rounded-lg border border-divider bg-well p-1" role="group" aria-label={t("settings.language")}>
          {LANGS.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => onChange(l.id)}
              aria-pressed={lang === l.id}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${FOCUS} ${
                lang === l.id
                  ? "bg-accent/20 text-ink border border-accent/40 shadow-xs"
                  : "text-neutral-400 hover:text-ink border border-transparent"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>
    </SectionCard>
  );
}
