/**
 * Hook de lancement du jeu : état d'installation, suivi du statut, annulation,
 * vérification des conflits de mods (avant le lancement, et après un échec de
 * Fabric) et auto-destruction si le compte est banni définitivement.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { LauncherProfile, MicrosoftAccount } from "@paranoia/contracts";

import { invoke } from "@tauri-apps/api/core";
import {
	cancelLaunch,
	getBanStatus,
	getLaunchStatus,
	launchMinecraftGame,
	type LaunchStatusResponse,
} from "../../shared/api/launcherClient";
import { getModConflicts, type ModConflictReport } from "../../shared/api/modsClient";

const SELF_DESTRUCT_DELAY_MS = 10_000;

export async function selfDestructIfPermaBanned(setError: (message: string | null) => void) {
	const ban = await getBanStatus().catch(() => null);
	if (!ban?.permanent) return;
	setError(`Vous êtes banni définitivement (${ban.reason}). Le launcher va être désinstallé.`);
	setTimeout(() => void invoke("self_destruct").catch(console.error), SELF_DESTRUCT_DELAY_MS);
}

export type InstallState = "idle" | "running" | "done";

const IDLE: LaunchStatusResponse = { state: "idle", progress: 0, text: "" };

/** Ajoute quoi faire aux erreurs brutes venues de Rust. */
function launchError(text: string): string {
	if (/error sending request|dns error|timed out|failed to fetch/i.test(text)) {
		return `Connexion impossible. Vérifie ta connexion Internet puis relance. Détail : ${text}`;
	}
	return text.includes("planté") ? `${text}. Le détail est dans l'onglet Journaux.` : text;
}

const ignoredKey = (profileId: string) => `paranoia.ignoredModIssues.${profileId}`;

/** Problèmes non bloquants que le joueur a choisi d'ignorer pour cette instance. */
export function ignoreModIssues(profileId: string, report: ModConflictReport) {
	localStorage.setItem(ignoredKey(profileId), JSON.stringify(report.issues.map((i) => i.id)));
}

/** Page des conflits : instance concernée, rapport, et si le jeu a déjà échoué. */
export type ModConflictState = {
	profile: LauncherProfile;
	report: ModConflictReport | null;
	afterCrash: boolean;
};

type UseLaunchOptions = {
	profile: LauncherProfile | null;
	account: MicrosoftAccount | null;
	setError: (message: string | null) => void;
};

export function useLaunch({ profile, account, setError }: UseLaunchOptions) {
	const [installState, setInstallState] = useState<InstallState>("idle");
	const [status, setStatus] = useState<LaunchStatusResponse>(IDLE);
	const [conflict, setConflict] = useState<ModConflictState | null>(null);
	const [launched, setLaunched] = useState<LauncherProfile | null>(null);
	const watched = launched ?? profile;
	const profileRef = useRef(watched);
	profileRef.current = watched;
	const pending = useRef(false);
	const preparing = useRef<AbortController | null>(null);
	const launchSeq = useRef(0);

	const profileId = watched?.id;

	// Changer d'instance après un lancement terminé : on ne garde pas l'erreur de la précédente.
	const installRef = useRef(installState);
	installRef.current = installState;
	useEffect(() => {
		if (installRef.current !== "idle") return;
		setLaunched(null);
		setStatus(IDLE);
	}, [profile?.id]);

	const openConflictAfterCrash = useCallback(async () => {
		const target = profileRef.current;
		if (!target) return;
		const report = await getModConflicts(target.id).catch(() => null);
		setConflict({ profile: target, report, afterCrash: true });
	}, []);

	useEffect(() => {
		if (!profileId) return;

		let intervalId: ReturnType<typeof setInterval>;

		const checkStatus = async () => {
			if (pending.current) return;
			const seq = launchSeq.current;
			try {
				const next = await getLaunchStatus(profileId);
				if (pending.current || seq !== launchSeq.current) return;
				setStatus(next);

				setInstallState((prev) => {
					if (next.state === "mod_conflict" && prev === "running") {
						void openConflictAfterCrash();
						return "idle";
					}
					if (next.state === "error" && prev === "running") {
						setError(launchError(next.text));
						void selfDestructIfPermaBanned(setError);
						return "idle";
					}
					if (next.state === "idle" && prev === "running") {
						return "idle";
					}
					if (
						next.state !== "idle" &&
						next.state !== "error" &&
						// Rust garde ce statut après la fin du jeu : sans ça la modale rouvre sans fin.
						next.state !== "mod_conflict" &&
						prev === "idle"
					) {
						return "running";
					}
					return prev;
				});
			} catch (e) {
				console.error(e);
			}
		};

		void checkStatus();
		intervalId = setInterval(checkStatus, 1000);

		return () => clearInterval(intervalId);
	}, [profileId, setError, openConflictAfterCrash]);

	async function launch(target: LauncherProfile) {
		if (!account || pending.current) return;
		pending.current = true;
		launchSeq.current += 1;
		const abort = new AbortController();
		try {
			setConflict(null);
			setLaunched(target);
			setInstallState("running");
			setStatus({ state: "idle", progress: 0, text: "Initialisation..." });
			preparing.current = abort;
			await launchMinecraftGame(
				target.id,
				target.minecraftVersion,
				target.ramMb,
				account,
				abort.signal,
			);
		} catch (e) {
			if (!abort.signal.aborted) {
				// Tauri rejette avec une chaîne, pas avec une Error.
				setError(launchError(e instanceof Error ? e.message : typeof e === "string" ? e : "Erreur au lancement du jeu"));
				void selfDestructIfPermaBanned(setError);
			}
			setInstallState("idle");
		} finally {
			pending.current = false;
			preparing.current = null;
		}
	}

	async function cancel() {
		if (preparing.current) {
			preparing.current.abort();
			setInstallState("idle");
			setStatus(IDLE);
			return;
		}
		if (!profileId) return;
		try {
			await cancelLaunch(profileId);
			setInstallState("idle");
			setStatus(IDLE);
		} catch (e) {
			console.error(e);
			setError("Impossible d'arrêter le jeu. Ferme la fenêtre de Minecraft.");
		}
	}

	return {
		installState,
		setInstallState,
		status,
		launch,
		cancel,
		conflict,
		closeConflict: () => setConflict(null),
	};
}
