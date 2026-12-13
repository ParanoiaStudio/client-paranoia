/** Panneau de détail d'un cosmétique sélectionné + bouton acheter / équiper / retirer. */
import { CircleNotchIcon as Loader2, XIcon as X } from "@phosphor-icons/react";
import { RARITY, type CosmeticItem } from "./shared";

type Props = {
  item: CosmeticItem;
  owned: boolean;
  worn: boolean;
  balance: number;
  unlimited: boolean;
  busy: boolean;
  /** Une autre action est en cours. */
  locked: boolean;
  onAct: () => void;
  onClose: () => void;
};

export function DetailPanel({ item, owned, worn, balance, unlimited, busy, locked, onAct, onClose }: Props) {
  const rarity = RARITY[item.rarity];
  const missing = !owned && !unlimited && balance < item.price;
  const label = owned
    ? worn
      ? "Retirer"
      : "Équiper"
    : missing
      ? `Il manque ${(item.price - balance).toLocaleString("fr-FR")} paracoins`
      : item.price === 0
        ? "Obtenir et équiper"
        : `Acheter pour ${item.price.toLocaleString("fr-FR")} paracoins`;

  return (
    <div className="sticky bottom-0 mt-auto flex flex-col gap-3 rounded-[14px] border border-divider bg-ground p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="m-0 truncate text-sm font-semibold text-ink">{item.name}</p>
          <p className="m-0 mt-0.5 text-xs" style={{ color: rarity.color }}>{rarity.label}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer l'aperçu"
          className="grid size-6 shrink-0 place-items-center rounded-sm text-neutral-400 hover:bg-well hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <X className="size-3.5" />
        </button>
      </div>

      {item.type !== "cape" && (
        <img
          src={item.previewUrl}
          alt={`Aperçu de ${item.name}`}
          className="mx-auto max-h-[72px] object-contain"
          style={{ imageRendering: "pixelated" }}
        />
      )}

      <p className="m-0 text-xs leading-relaxed text-neutral-400">
        {item.type === "cape"
          ? worn
            ? "Tu portes cette cape."
            : "Aperçu sur ton personnage. Rien n'est acheté ni équipé tant que tu ne confirmes pas."
          : "Pas d'aperçu 3D pour ce type d'objet : voici son image."}
      </p>

      <button
        type="button"
        onClick={onAct}
        disabled={locked || missing}
        className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium transition-[background-color,transform] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
          owned && worn ? "border border-divider hover:bg-well" : "bg-accent-700 text-white hover:bg-accent-600"
        }`}
      >
        {busy && <Loader2 className="size-4 animate-spin" />}
        {label}
      </button>
    </div>
  );
}
