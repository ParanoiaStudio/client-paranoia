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

const ignoredKey = (profileId: string) => `paranoia.ignoredModIssues.${profileId}`;

/** Problèmes non bloquants que le joueur a choisi d'ignorer pour cette instance. */
export function ignoreModIssues(profileId: string, report: ModConflictReport) {
	localStorage.setItem(ignoredKey(profileId), JSON.stringify(report.issues.map((i) => i.id)));
}

function needsAttention(profileId: string, report: ModConflictReport): boolean {
	let ignored: string[] = [];
	try {
		ignored = JSON.parse(localStorage.getItem(ignoredKey(profileId)) ?? "[]");
	} catch {}
	return report.issues.some((i) => i.blocking || !ignored.includes(i.id));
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
	const profileRef = useRef(profile);
	profileRef.current = profile;

	const profileId = profile?.id;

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
			try {
				const next = await getLaunchStatus(profileId);
				setStatus(next);

				setInstallState((prev) => {
					if (next.state === "mod_conflict" && prev === "running") {
						void openConflictAfterCrash();
						return "idle";
					}
					if (next.state === "error" && prev === "running") {
						setError(next.text);
						void selfDestructIfPermaBanned(setError);
						return "idle";
					}
					if (next.state === "idle" && prev === "running") {
						return "idle";
					}
					if (
						next.state !== "idle" &&
						next.state !== "error" &&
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

	async function launch(target: LauncherProfile, skipConflictCheck = false) {
		if (!account) return;
		if (!skipConflictCheck) {
			// Un backend qui ne répond pas ne doit pas empêcher de jouer : Fabric tranchera.
			const report = await getModConflicts(target.id).catch(() => null);
			if (report && needsAttention(target.id, report)) {
				setConflict({ profile: target, report, afterCrash: false });
				return;
			}
		}
		try {
			setConflict(null);
			setInstallState("running");
			setStatus({ state: "idle", progress: 0, text: "Initialisation..." });
			await launchMinecraftGame(
				target.id,
				target.minecraftVersion,
				target.ramMb,
				account,
			);
		} catch (e) {
			setError(e instanceof Error ? e.message : "Erreur au lancement du jeu");
			void selfDestructIfPermaBanned(setError);
			setInstallState("idle");
		}
	}

	async function cancel() {
		if (!profileId) return;
		try {
			await cancelLaunch(profileId);
			setInstallState("idle");
			setStatus(IDLE);
		} catch (e) {
			console.error(e);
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
