/** Carte d'un cosmétique dans la grille du catalogue. */
import { Loader2, Lock } from "lucide-react";
import { CapePreview, Price, RARITY, type CosmeticItem } from "./shared";

type Props = {
  item: CosmeticItem;
  selected: boolean;
  owned: boolean;
  worn: boolean;
  working: boolean;
  affordable: boolean;
  onSelect: () => void;
};

export function CosmeticCard({ item, selected, owned, worn, working, affordable, onSelect }: Props) {
  const rarity = RARITY[item.rarity];
  return (
    <button
      onClick={onSelect}
      aria-pressed={selected}
      disabled={working}
      className={`group relative flex flex-col overflow-hidden rounded-[18px] border-2 bg-gradient-to-br from-[#282141] via-[#1d1d21] to-[#161619] p-3 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        worn ? "border-accent" : selected ? "border-accent-700" : "border-divider hover:border-neutral-700"
      } ${!affordable && !selected ? "opacity-60" : ""}`}
    >
      <span
        className="pointer-events-none absolute -top-8 -right-8 h-24 w-24 rounded-full blur-2xl transition-opacity"
        style={{ background: rarity.glow, opacity: worn ? 0.9 : 0.25 }}
      />

      <div className="relative mb-3 grid h-[104px] place-items-center">
        {item.type === "cape" ? (
          <CapePreview url={item.textureUrl ?? item.previewUrl} size={5} />
        ) : (
          <img src={item.previewUrl} alt="" className="max-h-[96px] max-w-full object-contain" style={{ imageRendering: "pixelated" }} />
        )}
        {working && (
          <span className="absolute inset-0 grid place-items-center rounded-[12px] bg-black/50">
            <Loader2 className="h-5 w-5 animate-spin text-ink" />
          </span>
        )}
        {!affordable && !working && (
          <span className="absolute inset-0 grid place-items-center rounded-[12px] bg-black/45">
            <Lock className="h-5 w-5 text-neutral-300" />
          </span>
        )}
      </div>

      <span className="relative truncate text-sm font-semibold text-ink">{item.name}</span>
      <span className="relative mt-0.5 flex items-center justify-between gap-2">
        <Price value={item.price} owned={owned} />
        <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: rarity.color }}>
          {rarity.label}
        </span>
      </span>

      {worn && (
        <span className="relative mt-2 rounded-[8px] bg-accent py-1 text-center text-[11px] font-bold text-ink">EQUIPE</span>
      )}
    </button>
  );
}
