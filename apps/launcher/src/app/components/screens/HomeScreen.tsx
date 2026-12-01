/**
 * Écran d'accueil : instance active, bouton JOUER, progression, skin et actualités.
 */
import { useState } from "react";
import { AlertTriangle, Bug, ChevronDown, Layers, Maximize2, Play, X } from "lucide-react";
import type {
	LauncherProfile,
	MicrosoftAccount,
	NewsItem,
} from "@paranoia/contracts";
import { ExpandableNews } from "../ExpandableNews";
import { Citrouille, LuneEtChauvesSouris } from "../shell/SeasonDecor";

import { SkinViewer3D } from "../../../components/SkinViewer3D";
import type { LaunchStatusResponse } from "../../../shared/api/launcherClient";

type HomeScreenProps = {
	profile: LauncherProfile | null;
	modCount: number | null;
	account: MicrosoftAccount | null;
	lobbyCape: string | undefined;
	/** Ce que la saison en cours annonce, ou null hors saison. */
	saison: { libelle: string; compte: string | null } | null;
	running: boolean;
	status: LaunchStatusResponse;
	news: NewsItem[];
	onPlay: () => void;
	onStop: () => void;
	onGoVersions: () => void;
	onGoCosmetics: () => void;
	onReportBug?: ((initialData?: { category?: string | undefined; description?: string | undefined } | undefined) => void) | undefined;
};

const FALLBACK_STATUS: Record<LaunchStatusResponse["state"], string> = {
	idle: "Prêt",
	downloading_java: "Installation de Java…",
	downloading_assets: "Téléchargement des ressources…",
	launching: "Démarrage du jeu…",
	running: "Minecraft en cours d'exécution",
	error: "Le lancement a échoué",
};

export function HomeScreen({
	profile,
	modCount,
	account,
	lobbyCape,
	saison,
	running,
	status,
	news,
	onPlay,
	onStop,
	onGoVersions,
	onGoCosmetics,
	onReportBug,
}: HomeScreenProps) {
	const [newsExpanded, setNewsExpanded] = useState(true);
	const [isFullNewsOpen, setIsFullNewsOpen] = useState(false);
	const progress = running ? Math.min(100, Math.max(0, status.progress)) : 0;
	const statusText = status.text.trim() || FALLBACK_STATUS[status.state];

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-auto">
			<section className="relative flex shrink-0 flex-wrap items-start justify-between gap-6 border-b border-divider bg-gradient-to-b from-surface to-ground p-6">
				{/* Premier dans le DOM, et les deux blocs qui suivent sont `relative`:
				    un élément positionné se peint au-dessus de ce qui ne l'est pas, et
				    sans cela la lune serait passée devant le titre. */}
				<LuneEtChauvesSouris />

				<div className="relative flex min-w-[300px] max-w-[620px] flex-1 flex-col gap-4">
					<div className="flex flex-wrap items-center gap-2.5">
						<span className="text-xs uppercase tracking-[0.16em] text-accent-300">
							Profil
						</span>
						{saison && (
							<span className="flex items-center gap-1.5 rounded-sm border border-accent-700 bg-accent-900 px-2 py-0.5 text-[11px] font-medium text-accent-200">
								<Citrouille className="size-[15px]" />
								{saison.libelle}
								{saison.compte && (
									<span className="text-accent-300/80">· {saison.compte}</span>
								)}
							</span>
						)}
					</div>

					<div className="flex flex-col gap-1.5">
						<h1 className="m-0 text-[42px] font-semibold leading-[1.05] tracking-[-0.03em]">
							{profile ? profile.name : "Aucune instance"}
						</h1>
						<p className="m-0 text-[15px] text-neutral-300">
							{profile
								? [
										profile.profileTypeId,
										`Minecraft ${profile.minecraftVersion}`,
										modCount !== null ? `${modCount} mods actifs` : null,
									]
										.filter(Boolean)
										.join(" · ")
								: "Crée une instance pour commencer à jouer."}
						</p>
					</div>

					<div className="flex flex-wrap items-center gap-6">
						<button
							type="button"
							disabled={!profile}
							onClick={running ? onStop : onPlay}
							className={`flex items-center gap-2 whitespace-nowrap rounded-md border-2 px-7 py-3.5 text-base font-semibold tracking-[0.04em] transition-[filter,background-color] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
								running
									? "border-danger text-danger focus-visible:outline-danger"
									: "border-accent text-accent shadow-[0_0_14px_-4px_var(--color-accent),inset_0_0_0_1px_var(--color-accent-700)] focus-visible:outline-accent"
							}`}
						>
							{running ? (
								<>
									<X className="size-4" />
									ARRÊTER
								</>
							) : (
								<>
									<Play className="size-4 fill-current" />
									JOUER
								</>
							)}
						</button>

						<button
							type="button"
							onClick={onGoVersions}
							className="flex items-center gap-2 whitespace-nowrap rounded-md border-2 border-divider bg-surface px-3 py-2.5 text-left transition-colors hover:border-accent-700 hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
						>
							<Layers className="size-[17px] text-accent-300" />
							<span className="flex flex-col gap-px leading-tight">
								<span className="text-[10.5px] uppercase tracking-[0.1em] text-neutral-400">
									Version
								</span>
								<span className="text-sm font-semibold">
									{profile ? profile.minecraftVersion : "—"}
								</span>
							</span>
							<ChevronDown className="size-3.5 text-neutral-400" />
						</button>
					</div>

					<div className="flex max-w-[440px] flex-col gap-1.5">
						<div className="flex items-baseline justify-between gap-3 text-[13px] leading-snug text-neutral-300">
							<span className={`min-w-0 truncate ${status.state === "error" ? "text-danger font-medium" : ""}`}>
								{statusText}
							</span>
							{running && status.state !== "running" && (
								<span className="whitespace-nowrap">{progress} %</span>
							)}
						</div>
						{status.state === "error" && (
							<button
								type="button"
								onClick={() =>
									onReportBug?.({
										category: "Crash au lancement / en jeu",
										description: `Le lancement de l'instance "${profile?.name ?? "Inconnue"}" (Minecraft ${profile?.minecraftVersion ?? ""}) a échoué avec l'erreur :\n${status.text || "Erreur de démarrage inattendue"}`,
									})
								}
								className="flex items-center gap-1.5 text-xs font-semibold text-danger hover:text-danger/80 transition-colors self-start mt-0.5"
							>
								<AlertTriangle className="size-3.5" />
								<span>Signaler ce crash</span>
							</button>
						)}
						{running && status.state !== "running" && (
							<div className="h-1.5 overflow-hidden rounded-[3px] bg-well shadow-[inset_0_0_0_1px_var(--color-divider)]">
								<div
									className="h-full bg-gradient-to-r from-accent-600 to-accent-300 shadow-[0_0_14px_0_var(--color-accent)] transition-[width] duration-200"
									style={{ width: `${progress}%` }}
								/>
							</div>
						)}
					</div>
				</div>

				<div className="elev-md relative flex w-[248px] shrink-0 flex-col gap-3 rounded-lg bg-surface p-4">
					<div className="flex items-center justify-between gap-2 text-xs font-medium uppercase tracking-[0.12em] text-neutral-400">
						<span>Skin</span>
						<span className="truncate normal-case tracking-normal text-accent-300">
							{account?.minecraftUsername ?? "Steve"}
						</span>
					</div>

					<div className="relative h-[220px] rounded-md bg-ground shadow-[inset_0_0_0_2px_var(--color-divider)]">
						<img
							alt=""
							aria-hidden
							draggable={false}
							src="/assets/paranoia-emblem.png"
							className="pointer-events-none absolute left-0 top-1/2 w-[300px] max-w-none -translate-x-[62%] -translate-y-[54%] opacity-25 mix-blend-lighten blur-[7px]"
						/>
						<div className="absolute inset-0 overflow-hidden rounded-md">
							<SkinViewer3D
								className="size-full"
								zoom={0.62}
								skinUrl={`https://minotar.net/skin/${account?.minecraftUsername ?? "Steve"}`}
								{...(lobbyCape ? { capeUrl: lobbyCape } : {})}
								paused={running}
							/>
						</div>
					</div>

					<button
						type="button"
						onClick={onGoCosmetics}
						className="flex items-center justify-center whitespace-nowrap rounded-md border-2 border-divider py-2 text-sm font-semibold transition-colors hover:border-accent-700 hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
					>
						Changer de skin
					</button>
				</div>
			</section>

			<section
				className={`flex flex-col transition-all ${
					newsExpanded ? "gap-4 p-6" : "gap-0 px-6 py-3.5"
				}`}
			>
				<div className="flex items-center justify-between">
					<div className="flex items-center gap-3">
						<h2 className="m-0 text-[17px] font-medium">Actualités du client</h2>
						<button
							type="button"
							onClick={() => onReportBug?.()}
							className="flex items-center gap-1.5 rounded-md border border-divider px-2.5 py-1 text-xs font-medium text-neutral-400 hover:text-ink hover:border-neutral-600 transition-colors"
							title="Signaler un bug ou un problème"
						>
							<Bug className="size-3.5 text-accent-400" />
							<span>Signaler un bug</span>
						</button>
					</div>
					<div className="flex items-center gap-2">
						{news.length > 0 && (
							<button
								type="button"
								onClick={() => setIsFullNewsOpen(true)}
								className="flex items-center gap-1.5 rounded-md border border-divider px-2.5 py-1 text-xs font-medium text-neutral-400 hover:text-ink hover:border-neutral-600 transition-colors"
								title="Voir toutes les actualités en grand"
							>
								<Maximize2 className="size-3.5 text-accent-400" />
								<span>Voir en grand</span>
							</button>
						)}
						<button
							type="button"
							onClick={() => setNewsExpanded((prev) => !prev)}
							aria-expanded={newsExpanded}
							className="flex items-center gap-1.5 text-xs text-neutral-400 hover:text-neutral-200 transition-colors"
						>
							<span>{newsExpanded ? "Réduire" : "Afficher"}</span>
							<ChevronDown
								className={`size-4 transition-transform duration-200 ${
									newsExpanded ? "" : "-rotate-90"
								}`}
							/>
						</button>
					</div>
				</div>

				{newsExpanded && (
					news.length === 0 ? (
						<p className="m-0 text-sm text-neutral-400">
							Aucune actualité pour le moment.
						</p>
					) : (
						<ExpandableNews
							news={news}
							isOpenInFull={isFullNewsOpen}
							onCloseFull={() => setIsFullNewsOpen(false)}
							onOpenFull={() => setIsFullNewsOpen(true)}
						/>
					)
				)}
			</section>
		</div>
	);
}
