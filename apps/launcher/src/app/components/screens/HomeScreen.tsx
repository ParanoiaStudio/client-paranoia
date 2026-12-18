/**
 * Écran d'accueil : instance active, bouton JOUER, progression, skin et actualités.
 */
import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { AlertIcon, CloseIcon, PlayIcon, ProfilesIcon } from "../Icons";
import type {
	LauncherProfile,
	MicrosoftAccount,
	NewsItem,
} from "@paranoia/contracts";
import { Citrouille } from "../shell/SeasonDecor";
import { loaderLabel } from "../../lib/profileFormat";
import { useConfirm } from "./useConfirm";

import type { LaunchStatusResponse } from "../../../shared/api/launcherClient";

type HomeScreenProps = {
	profile: LauncherProfile | null;
	profiles: LauncherProfile[];
	onSelectProfile: (id: string) => void;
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
	mod_conflict: "Des mods ne sont pas compatibles",
	error: "Le lancement a échoué",
};

export function HomeScreen({
	profile,
	profiles,
	onSelectProfile,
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
	const progress = running ? Math.min(100, Math.max(0, status.progress)) : 0;
	const statusText = status.text.trim() || FALLBACK_STATUS[status.state];


	const racine = useRef<HTMLDivElement>(null);

	// Couper un jeu ouvert perd la progression non sauvegardée : on confirme.
	const [confirmStop, setConfirmStop] = useConfirm();
	function stop() {
		if (status.state === "running" && !confirmStop) return setConfirmStop(true);
		setConfirmStop(null);
		onStop();
	}

	useLayoutEffect(() => {
		const mm = gsap.matchMedia(racine);
		mm.add("(prefers-reduced-motion: no-preference)", () => {
			gsap.from("[data-anim]", { y: 28, autoAlpha: 0, duration: 0.6, ease: "power3.out", stagger: 0.09, clearProps: "all" });
			gsap.from("h1", { yPercent: 40, autoAlpha: 0, duration: 0.7, delay: 0.15, ease: "back.out(1.7)", clearProps: "all" });
		});
		return () => mm.revert();
	}, []);

	return (
		<div ref={racine} className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
		<div className={`@container min-h-0 flex-1 overflow-auto p-4 text-ink relative text-white`}>
			<div className="mx-auto flex h-full max-w-6xl flex-col gap-4 [@media(max-height:560px)]:gap-2">
				<section data-anim aria-label="Instance active" className={`relative min-h-0 flex-1 gap-6 overflow-hidden rounded-3xl p-5 flex items-center justify-start px-8 @3xl:px-12 @3xl:px-8 grid-cols-[minmax(0,1fr)_minmax(7rem,26%)] [@media(max-height:560px)]:p-3 @3xl:grid-cols-[minmax(0,1fr)_minmax(10rem,34%)]`}>
										<div className={`relative flex min-w-0 flex-col gap-4 max-w-2xl gap-5 [text-shadow:0_2px_24px_#000] [@media(max-height:700px)]:gap-2`}>
						{saison && (
							<span className="flex flex-wrap items-center gap-1.5 self-start rounded-sm bg-surface px-2 py-1 text-[11px] font-medium text-ink">
								<Citrouille className="size-[15px]" />
								{saison.libelle}
								{saison.compte && (
									<span className="text-neutral-400">· {saison.compte}</span>
								)}
							</span>
						)}

						<div className="flex flex-col gap-1.5">
							<h1 className={`m-0 break-words font-bold leading-none text-6xl @3xl:text-8xl tracking-tight`}>
								{profile ? profile.name : "Aucune instance"}
							</h1>
							<p className="m-0 text-sm text-neutral-400">
								{profile
									? [`Minecraft ${profile.minecraftVersion}`, loaderLabel(profile.profileTypeId), modCount === null ? null : `${modCount} mod${modCount > 1 ? "s" : ""}`].filter(Boolean).join(" · ")
									: "Crée une instance pour commencer à jouer."}
							</p>
						</div>

						<div className="flex max-w-[440px] flex-col gap-1.5">
							<div role="status" className="flex items-baseline justify-between gap-3 text-sm text-neutral-400">
								<span title={statusText} className={`min-w-0 truncate ${status.state === "error" ? "text-red-700 font-medium" : ""}`}>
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
									className="flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:text-red-800 transition-colors self-start mt-0.5"
								>
									<AlertIcon className="size-3.5" />
									<span>Signaler ce crash</span>
								</button>
							)}
							{running && status.state !== "running" && (
								<div className="h-1.5 overflow-hidden rounded-[3px] bg-well">
									<div
										className="h-full bg-accent transition-[width] duration-200"
										style={{ width: `${progress}%` }}
									/>
								</div>
							)}
						</div>

						<div className={`flex items-center gap-2 flex-wrap`}>
							<button
								type="button"
								disabled={!profile}
								onClick={running ? stop : onPlay}
								className={`flex min-h-12 items-center rounded-full gap-2 px-6 [@media(max-height:560px)]:min-h-10 text-base font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 ${
									running ? "bg-red-700 text-white hover:bg-red-800" : "bg-white text-black hover:bg-white/90"
								}`}
							>
								{running ? (
									<>
										<CloseIcon className="size-4" />
										{confirmStop && status.state === "running" ? "Confirmer l'arrêt" : "Arrêter"}
									</>
								) : (
									<>
										<PlayIcon className="size-4" />
										Jouer
									</>
								)}
							</button>

							<button
								type="button"
								onClick={onGoVersions}
								className={`flex items-center gap-2 whitespace-nowrap px-4 py-2 text-left rounded-full border border-white/25 text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
							>
								<ProfilesIcon className="size-4" />
								<span className="text-sm font-semibold">{profile ? "Changer de version" : "Créer une instance"}</span>
							</button>
						</div>
					</div>

									</section>

				
							</div>
		</div>
		</div>
	);
}
