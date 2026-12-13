/** Section « Fenêtre de jeu » : plein écran et résolution au lancement. */
import { MonitorIcon as Monitor, PaletteIcon as Palette } from "@phosphor-icons/react";
import { ToggleSwitch } from "../ToggleSwitch";
import { RESOLUTION_PRESETS } from "../parametres.constants";
import { THEME_PREFERENCES, type ThemePreference } from "../../../theme/season";
import { FIELD, SectionCard, choice } from "./ui";

const THEME_LABELS: Record<ThemePreference, string> = {
  auto: "Automatique",
  nocturne: "Sombre",
  halloween: "Halloween",
};

type Props = {
  theme: ThemePreference;
  onTheme: (theme: ThemePreference) => void;
  fullscreen: boolean;
  width: number;
  height: number;
  onFullscreen: (v: boolean) => void;
  onSize: (width: number, height: number) => void;
};

export function WindowSection({ theme, onTheme, fullscreen, width, height, onFullscreen, onSize }: Props) {
  return (
    <>
      <SectionCard icon={Palette} title="Apparence du launcher" description="Le mode automatique suit le thème de saison.">
        <label htmlFor="launcher-theme" className="block text-xs font-medium text-neutral-300">Thème</label>
        <select
          id="launcher-theme"
          className={FIELD}
          value={theme}
          onChange={(event) => {
            const selected = THEME_PREFERENCES.find((option) => option === event.target.value);
            if (selected) onTheme(selected);
          }}
        >
          {THEME_PREFERENCES.map((option) => (
            <option key={option} value={option}>{THEME_LABELS[option]}</option>
          ))}
        </select>
      </SectionCard>
      <SectionCard
        icon={Monitor}
        title="Fenêtre de jeu"
        description="Résolution et mode d'affichage au lancement de Minecraft."
      >
        <div className="pt-3 border-t border-divider">
          <ToggleSwitch
            id="fullscreen-mode-toggle"
            checked={fullscreen}
            onChange={onFullscreen}
            label="Lancer en plein écran"
            description="Démarre Minecraft directement en plein écran (touche F11 en jeu pour basculer)."
          />
        </div>

        {!fullscreen && (
          <div className="pt-3 border-t border-divider space-y-3">
            <span className="text-xs font-semibold text-neutral-300 block mb-1">Résolutions standard :</span>
            <div className="grid grid-cols-3 gap-2">
              {RESOLUTION_PRESETS.map((res) => (
                <button
                  key={res.label}
                  type="button"
                  onClick={() => onSize(res.width, res.height)}
                  aria-pressed={width === res.width && height === res.height}
                  className={`p-2 text-center ${choice(width === res.width && height === res.height)}`}
                >
                  <span className="block text-xs font-semibold">{res.label}</span>
                  <span className="block text-[11px] font-mono text-neutral-400">{res.width} × {res.height}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-4 pt-1">
              <div>
                <label htmlFor="res-w" className="text-xs font-medium text-neutral-300 block mb-1.5">Largeur (pixels)</label>
                <input id="res-w" type="number" min={640} max={3840} value={width} onChange={(e) => onSize(Number(e.target.value), height)} className={FIELD} />
              </div>
              <div>
                <label htmlFor="res-h" className="text-xs font-medium text-neutral-300 block mb-1.5">Hauteur (pixels)</label>
                <input id="res-h" type="number" min={480} max={2160} value={height} onChange={(e) => onSize(width, Number(e.target.value))} className={FIELD} />
              </div>
            </div>

            <p className="text-xs text-neutral-400">
              Définissez des dimensions inférieures à celles de votre moniteur pour conserver la visibilité de vos barres de tâches.
            </p>
          </div>
        )}
      </SectionCard>
    </>
  );
}
