/**
 * Hook de lancement du jeu : état d'installation, suivi du statut, annulation
 * et auto-destruction si le compte est banni définitivement.
 */
import { useEffect, useState } from "react";
import type { LauncherProfile, MicrosoftAccount } from "@paranoia/contracts";

import { invoke } from "@tauri-apps/api/core";
import {
	cancelLaunch,
	getBanStatus,
	getLaunchStatus,
	launchMinecraftGame,
	type LaunchStatusResponse,
} from "../../shared/api/launcherClient";

const SELF_DESTRUCT_DELAY_MS = 10_000;

export async function selfDestructIfPermaBanned(setError: (message: string | null) => void) {
	const ban = await getBanStatus().catch(() => null);
	if (!ban?.permanent) return;
	setError(`Vous êtes banni définitivement (${ban.reason}). Le launcher va être désinstallé.`);
	setTimeout(() => void invoke("self_destruct").catch(console.error), SELF_DESTRUCT_DELAY_MS);
}

export type InstallState = "idle" | "running" | "done";

const IDLE: LaunchStatusResponse = { state: "idle", progress: 0, text: "" };

type UseLaunchOptions = {
	profile: LauncherProfile | null;
	account: MicrosoftAccount | null;
	setError: (message: string | null) => void;
};

export function useLaunch({ profile, account, setError }: UseLaunchOptions) {
	const [installState, setInstallState] = useState<InstallState>("idle");
	const [status, setStatus] = useState<LaunchStatusResponse>(IDLE);

	const profileId = profile?.id;

	useEffect(() => {
		if (!profileId) return;

		let intervalId: ReturnType<typeof setInterval>;

		const checkStatus = async () => {
			try {
				const next = await getLaunchStatus(profileId);
				setStatus(next);

				setInstallState((prev) => {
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
	}, [profileId, setError]);

	async function launch(target: LauncherProfile) {
		if (!account) return;
		try {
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

	return { installState, setInstallState, status, launch, cancel };
}
