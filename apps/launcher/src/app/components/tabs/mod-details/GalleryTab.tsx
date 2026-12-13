/** Onglet « Galerie » : grille de captures, clic pour agrandir. */
import type { ModProject } from "../../../../shared/api/modsClient";

type Image = NonNullable<ModProject["gallery"]>[number];

export function GalleryTab({ gallery, onSelect }: { gallery: Image[]; onSelect: (img: { url: string; title?: string | undefined }) => void }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {gallery.map((img, i) => (
        <button
          type="button"
          key={i}
          onClick={() => onSelect({ url: img.url, title: img.title })}
          className="group relative block w-full text-left focus-visible:outline-2 focus-visible:outline-accent cursor-pointer overflow-hidden rounded-xl border border-divider bg-surface transition-all hover:border-accent hover:shadow-lg"
        >
          <img
            src={img.url}
            alt={img.title || "Capture d'écran du mod"}
            className="w-full h-52 object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            loading="lazy"
          />
          <div className="p-3 bg-ground/90 border-t border-divider">
            <h4 className="text-xs font-semibold text-ink truncate">{img.title || `Capture #${i + 1}`}</h4>
            {img.description && <p className="text-[11px] text-neutral-400 truncate mt-0.5">{img.description}</p>}
          </div>
        </button>
      ))}
    </div>
  );
}
