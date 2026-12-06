/**
 * Briques visuelles partagées par les sections de paramètres :
 * carte de section, anneau de focus, styles de champs et de pastilles.
 */
import type { ReactNode } from "react";
import type { Icon as LucideIcon } from "@phosphor-icons/react";

export const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
export const FIELD = `w-full bg-well border border-divider rounded-lg px-3 py-2 text-xs text-ink font-mono placeholder:text-neutral-500 transition-colors ${FOCUS}`;

/** Style d'un bouton de choix (preset RAM, résolution) selon son état actif. */
export const choice = (active: boolean) =>
  `rounded-lg border transition-colors cursor-pointer ${FOCUS} ${
    active
      ? "border-accent bg-accent/15 text-ink"
      : "border-divider bg-well/40 hover:border-neutral-500 text-neutral-300 hover:text-ink"
  }`;

type SectionCardProps = {
  icon: LucideIcon;
  title: string;
  description: string;
  /** Contrôles alignés à droite de l'en-tête. */
  actions?: ReactNode;
  children: ReactNode;
};

export function SectionCard({ icon: Icon, title, description, actions, children }: SectionCardProps) {
  return (
    <section className="bg-surface border border-divider rounded-xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-well flex items-center justify-center text-accent">
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-ink">{title}</h2>
            <p className="text-xs text-neutral-400">{description}</p>
          </div>
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
