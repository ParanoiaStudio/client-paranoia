/** Navigation latérale des paramètres : groupes de sections + « Tout afficher ». */
import { CoffeeIcon as Coffee, CpuIcon as Cpu, BracketsCurlyIcon as FileJson, GlobeIcon as Globe, StackIcon as Layers, MonitorIcon as Monitor, SlidersHorizontalIcon as Sliders, type Icon as LucideIcon } from "@phosphor-icons/react";
import type { SettingsSection } from "../parametres.constants";
import { FOCUS } from "./ui";

type Item = { id: SettingsSection; label: string; icon: LucideIcon; badge?: string };

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Affichage & Système",
    items: [
      { id: "window", label: "Fenêtre & Affichage", icon: Monitor },
      { id: "behavior", label: "Comportement", icon: Sliders },
      { id: "language", label: "Langue d'affichage", icon: Globe },
    ],
  },
  {
    title: "Instances & Jeu",
    items: [
      { id: "java", label: "Installations Java", icon: Coffee, badge: "8-25" },
      { id: "ram", label: "Mémoire vive (RAM)", icon: Cpu },
    ],
  },
  {
    title: "Outils & Avancé",
    items: [
      { id: "import", label: "Import de profil", icon: FileJson },
      { id: "all", label: "Tout afficher", icon: Layers },
    ],
  },
];

type Props = { active: SettingsSection; onSelect: (s: SettingsSection) => void };

export function SettingsNav({ active, onSelect }: Props) {
  return (
    <nav
      aria-label="Catégories des paramètres"
      className="w-full md:w-56 shrink-0 bg-surface/70 border border-divider rounded-xl p-3 space-y-4"
    >
      {GROUPS.map((group) => (
        <div key={group.title}>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 px-2 block mb-1.5">
            {group.title}
          </span>
          <div className="space-y-0.5">
            {group.items.map(({ id, label, icon: Icon, badge }) => (
              <button
                key={id}
                type="button"
                onClick={() => onSelect(id)}
                aria-current={active === id ? "true" : undefined}
                className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer ${FOCUS} ${
                  active === id
                    ? "bg-accent/15 text-accent-200 border-l-2 border-accent font-semibold"
                    : "text-neutral-300 hover:text-ink hover:bg-well/60"
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0 text-accent" />
                  <span className="truncate">{label}</span>
                </span>
                {badge && (
                  <span className="text-[10px] bg-well text-neutral-400 px-1.5 py-0.5 rounded border border-divider">
                    {badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}
