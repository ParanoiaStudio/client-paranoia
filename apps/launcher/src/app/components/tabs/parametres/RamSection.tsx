/** Section « Mémoire vive » : presets rapides et curseurs Xms / Xmx (en Go). */
import { CpuIcon as Cpu } from "@phosphor-icons/react";
import { RAM_PRESETS } from "../parametres.constants";
import { FOCUS, SectionCard, choice } from "./ui";

type Props = {
  ramMin: number;
  ramMax: number;
  onMin: (go: number) => void;
  onMax: (go: number) => void;
  onPreset: (min: number, max: number) => void;
};

function Slider({ id, label, ariaLabel, value, onChange }: { id: string; label: string; ariaLabel: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="bg-well/40 border border-divider rounded-lg p-3.5">
      <div className="flex items-center justify-between mb-2">
        <label htmlFor={id} className="text-xs font-medium text-neutral-300">{label}</label>
        <span className="text-ink font-mono font-bold text-sm bg-well px-2 py-0.5 rounded border border-divider">
          {value} Go
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={1}
        max={16}
        value={value}
        aria-label={ariaLabel}
        aria-valuemin={1}
        aria-valuemax={16}
        aria-valuenow={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`w-full accent-accent cursor-pointer h-2 bg-well rounded-lg appearance-none ${FOCUS}`}
      />
      <div className="flex justify-between text-[11px] text-neutral-400 font-mono mt-1">
        <span>1 Go</span>
        <span>8 Go</span>
        <span>16 Go</span>
      </div>
    </div>
  );
}

export function RamSection({ ramMin, ramMax, onMin, onMax, onPreset }: Props) {
  return (
    <SectionCard
      icon={Cpu}
      title="Mémoire vive (RAM)"
      description="Allocation mémoire minimale et maximale allouée à Minecraft."
    >
      <div className="pt-3 border-t border-divider">
        <span className="text-xs font-semibold text-neutral-300 block mb-2">Configurations rapides :</span>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {RAM_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onPreset(preset.min, preset.max)}
              aria-pressed={ramMin === preset.min && ramMax === preset.max}
              className={`p-2.5 text-left ${choice(ramMin === preset.min && ramMax === preset.max)}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">{preset.label}</span>
                <span className="text-[11px] font-mono text-neutral-400">{preset.min}-{preset.max} Go</span>
              </div>
              <span className="block text-[11px] text-neutral-400 mt-1 line-clamp-1">{preset.description}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
        <Slider id="ram-min" label="RAM minimale (Xms)" ariaLabel="RAM minimale en Go" value={ramMin} onChange={onMin} />
        <Slider id="ram-max" label="RAM maximale (Xmx)" ariaLabel="RAM maximale en Go" value={ramMax} onChange={onMax} />
      </div>

      <p className="text-xs text-neutral-400 leading-relaxed">
        Conseil : 2 Go min et 4 Go max conviennent parfaitement pour le jeu standard. Pour les gros modpacks (All The Mods, packs de shaders), attribuez entre 6 et 8 Go.
      </p>
    </SectionCard>
  );
}
