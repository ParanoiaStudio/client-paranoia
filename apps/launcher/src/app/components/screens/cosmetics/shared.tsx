/** Types, constantes et petits composants partagés de l'écran Cosmétiques. */
import { CheckIcon as Check } from "@phosphor-icons/react";

export type CosmeticType = "cape" | "wings" | "halo" | "hat" | "particle" | "emote" | "back" | "pet" | "shield";

export interface CosmeticItem {
  id: string;
  type: CosmeticType;
  name: string;
  previewUrl: string;
  textureUrl?: string;
  rarity: "common" | "rare" | "epic" | "legendary";
  price: number;
}

export interface CosmeticsProfile {
  uuid: string;
  username: string;
  /** `null` = paracoins illimités (compte admin). */
  balance: number | null;
  admin: boolean;
  owned: string[];
  equipped: string[];
}

export const RARITY: Record<CosmeticItem["rarity"], { label: string; color: string; glow: string }> = {
  common: { label: "Commun", color: "#8d84a8", glow: "rgba(139,139,150,.35)" },
  rare: { label: "Rare", color: "#4a9eff", glow: "rgba(74,158,255,.35)" },
  epic: { label: "Épique", color: "#8b5cf6", glow: "rgba(147,9,239,.45)" },
  legendary: { label: "Légendaire", color: "#ffb020", glow: "rgba(255,176,32,.45)" },
};

export const CATEGORIES: { id: CosmeticType | "tout"; label: string }[] = [
  { id: "tout", label: "Tout" },
  { id: "cape", label: "Capes" },
  { id: "wings", label: "Ailes" },
  { id: "halo", label: "Tête" },
  { id: "hat", label: "Chapeaux" },
  { id: "particle", label: "Auras" },
  { id: "back", label: "Dos" },
  { id: "pet", label: "Familiers" },
  { id: "shield", label: "Boucliers" },
  { id: "emote", label: "Émotes" },
];

export const SLOTS: { type: CosmeticType; label: string }[] = [
  { type: "cape", label: "Cape" },
  { type: "wings", label: "Ailes" },
  { type: "halo", label: "Tête" },
  { type: "particle", label: "Aura" },
  { type: "back", label: "Dos" },
  { type: "pet", label: "Familier" },
  { type: "shield", label: "Bouclier" },
  { type: "hat", label: "Chapeau" },
];

/** Découpe la face arrière d'une texture de cape (atlas 64×32) en pixel-art. */
export function CapePreview({ url, size = 5 }: { url: string; size?: number }) {
  return (
    <div
      className="rounded-[6px] ring-1 ring-ink/10"
      style={{
        width: 10 * size,
        height: 16 * size,
        backgroundImage: `url(${url})`,
        backgroundSize: `${64 * size}px ${32 * size}px`,
        backgroundPosition: `-${1 * size}px -${1 * size}px`,
        backgroundRepeat: "no-repeat",
        imageRendering: "pixelated",
      }}
    />
  );
}

export function Price({ value, owned }: { value: number; owned: boolean }) {
  if (owned) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-success">
        <Check className="h-3 w-3" /> Possédé
      </span>
    );
  }
  if (value === 0) {
    return <span className="text-[11px] font-semibold text-neutral-300">Offert</span>;
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink">
      <span className="grid h-3 w-3 place-items-center rounded-full bg-accent text-[8px] font-black">P</span>
      {value.toLocaleString("fr-FR")}
    </span>
  );
}
