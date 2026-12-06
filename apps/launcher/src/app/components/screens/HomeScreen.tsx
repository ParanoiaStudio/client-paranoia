/**
 * Écran d'accueil : instance active, bouton JOUER, progression, skin et actualités.
 */
import { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { AlertIcon, ArrowIcon, BugIcon, CloseIcon, PlayIcon, ProfilesIcon } from "../Icons";
import type {
	LauncherProfile,
	MicrosoftAccount,
	NewsItem,
} from "@paranoia/contracts";
import { ExpandableNews } from "../ExpandableNews";
import { Mascotte } from "../shell/Mascotte";
import { Citrouille } from "../shell/SeasonDecor";
import { openLink } from "../tabs/mod-details/ui";
import { lastPlayedLabel, loaderLabel } from "../../lib/profileFormat";

import { SkinViewer3D } from "../../../components/SkinViewer3D";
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

const DISCORD_URL = "https://discord.gg/FP8rYZYRe7";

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
	const [isFullNewsOpen, setIsFullNewsOpen] = useState(false);
	const progress = running ? Math.min(100, Math.max(0, status.progress)) : 0;
	const statusText = status.text.trim() || FALLBACK_STATUS[status.state];
	const derniere = news[0];
	// Les dates ISO se trient comme du texte ; une instance jamais lancée passe en dernier.
	const recentes = [...profiles]
		.sort((a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""))
		.slice(0, 3);

	const racine = useRef<HTMLDivElement>(null);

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
		<div className="@container min-h-0 flex-1 overflow-auto bg-ground p-4 text-ink">
			<div className="mx-auto flex h-full max-w-6xl flex-col gap-4 [@media(max-height:560px)]:gap-2">
				<section data-anim aria-label="Instance active" className="relative grid min-h-0 flex-1 items-center gap-6 overflow-hidden rounded-3xl bg-surface p-5 @3xl:px-8 grid-cols-[minmax(0,1fr)_minmax(7rem,26%)] [@media(max-height:560px)]:p-3 @3xl:grid-cols-[minmax(0,1fr)_minmax(10rem,34%)]">
					<div className="flex min-w-0 flex-col gap-4 [@media(max-height:700px)]:gap-2">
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
							<h1 className="m-0 break-words text-5xl font-bold leading-none @3xl:text-7xl">
								{profile ? profile.name : "Aucune instance"}
							</h1>
							<p className="m-0 text-sm text-neutral-400">
								{profile
									? [`Minecraft ${profile.minecraftVersion}`, profile.profileTypeId, modCount === null ? null : `${modCount} mods`].filter(Boolean).join(" · ")
									: "Crée une instance pour commencer à jouer."}
							</p>
						</div>

						<div className="flex max-w-[440px] flex-col gap-1.5">
							<div role="status" className="flex items-baseline justify-between gap-3 text-sm text-neutral-400">
								<span className={`min-w-0 truncate ${status.state === "error" ? "text-red-700 font-medium" : ""}`}>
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

						<div className="flex flex-wrap items-center gap-2">
							<button
								type="button"
								disabled={!profile}
								onClick={running ? onStop : onPlay}
								className={`flex min-h-12 items-center gap-2 rounded-full px-6 [@media(max-height:560px)]:min-h-10 text-base font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 ${
									running ? "bg-red-700 text-white hover:bg-red-800" : "bg-ink text-ground hover:opacity-85"
								}`}
							>
								{running ? (
									<>
										<CloseIcon className="size-4" />
										Arrêter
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
								className="flex items-center gap-2 whitespace-nowrap rounded-full border border-divider px-4 py-2 text-left transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
							>
								<ProfilesIcon className="size-4" />
								<span className="text-sm font-semibold">Changer de version</span>
							</button>
						</div>
					</div>

					<div className="flex h-full min-h-0 min-w-0 flex-col items-center gap-1">
						<div className="relative min-h-0 w-full flex-1 overflow-hidden">
							<div className="absolute inset-0">
							<SkinViewer3D
								className="size-full"
								zoom={0.8}
								skinUrl={`https://minotar.net/skin/${account?.minecraftUsername ?? "Steve"}`}
								{...(lobbyCape ? { capeUrl: lobbyCape } : {})}
								paused={running}
							/>
							</div>
						</div>
						<button
							type="button"
							onClick={onGoCosmetics}
							className="max-w-full truncate rounded-full px-3 py-1 text-sm text-neutral-400 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
						>
							{account?.minecraftUsername ?? "Steve"} · <span className="underline">Changer de skin</span>
						</button>
					</div>
				</section>

				{recentes.length > 0 && (
					<section data-anim className="flex shrink-0 flex-col gap-2 [@media(max-height:560px)]:hidden">
						<h2 className="m-0 text-lg">Instances récentes</h2>
						<ul className="m-0 grid list-none grid-cols-3 gap-3 p-0">
							{recentes.map((p) => (
								<li key={p.id}>
									<button
										type="button"
										disabled={running}
										aria-pressed={p.id === profile?.id}
										onClick={() => onSelectProfile(p.id)}
										className="flex w-full items-center gap-3 rounded-xl border border-transparent bg-surface p-3 text-left transition-colors hover:bg-well aria-pressed:border-neutral-500 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
									>
										<span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-md bg-well font-display text-xl font-bold uppercase">
											{p.name.charAt(0)}
										</span>
										<span className="flex min-w-0 flex-col">
											<span className="truncate text-sm font-semibold">{p.name}</span>
											<span className="truncate text-xs text-neutral-400">
												{loaderLabel(p.profileTypeId)} · {lastPlayedLabel(p).toLowerCase()}
											</span>
										</span>
									</button>
								</li>
							))}
						</ul>
					</section>
				)}

				<section data-anim className="flex shrink-0 flex-col gap-2">
					<div className="flex items-center justify-between gap-3">
						<h2 className="m-0 font-sans text-xl font-black uppercase">Quoi de neuf ?</h2>
						{onReportBug && (
							<button
								type="button"
								onClick={() => onReportBug()}
								className="flex items-center gap-2 text-sm text-neutral-400 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
							>
								<BugIcon className="size-4" />
								Signaler un bug
							</button>
						)}
					</div>
					<div className="grid h-32 grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] gap-3 [@media(max-height:560px)]:h-28 [@media(min-height:701px)]:h-52">
						<button
							type="button"
							disabled={!derniere}
							onClick={() => setIsFullNewsOpen(true)}
							className="group flex min-h-0 min-w-0 flex-col gap-2 rounded-2xl bg-surface p-3 text-left transition-colors enabled:hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
						>
							<span className="relative min-h-0 w-full flex-1 overflow-hidden rounded-lg bg-well">
								{derniere?.imageUrl && <img src={derniere.imageUrl} alt="" className="absolute inset-0 size-full object-cover" />}
							</span>
							<span className="flex w-full flex-col">
								<span className="truncate text-base font-extrabold">Dernière mise à jour</span>
								<span className="flex items-center gap-1 text-xs text-neutral-400">
									{derniere ? <>Découvrir les nouveautés <ArrowIcon className="size-3" /></> : "Aucune actualité pour le moment."}
								</span>
							</span>
						</button>
						<button
							type="button"
							onClick={() => openLink(DISCORD_URL)}
							className="relative flex min-h-0 min-w-0 flex-col items-start justify-end overflow-hidden rounded-2xl bg-[#7a2bd9] p-4 text-left text-white transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
						>
							<Mascotte className="bottom-0 -right-5 translate-y-[36%] hidden aspect-square h-[85%] max-h-36 @xl:block" />
							<span className="relative flex flex-col">
								<span className="text-lg font-black uppercase">Communauté.</span>
								<span className="flex items-center gap-1 text-xs">Rejoindre Discord <ArrowIcon className="size-3" /></span>
							</span>
						</button>
					</div>
				</section>
				<ExpandableNews news={news} isOpenInFull={isFullNewsOpen} onCloseFull={() => setIsFullNewsOpen(false)} />
			</div>
		</div>
		</div>
	);
}
