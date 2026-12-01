/** Colonne « Casier » : aperçu 3D du joueur, changement de skin, emplacements équipés. */
import { Loader2, X } from "lucide-react";
import { SkinViewer3D } from "../../../../components/SkinViewer3D";
import { SkinChanger } from "../../SkinChanger";
import { CapePreview, SLOTS, type CosmeticItem, type CosmeticType } from "./shared";

type Props = {
  username: string | undefined;
  skinUrl: string | undefined;
  capeUrl: string | undefined;
  previewingName: string | undefined;
  equippedByType: Map<CosmeticType, CosmeticItem>;
  busy: string | null;
  onPreviewSkin: (url: string | null) => void;
  onSkinApplied: (url: string | undefined) => void;
  onClearSlot: (type: CosmeticType) => void;
  children?: React.ReactNode;
};

export function Locker({ username, skinUrl, capeUrl, previewingName, equippedByType, busy, onPreviewSkin, onSkinApplied, onClearSlot, children }: Props) {
  return (
    <aside className="flex w-[264px] shrink-0 flex-col gap-4 overflow-y-auto rounded-[18px] border border-well bg-surface p-5">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-bold tracking-tight text-ink">Casier</h3>
        {username && <span className="truncate text-xs text-neutral-500">{username}</span>}
      </div>

      <div className="relative h-[210px] shrink-0 overflow-hidden rounded-[14px] border border-divider bg-gradient-to-b from-[#1c1a24] to-surface">
        <SkinViewer3D
          {...(skinUrl ? { skinUrl } : {})}
          {...(capeUrl ? { capeUrl } : {})}
          animation="breathe"
          turntable={!!capeUrl}
          className="h-full w-full"
        />
        {previewingName && (
          <span className="pointer-events-none absolute bottom-2 left-2 rounded-sm bg-ground/80 px-2 py-1 text-[11px] font-medium text-ink">
            Aperçu : {previewingName}
          </span>
        )}
      </div>

      <SkinChanger onPreview={onPreviewSkin} onApplied={onSkinApplied} />

      <div className="grid grid-cols-2 gap-3">
        {SLOTS.map((slot) => {
          const worn = equippedByType.get(slot.type);
          const working = busy === `slot-${slot.type}`;
          return (
            <div
              key={slot.type}
              className={`relative flex h-[84px] flex-col items-center justify-center gap-1 rounded-[14px] border-2 p-2 transition-colors ${
                worn ? "border-accent bg-gradient-to-br from-[#3a1a57] via-[#231430] to-[#17151b]" : "border-dashed border-neutral-700 bg-ground"
              }`}
            >
              {worn ? (
                <>
                  {slot.type === "cape" ? (
                    <CapePreview url={worn.textureUrl ?? worn.previewUrl} size={3} />
                  ) : (
                    <img src={worn.previewUrl} alt="" className="max-h-[48px] object-contain" style={{ imageRendering: "pixelated" }} />
                  )}
                  <span className="w-full truncate text-center text-[10px] font-medium text-ink">{worn.name}</span>
                  <button
                    onClick={() => onClearSlot(slot.type)}
                    disabled={working}
                    aria-label={`Retirer ${worn.name}`}
                    className="absolute top-1.5 right-1.5 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-neutral-300 transition-colors hover:bg-black/80 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                  >
                    {working ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
                  </button>
                </>
              ) : (
                <span className="text-[11px] font-medium text-neutral-700">{slot.label}</span>
              )}
            </div>
          );
        })}
      </div>

      {children}
    </aside>
  );
}
