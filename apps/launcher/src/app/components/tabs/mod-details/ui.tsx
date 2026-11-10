/** Utilitaires partagés par les onglets de la fiche d'un mod : ouverture de liens et styles. */
import { invoke } from "@tauri-apps/api/core";

/** Ouvre une URL dans le navigateur système (repli sur window.open hors Tauri). */
export function openLink(url: string | null | undefined) {
  if (!url) return;
  invoke("open_external_url", { url }).catch(() => {
    window.open(url, "_blank", "noopener,noreferrer");
  });
}

/** Styles du Markdown de la description Modrinth. */
export const MARKDOWN_CLASS = `text-neutral-200 text-sm leading-relaxed space-y-4
  [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-ink [&_h1]:mt-6 [&_h1]:mb-3 [&_h1]:pb-2 [&_h1]:border-b [&_h1]:border-divider
  [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink [&_h2]:mt-5 [&_h2]:mb-2.5
  [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-ink [&_h3]:mt-4 [&_h3]:mb-2
  [&_p]:text-neutral-300 [&_p]:leading-relaxed [&_p]:mb-3
  [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-4 [&_ul]:text-neutral-300 [&_ul]:space-y-1
  [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-4 [&_ol]:text-neutral-300 [&_ol]:space-y-1
  [&_li]:text-neutral-300
  [&_code]:bg-well [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded-md [&_code]:text-accent-300 [&_code]:font-mono [&_code]:text-xs
  [&_pre]:bg-ground [&_pre]:border [&_pre]:border-divider [&_pre]:rounded-xl [&_pre]:p-4 [&_pre]:overflow-x-auto [&_pre]:my-4
  [&_pre_code]:bg-transparent [&_pre_code]:p-0
  [&_a]:text-accent [&_a]:underline hover:[&_a]:text-accent-300
  [&_blockquote]:border-l-4 [&_blockquote]:border-accent/60 [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-neutral-400 [&_blockquote]:my-4
  [&_img]:rounded-xl [&_img]:max-w-full [&_img]:h-auto [&_img]:my-4 [&_img]:shadow-md [&_img]:border [&_img]:border-divider
  [&_table]:w-full [&_table]:border-collapse [&_table]:my-4 [&_table]:text-xs
  [&_th]:border [&_th]:border-divider [&_th]:bg-surface [&_th]:p-2.5 [&_th]:text-left [&_th]:font-semibold [&_th]:text-ink
  [&_td]:border [&_td]:border-divider [&_td]:p-2.5 [&_td]:text-neutral-300`;
