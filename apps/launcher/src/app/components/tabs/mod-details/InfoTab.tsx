/** Onglet « Liens & Détails » : métadonnées du projet et liens externes. */
import { CodeIcon as Code2, ArrowSquareOutIcon as ExternalLink, GlobeIcon as Globe, InfoIcon as Info, StackIcon as Layers, ChatCircleIcon as MessageSquare, type Icon as LucideIcon } from "@phosphor-icons/react";
import type { ModProject, ModSearchHit } from "../../../../shared/api/modsClient";
import { openLink } from "./ui";

type Props = { hit: ModSearchHit; project: ModProject | null };

function Row({ label, children, last }: { label: string; children: React.ReactNode; last?: boolean }) {
  return (
    <div className={`flex justify-between py-1 ${last ? "" : "border-b border-divider/40"}`}>
      <span className="text-neutral-400">{label}</span>
      {children}
    </div>
  );
}

function LinkButton({ icon: Icon, iconClass, label, url }: { icon: LucideIcon; iconClass: string; label: string; url: string }) {
  return (
    <button
      type="button"
      onClick={() => openLink(url)}
      className="w-full flex items-center justify-between p-3 rounded-lg border border-divider hover:border-accent hover:bg-well/50 text-neutral-200 transition-colors text-xs sm:text-sm font-medium"
    >
      <span className="flex items-center gap-2.5">
        <Icon className={`w-4 h-4 ${iconClass}`} />
        {label}
      </span>
      <ExternalLink className="w-3.5 h-3.5 text-neutral-400" />
    </button>
  );
}

export function InfoTab({ hit, project }: Props) {
  const slug = project?.slug || hit.slug;
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
      <div className="bg-surface border border-divider rounded-xl p-5 space-y-4">
        <h3 className="text-base font-bold text-ink flex items-center gap-2 border-b border-divider pb-3">
          <Info className="w-4 h-4 text-accent" />
          Informations générales
        </h3>
        <div className="space-y-3 text-xs sm:text-sm">
          <Row label="Auteur"><span className="font-semibold text-ink">{hit.author}</span></Row>
          <Row label="Identifiant Modrinth"><span className="font-mono text-neutral-300">{slug}</span></Row>
          <Row label="Téléchargements"><span className="font-semibold text-ink">{hit.downloads.toLocaleString()}</span></Row>
          <Row label="Côté client"><span className="capitalize text-neutral-200">{project?.client_side || "Supporté"}</span></Row>
          <Row label="Côté serveur"><span className="capitalize text-neutral-200">{project?.server_side || "Supporté"}</span></Row>
          <Row label="Licence" last><span className="font-semibold text-accent-300">{project?.license?.name || "Non spécifiée"}</span></Row>
        </div>
      </div>

      <div className="bg-surface border border-divider rounded-xl p-5 space-y-4">
        <h3 className="text-base font-bold text-ink flex items-center gap-2 border-b border-divider pb-3">
          <ExternalLink className="w-4 h-4 text-accent" />
          Liens externes
        </h3>
        <div className="space-y-2">
          <LinkButton icon={Globe} iconClass="text-accent" label="Page officielle sur Modrinth" url={`https://modrinth.com/mod/${slug}`} />
          {project?.source_url && <LinkButton icon={Code2} iconClass="text-neutral-300" label="Dépôt du code source" url={project.source_url} />}
          {project?.issues_url && <LinkButton icon={Info} iconClass="text-warning" label="Signaler un bug (Issue Tracker)" url={project.issues_url} />}
          {project?.discord_url && <LinkButton icon={MessageSquare} iconClass="text-[#5865F2]" label="Serveur Discord communautaire" url={project.discord_url} />}
          {project?.wiki_url && <LinkButton icon={Layers} iconClass="text-success" label="Documentation & Wiki" url={project.wiki_url} />}
        </div>
      </div>
    </div>
  );
}
