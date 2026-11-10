/**
 * Écran du mode Événement : visuel de l'événement, description, liste des
 * mods (lecture seule) et bouton pour jouer ou arrêter l'instance dédiée.
 */
import { useEffect, useState, type CSSProperties } from "react";
import { Loader2, Play, Square } from "lucide-react";
import type { EventConfiguration, LauncherProfile } from "@paranoia/contracts";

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

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

const key = (event: EventConfiguration) => `paranoia.event.profile:${event.version}`;

export function EventScreen({ event, profiles, running, status, onRefresh, onPlay, onStop }: EventScreenProps) {
	const [installing, setInstalling] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	// Intro de 10 s à chaque passage en mode événement (rare) ; sautable, absente en reduced-motion.
	const [intro, setIntro] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);

	useEffect(() => {
		if (!intro) return;
		const timer = setTimeout(() => setIntro(false), 10_000);
		const skip = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Enter") setIntro(false); };
		window.addEventListener("keydown", skip);
		return () => { clearTimeout(timer); window.removeEventListener("keydown", skip); };
	}, [intro]);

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
			<div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
				<h1 className="m-0 text-[32px] font-medium tracking-[-0.01em]">Événement</h1>
				<p className="m-0 text-[15px] text-neutral-300">Aucun événement en cours.</p>
				<p className="m-0 max-w-[420px] text-[13px] text-neutral-400">
					Quand un événement sera publié, son modpack apparaîtra ici et tu pourras le lancer en un clic.
					Désactive « Événement » en haut à droite pour revenir au launcher.
				</p>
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
				<div aria-hidden className="event-intro-glow absolute size-[480px] rounded-full bg-accent-700/40 blur-3xl" />
				<p className="event-intro-title relative m-0 text-[12px] uppercase tracking-[0.3em] text-neutral-300">Événement</p>
				<h1 className="event-intro-title relative m-0 text-[48px] font-medium tracking-[-0.01em]">{event.name}</h1>
				<span className="absolute bottom-6 text-[12px] text-neutral-500">Clique pour passer</span>
			</div>
		);
	}

	const mods = event.mods ?? [];

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="flex h-[46%] min-h-[200px] shrink-0 flex-col justify-center gap-6 bg-gradient-to-r from-accent-700 to-ground px-16 enter-reveal relative overflow-hidden">
				{event.bannerUrl && (
					<>
						<img src={event.bannerUrl} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full object-cover" />
						<div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-ground via-ground/60 to-transparent" />
					</>
				)}
				<div aria-hidden className="banner-glide pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/10 to-transparent" />
				<h1 style={delay(120)} className="enter-rise relative m-0 text-[32px] font-medium tracking-[-0.01em]">{event.name}</h1>
				<div style={delay(200)} className="enter-rise relative flex flex-col items-start gap-2">
					{running ? (
						<button type="button" onClick={onStop} className="flex items-center gap-2 rounded-md border border-divider px-8 py-3 text-[16px] font-medium hover:bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
							<Square className="size-4" />
							Arrêter
						</button>
					) : (
						<button type="button" onClick={() => void play()} disabled={installing} className="flex items-center gap-2 rounded-md bg-accent-700 px-10 py-3 text-[16px] font-medium text-accent-100 transition-colors hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
							{installing ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
							{installing ? "Téléchargement du pack" : "Jouer"}
						</button>
					)}
					{running && status.text && <p className="m-0 text-[13px] text-neutral-300">{status.text}</p>}
					{failure && <p role="alert" className="m-0 text-[13px] text-danger">{failure}</p>}
				</div>
			</div>

			<div className="flex min-h-0 flex-1 gap-8 p-8">
				<p style={delay(260)} className="enter-rise m-0 flex-1 overflow-y-auto whitespace-pre-line text-[14px] leading-relaxed text-neutral-300">
					{event.description || "Aucune description."}
				</p>
				<aside style={delay(320)} className="enter-rise flex w-[280px] shrink-0 flex-col overflow-hidden rounded-md border border-divider bg-well">
					<h2 className="m-0 border-b border-divider px-4 py-3 text-[12px] font-medium uppercase tracking-[0.08em] text-neutral-300">
						Mods ({mods.length})
					</h2>
					<ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0">
						{mods.map((mod, i) => (
							<li key={mod} style={delay(380 + Math.min(i, 10) * 30)} className="enter-rise truncate px-4 py-1.5 text-[13px] text-neutral-400">{mod}</li>
						))}
					</ul>
				</aside>
			</div>
		</div>
	);
}
