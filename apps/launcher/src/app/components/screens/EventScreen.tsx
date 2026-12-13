/**
 * Écran du mode Événement : visuel de l'événement, description, liste des
 * mods (lecture seule) et bouton pour jouer ou arrêter l'instance dédiée.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { CircleNotchIcon as Loader2, PlayIcon as Play, SquareIcon as Square } from "@phosphor-icons/react";
import type { EventConfiguration, LauncherProfile } from "@paranoia/contracts";

import { Mascotte } from "../shell/Mascotte";
import { useConfirm } from "./useConfirm";
import type { LaunchStatusResponse } from "../../../shared/api/launcherClient";
import { importUrl } from "../../../shared/api/profilesClient";

type EventScreenProps = {
	event: EventConfiguration | null;
	profiles: LauncherProfile[];
	running: boolean;
	status: LaunchStatusResponse;
	onRefresh: () => Promise<unknown>;
	onPlay: (profile: LauncherProfile) => void;
	onStop: () => void;
};

const key = (event: EventConfiguration) => `paranoia.event.profile:${event.version}`;

export function EventScreen({ event, profiles, running, status, onRefresh, onPlay, onStop }: EventScreenProps) {
	const [installing, setInstalling] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	// Intro de 10 s à chaque passage en mode événement (rare) ; sautable, absente en reduced-motion.
	const [intro, setIntro] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);

	useEffect(() => {
		if (!intro) return;
		const timer = setTimeout(() => setIntro(false), 10_000);
		const skip = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Enter" || e.key === " ") setIntro(false); };
		window.addEventListener("keydown", skip);
		return () => { clearTimeout(timer); window.removeEventListener("keydown", skip); };
	}, [intro]);

	const racine = useRef<HTMLDivElement>(null);

	// Couper un jeu ouvert perd la progression non sauvegardée : on confirme.
	const [confirmStop, setConfirmStop] = useConfirm();
	function stop() {
		if (status.state === "running" && !confirmStop) return setConfirmStop(true);
		setConfirmStop(null);
		onStop();
	}

	useLayoutEffect(() => {
		if (intro || !event) return;
		const mm = gsap.matchMedia(racine);
		mm.add("(prefers-reduced-motion: no-preference)", () => {
			gsap.from("[data-anim]", { y: 28, autoAlpha: 0, duration: 0.6, ease: "power3.out", stagger: 0.09, clearProps: "all" });
			gsap.from("h1", { yPercent: 40, autoAlpha: 0, duration: 0.7, delay: 0.15, ease: "back.out(1.7)", clearProps: "all" });
		});
		return () => mm.revert();
	}, [intro, event === null]);

	async function play() {
		if (!event) return;
		setFailure(null);
		try {
			const knownId = localStorage.getItem(key(event));
			let profile = profiles.find((p) => p.id === knownId);
			if (!profile) {
				setInstalling(true);
				profile = await importUrl(event.mrpackUrl);
				localStorage.setItem(key(event), profile.id);
				await onRefresh();
			}
			onPlay(profile);
		} catch (err) {
			setFailure(err instanceof Error ? err.message : "Installation impossible");
		} finally {
			setInstalling(false);
		}
	}

	if (!event) {
		return (
			<div className="flex min-h-0 flex-1 bg-ground p-4 text-ink">
				<div className="relative mx-auto flex w-full max-w-6xl flex-col justify-center gap-3 overflow-hidden rounded-3xl bg-surface p-8">
					<h1 className="m-0 text-5xl font-bold leading-none">Événement</h1>
					<p className="m-0 text-base">Aucun événement en cours.</p>
					<p className="m-0 max-w-[420px] text-sm text-neutral-400">
						Quand un événement sera publié, son modpack apparaîtra ici et tu pourras le lancer en un clic.
						Désactive « Événement » en haut à droite pour revenir au launcher.
					</p>
					<Mascotte className="bottom-0 -right-8 translate-y-[36%] hidden aspect-square h-1/2 max-h-72 sm:block" />
				</div>
			</div>
		);
	}

	if (intro) {
		return (
			<div
				role="button"
				tabIndex={0}
				aria-label="Passer l'introduction"
				onClick={() => setIntro(false)}
				className="event-intro relative flex min-h-0 flex-1 cursor-pointer flex-col items-center justify-center gap-4 overflow-hidden bg-ground"
			>
				<p className="event-intro-title relative m-0 text-sm text-neutral-400">Événement</p>
				<h1 className="event-intro-title relative m-0 text-7xl font-bold">{event.name}</h1>
				<span className="absolute bottom-6 text-[12px] text-neutral-500">Clique pour passer</span>
			</div>
		);
	}

	const mods = event.mods ?? [];

	return (
		<div ref={racine} className="flex min-h-0 flex-1 flex-col bg-ground p-4 text-ink">
			<div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-4">
				<section data-anim aria-label="Événement en cours" className="relative flex min-h-0 flex-[3] flex-col justify-center gap-4 overflow-hidden rounded-3xl bg-surface px-8 py-5">
					{event.bannerUrl && (
						<>
							<img src={event.bannerUrl} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full object-cover" />
							<div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-ground via-ground/60 to-transparent" />
						</>
					)}
					{!event.bannerUrl && <Mascotte className="bottom-0 -right-8 translate-y-[36%] hidden aspect-square h-2/3 max-h-64 sm:block" />}
					<h1 className="relative m-0 break-words text-5xl font-bold leading-none">{event.name}</h1>
					<div className="relative flex flex-col items-start gap-2">
						<button
							type="button"
							onClick={running ? stop : () => void play()}
							disabled={!running && installing}
							className={`flex min-h-12 items-center gap-2 rounded-full px-8 text-base font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60 ${
								running ? "bg-red-700 text-white hover:bg-red-800" : "bg-ink text-ground hover:opacity-85"
							}`}
						>
							{running ? <Square className="size-4" weight="fill" /> : installing ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" weight="fill" />}
							{running ? (confirmStop && status.state === "running" ? "Confirmer l'arrêt" : "Arrêter") : installing ? "Téléchargement du pack" : "Jouer"}
						</button>
						{running && status.text && <p role="status" className="m-0 text-sm text-neutral-300">{status.text}</p>}
						{failure && <p role="alert" className="m-0 text-sm text-danger">{failure}</p>}
					</div>
				</section>

				<div data-anim className="grid min-h-0 flex-[2] grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] gap-3">
					<section className="min-h-0 overflow-y-auto rounded-2xl bg-surface p-4">
						<h2 className="m-0 mb-2 text-lg">À propos</h2>
						<p className="m-0 whitespace-pre-line text-sm leading-relaxed text-neutral-300">
							{event.description || "Aucune description."}
						</p>
					</section>
					<section className="flex min-h-0 flex-col rounded-2xl bg-surface p-4">
						<h2 className="m-0 mb-2 text-lg">Mods ({mods.length})</h2>
						<ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0">
							{mods.map((mod) => (
								<li key={mod} className="truncate py-1 text-sm text-neutral-400">{mod}</li>
							))}
						</ul>
					</section>
				</div>
			</div>
		</div>
	);
}
