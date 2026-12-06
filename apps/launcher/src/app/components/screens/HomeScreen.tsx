/**
 * Écran d'accueil. Son travail : choisir une instance et la lancer.
 * À gauche, l'instance active (lancement et raccourcis) puis la liste de toutes
 * les instances, un clic pour basculer. À droite, le compte et les actualités.
 */
import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { AccountIcon, AlertIcon, CloseIcon, ModsIcon, ModulesIcon, PlayIcon, SettingsIcon, ShirtIcon } from "../Icons";
import type { LauncherProfile, MicrosoftAccount, NewsItem } from "@paranoia/contracts";
import { Citrouille } from "../shell/SeasonDecor";
import { SkinViewer3D } from "../../../components/SkinViewer3D";
import type { Screen } from "../../navigation";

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
	onNavigate?: (screen: Screen) => void;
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

function ilYA(iso: string | null | undefined): string {
	if (!iso) return "jamais lancée";
	const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
	if (min < 1) return "à l'instant";
	if (min < 60) return `il y a ${min} min`;
	const h = Math.round(min / 60);
	if (h < 24) return `il y a ${h} h`;
	const j = Math.round(h / 24);
	return j === 1 ? "hier" : `il y a ${j} jours`;
}

// Deux rayons seulement : 14 px pour les cartes, 10 px pour ce qui est dedans.
// Le bouton Jouer est le seul en pilule : c'est l'action de l'écran.
const card = "rounded-[14px] bg-surface";
const action =
	"flex h-10 items-center gap-2 whitespace-nowrap rounded-[10px] bg-well px-3 text-sm [&>svg]:shrink-0 font-medium text-ink transition-colors duration-150 hover:bg-well-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-300 disabled:opacity-50";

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
	onNavigate,
	onReportBug,
}: HomeScreenProps) {
	const progress = running ? Math.min(100, Math.max(0, status.progress)) : 0;
	const statusText = status.text.trim() || FALLBACK_STATUS[status.state];
	const go = (screen: Screen) => onNavigate?.(screen);
	const instances = [...profiles].sort((a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""));

	const racine = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const mm = gsap.matchMedia(racine);
		mm.add("(prefers-reduced-motion: no-preference)", () => {
			gsap.from("[data-anim]", { y: 8, autoAlpha: 0, duration: 0.45, ease: "power3.out", stagger: 0.06, clearProps: "all" });
		});
		return () => mm.revert();
	}, []);

	return (
		<div ref={racine} className="@container min-h-0 flex-1 overflow-auto p-4 text-ink">
			<div className="grid gap-3 @3xl:h-full @3xl:grid-cols-[minmax(0,1fr)_16.5rem] @5xl:grid-cols-[minmax(0,1fr)_19rem]">
				<div className="flex min-h-0 min-w-0 flex-col gap-3">
					{/* ---- instance active */}
					<section
						data-anim
						aria-label="Instance active"
						className={`${card} grid min-h-[15rem] flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden @xl:grid-cols-[minmax(0,1fr)_clamp(8rem,24%,11rem)]`}
					>
						<div className="flex min-w-0 flex-col justify-center gap-7 p-6">
							<div className="flex min-w-0 flex-col gap-2">
								{saison && (
									<span className="flex items-center gap-1.5 self-start rounded-[10px] bg-well px-2.5 py-1 text-xs">
										<Citrouille className="size-[14px]" />
										{saison.libelle}
										{saison.compte && <span className="text-neutral-400">· {saison.compte}</span>}
									</span>
								)}
								<h1 className="m-0 truncate font-display text-[clamp(2.25rem,5cqi,3.25rem)] font-bold leading-[1.05] tracking-[-0.02em]" title={profile?.name}>
									{profile ? profile.name : "Aucune instance"}
								</h1>
								<p className="m-0 truncate text-sm text-neutral-400">
									{profile
										? [`Minecraft ${profile.minecraftVersion}`, profile.profileTypeId, modCount === null ? null : `${modCount} mods`, `${Math.round(profile.ramMb / 1024)} Go de RAM`]
												.filter(Boolean)
												.join("  ·  ")
										: "Crée une instance pour commencer à jouer."}
								</p>
							</div>

							<div className="flex flex-col gap-3">
								<div role="status" className="flex max-w-[26rem] flex-col gap-1.5 text-sm">
									<div className="flex items-baseline justify-between gap-3">
										<span className={`flex min-w-0 items-center gap-2 truncate ${status.state === "error" ? "font-medium text-danger" : "text-neutral-300"}`}>
											<span aria-hidden className={`size-1.5 shrink-0 rounded-full ${status.state === "error" ? "bg-danger" : running ? "bg-accent-300" : "bg-success"}`} />
											{statusText}
										</span>
										{running && status.state !== "running" && <span className="tabular-nums text-neutral-400">{progress} %</span>}
									</div>
									{running && status.state !== "running" && (
										<div className="h-1 overflow-hidden rounded-full bg-well">
											<div className="h-full rounded-full bg-white transition-[width] duration-200" style={{ width: `${progress}%` }} />
										</div>
									)}
									{status.state === "error" && (
										<button
											type="button"
											onClick={() =>
												onReportBug?.({
													category: "Crash au lancement / en jeu",
													description: `Le lancement de l'instance "${profile?.name ?? "Inconnue"}" (Minecraft ${profile?.minecraftVersion ?? ""}) a échoué avec l'erreur :\n${status.text || "Erreur de démarrage inattendue"}`,
												})
											}
											className="flex items-center gap-1.5 self-start text-xs font-semibold text-danger hover:text-danger/80"
										>
											<AlertIcon className="size-3.5" />
											Signaler ce crash
										</button>
									)}
								</div>

								<div className="flex flex-wrap items-center gap-2">
									<button
										type="button"
										disabled={!profile}
										onClick={running ? onStop : onPlay}
										className={`flex h-12 items-center justify-center gap-2 rounded-full px-6 [&>svg]:shrink-0 text-base font-bold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-300 disabled:cursor-not-allowed disabled:opacity-50 ${
											running ? "bg-danger text-white hover:bg-danger/90" : "bg-white text-black hover:bg-neutral-300"
										}`}
									>
										{running ? <CloseIcon className="size-4" /> : <PlayIcon className="size-4" />}
										{running ? "Arrêter" : "Jouer"}
									</button>
									<button type="button" className={action} onClick={() => go("modules")}>
										<ModulesIcon className="size-4" />
										Modules
									</button>
									<button type="button" className={action} onClick={() => go("mods")}>
										<ModsIcon className="size-4" />
										Mods
									</button>
									<button type="button" className={`${action} w-10 justify-center px-0`} onClick={() => go("profile")} disabled={!profile} title="Réglages de l'instance" aria-label="Réglages de l'instance">
										<SettingsIcon className="size-4" />
									</button>
								</div>
							</div>
						</div>

						{/* Le skin a sa propre colonne : il ne passe jamais sous le texte. */}
						<div aria-hidden className="pointer-events-none relative hidden @xl:block">
							<SkinViewer3D
								{...(account ? { skinUrl: `https://mineskin.eu/skin/${account.minecraftUsername}` } : {})}
								{...(lobbyCape ? { capeUrl: lobbyCape } : {})}
								animation="idle"
								zoom={0.8}
								className="absolute inset-0"
							/>
						</div>
					</section>

					{/* ---- toutes les instances : un clic pour basculer */}
					<section data-anim aria-label="Instances" className={`${card} flex max-h-[55%] shrink-0 flex-col p-2`}>
						<div className="flex items-baseline justify-between px-3 pb-2 pt-2">
							<h2 className="m-0 font-display text-base font-bold">
								Instances <span className="ml-1 text-sm font-normal text-neutral-500">{profiles.length}</span>
							</h2>
							<button type="button" onClick={onGoVersions} className="text-sm text-neutral-400 transition-colors hover:text-ink">
								Gérer
							</button>
						</div>
						{instances.length === 0 ? (
							<button type="button" onClick={onGoVersions} className="m-1 rounded-[10px] bg-well px-3 py-3 text-left text-sm text-neutral-300 hover:bg-well-hover">
								Aucune instance. Crée la première pour pouvoir jouer.
							</button>
						) : (
							<ul className="no-scrollbar m-0 flex min-h-0 flex-1 list-none flex-col gap-0.5 overflow-y-auto p-0">
								{instances.map((p) => {
									const active = p.id === profile?.id;
									return (
										<li key={p.id}>
											<button
												type="button"
												onClick={() => onSelectProfile(p.id)}
												aria-current={active ? "true" : undefined}
												className={`grid h-11 w-full grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-3 rounded-[10px] px-3 text-left text-sm transition-colors duration-150 @xl:grid-cols-[1.75rem_minmax(0,1fr)_7rem_7rem] ${
													active ? "bg-well" : "hover:bg-well"
												}`}
											>
												<span className={`grid size-7 place-items-center rounded-[8px] font-display text-xs font-bold ${active ? "bg-white text-black" : "bg-well-hover"}`}>
													{p.name.charAt(0).toUpperCase()}
												</span>
												<span className="truncate font-medium">{p.name}</span>
												<span className="hidden truncate text-neutral-400 @xl:block">Minecraft {p.minecraftVersion}</span>
												<span className="truncate text-right text-neutral-500">{active ? "Sélectionnée" : ilYA(p.lastPlayedAt)}</span>
											</button>
										</li>
									);
								})}
							</ul>
						)}
					</section>
				</div>

				{/* ---- compte et actualités */}
				<aside className="flex min-h-0 flex-col gap-3">
					<section data-anim aria-label="Compte" className={`${card} flex shrink-0 flex-col gap-3 p-4`}>
						<div className="flex items-center gap-3">
							<span className="size-10 shrink-0 overflow-hidden rounded-[10px] bg-well">
								{account && <img alt="" className="size-full" src={`https://minotar.net/helm/${account.minecraftUsername}/80`} />}
							</span>
							<div className="flex min-w-0 flex-col">
								<span className="truncate font-medium">{account?.minecraftUsername ?? "Hors ligne"}</span>
								<span className="truncate text-xs text-neutral-400">
									{account ? "Compte Microsoft" : "Aucun compte"} · {lobbyCape ? "cape équipée" : "sans cape"}
								</span>
							</div>
						</div>
						<div className="grid grid-cols-2 gap-2">
							<button type="button" onClick={onGoCosmetics} className={`${action} h-9 justify-center px-2`}>
								<ShirtIcon className="size-4" />
								Garde-robe
							</button>
							<button type="button" onClick={() => go("accounts")} className={`${action} h-9 justify-center px-2`}>
								<AccountIcon className="size-4" />
								Comptes
							</button>
						</div>
					</section>

					<section data-anim aria-label="Actualités" className={`${card} flex min-h-[10rem] flex-1 flex-col p-4`}>
						<h2 className="m-0 mb-3 font-display text-base font-bold">Actualités</h2>
						{news.length === 0 ? (
							<p className="m-0 text-sm text-neutral-500">Aucune actualité pour l'instant.</p>
						) : (
							<ul className="no-scrollbar m-0 flex min-h-0 list-none flex-col gap-4 overflow-y-auto p-0">
								{news.slice(0, 6).map((n) => (
									<li key={n.id} className="flex flex-col gap-1">
										<span className="text-xs text-neutral-500">{ilYA(n.publishedAt)}</span>
										<span className="text-sm font-medium leading-snug">{n.title}</span>
										{n.excerpt && <span className="line-clamp-2 text-xs leading-relaxed text-neutral-400">{n.excerpt}</span>}
									</li>
								))}
							</ul>
						)}
					</section>
				</aside>
			</div>
		</div>
	);
}
