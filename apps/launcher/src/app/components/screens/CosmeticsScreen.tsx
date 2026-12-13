/**
 * Écran « Cosmétiques » : catalogue filtrable (capes, ailes, auréoles…),
 * achat / équipement en un clic et casier avec aperçu 3D du joueur.
 * Les données viennent de `useCosmetics`, l'affichage des composants de `cosmetics/`.
 */
import { useMemo, useState } from "react";
import { InfinityIcon as InfinityIcon, CircleNotchIcon as Loader2 } from "@phosphor-icons/react";
import { ScreenHeader } from "./ScreenHeader";
import { CosmeticCard } from "./cosmetics/CosmeticCard";
import { DetailPanel } from "./cosmetics/DetailPanel";
import { Locker } from "./cosmetics/Locker";
import { CATEGORIES, type CosmeticType } from "./cosmetics/shared";
import { useCosmetics } from "./cosmetics/useCosmetics";

export function CosmeticsScreen() {
  const c = useCosmetics();
  const { catalog, profile, owned, equipped } = c;
  const [category, setCategory] = useState<CosmeticType | "tout">("tout");
  const [selected, setSelected] = useState<string | null>(null);
  const [previewSkin, setPreviewSkin] = useState<string | null>(null);

  const visible = useMemo(
    () => (category === "tout" ? catalog : catalog.filter((item) => item.type === category)),
    [catalog, category],
  );

  const detail = selected ? catalog.find((item) => item.id === selected) : null;
  const previewing = detail?.type === "cape" && !equipped.has(detail.id) ? detail : null;
  const wornCape = catalog.find((item) => item.type === "cape" && equipped.has(item.id));
  const shownCape = (previewing ?? wornCape)?.textureUrl ?? (previewing ?? wornCape)?.previewUrl;
  const unlimited = profile?.balance === null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 p-6">
      <ScreenHeader title="Cosmétiques" subtitle="Capes, ailes et effets visibles par les autres joueurs Paranoia.">
        <div className="flex items-center gap-2 rounded-md border border-divider bg-surface px-3 py-2">
          <span className="grid size-5 place-items-center rounded-full bg-gradient-to-br from-accent-600 to-accent-500 text-[10px] font-black text-accent-100">
            P
          </span>
          {unlimited ? (
            <span role="img" aria-label="Paracoins illimités" className="flex items-center gap-1 text-sm font-bold text-warning" title="Compte administrateur : paracoins illimités">
              <InfinityIcon className="h-4 w-4" />
            </span>
          ) : (
            <span className="text-sm font-bold tabular-nums">{profile ? (profile.balance ?? 0).toLocaleString("fr-FR") : "…"}</span>
          )}
        </div>
      </ScreenHeader>

      {c.error && (
        <div role="alert" className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-md border border-danger/40 bg-danger/10 px-4 py-2.5 text-sm text-danger">
          <span>{c.error}</span>
          <button
            type="button"
            onClick={() => void c.refresh()}
            className="rounded-md border border-danger/40 px-2.5 py-1 text-xs font-semibold hover:bg-danger/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
          >
            Réessayer
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-4">
        <nav className="flex w-[140px] shrink-0 flex-col gap-1.5 overflow-y-auto lg:w-[190px] rounded-[18px] border border-well bg-surface p-3">
          {CATEGORIES.map((entry) => {
            const count = entry.id === "tout" ? catalog.length : catalog.filter((item) => item.type === entry.id).length;
            return (
              <button
                key={entry.id}
                aria-pressed={category === entry.id}
                onClick={() => setCategory(entry.id)}
                className={`flex shrink-0 items-center justify-between rounded-[12px] px-3.5 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  category === entry.id
                    ? "bg-gradient-to-r from-accent/25 to-transparent text-ink"
                    : "text-neutral-300 hover:bg-well hover:text-ink"
                }`}
              >
                <span>{entry.label}</span>
                <span className="text-xs tabular-nums text-neutral-500">{count}</span>
              </button>
            );
          })}
        </nav>

        <section className="min-w-0 flex-1 overflow-y-auto rounded-[18px] border border-well bg-surface p-5">
          {c.loading ? (
            <div role="status" aria-label="Chargement des cosmétiques" className="grid h-full place-items-center text-neutral-500">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : visible.length === 0 ? (
            <div className="grid h-full place-items-center px-8 text-center">
              <div className="flex flex-col items-center gap-2">
                <p className="text-sm font-semibold text-ink">{c.error && catalog.length === 0 ? "Catalogue indisponible" : "Rien dans cette catégorie"}</p>
                <p className="max-w-[42ch] text-xs text-neutral-500">
                  {c.error && catalog.length === 0
                    ? "Vérifie ta connexion, puis clique sur « Réessayer »."
                    : "Les cosmétiques apparaissent ici dès qu'ils sont ajoutés au catalogue."}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(158px,1fr))] gap-4">
              {visible.map((item) => {
                const isOwned = owned.has(item.id);
                return (
                  <CosmeticCard
                    key={item.id}
                    item={item}
                    selected={selected === item.id}
                    owned={isOwned}
                    worn={equipped.has(item.id)}
                    working={c.busy === item.id}
                    affordable={isOwned || unlimited || (profile?.balance ?? 0) >= item.price}
                    onSelect={() => setSelected(selected === item.id ? null : item.id)}
                  />
                );
              })}
            </div>
          )}
        </section>

        <Locker
          username={profile?.username}
          skinUrl={previewSkin ?? c.skinUrl}
          capeUrl={shownCape}
          previewingName={previewing?.name}
          equippedByType={c.equippedByType}
          busy={c.busy}
          onPreviewSkin={setPreviewSkin}
          onSkinApplied={c.setSkinUrl}
          onClearSlot={(type) => void c.clearSlot(type)}
        >
          {detail && (
            <DetailPanel
              item={detail}
              owned={owned.has(detail.id)}
              worn={equipped.has(detail.id)}
              balance={profile?.balance ?? 0}
              unlimited={unlimited}
              busy={c.busy === detail.id}
              locked={c.busy !== null}
              onAct={() => void c.act(detail)}
              onClose={() => setSelected(null)}
            />
          )}
          {profile?.admin && (
            <p className="rounded-[12px] border border-[#ffb020]/25 bg-[#ffb020]/10 px-3 py-2 text-[11px] leading-relaxed text-warning">
              Compte administrateur : paracoins illimités, rien ne t'est facturé.
            </p>
          )}
        </Locker>
      </div>
    </div>
  );
}
