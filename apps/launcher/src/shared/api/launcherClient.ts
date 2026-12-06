/**
 * Client du backend pour lancer, suivre et arrêter le jeu, lire les journaux et l'état de bannissement.
 */
import { invoke } from "@tauri-apps/api/core";
import type { MicrosoftAccount } from "@paranoia/contracts";
import { apiRequest } from "./http";

export type LaunchStatusResponse = {
	state:
		| "idle"
		| "downloading_java"
		| "downloading_assets"
		| "launching"
		| "running"
		| "mod_conflict"
		| "error";
	progress: number;
	text: string;
};

// Le lancement est fait en Rust (Tauri) ; le backend ne fournit que le plan (session, profil, manifeste, réglages).
export async function launchMinecraftGame(
	profileId: string,
	minecraftVersion: string,
	ramMb: number,
	account: MicrosoftAccount,
): Promise<void> {
	const plan = await apiRequest<unknown>("/v1/launcher/plan", {
		method: "POST",
		body: JSON.stringify({
			profileId,
			minecraftVersion,
			ramMb,
			account: {
				id: account.id,
				minecraftUuid: account.minecraftUuid,
				minecraftUsername: account.minecraftUsername,
				accessToken: account.accessToken,
			},
		}),
	});
	await invoke("launch_game", { plan });
}

export async function getLaunchStatus(
	profileId: string,
): Promise<LaunchStatusResponse> {
	return invoke<LaunchStatusResponse>("launch_status", { profileId });
}

export async function cancelLaunch(profileId: string): Promise<void> {
	await invoke("cancel_launch", { profileId });
}

export async function getBanStatus(): Promise<{ permanent: boolean; reason: string | null }> {
	return apiRequest("/v1/launcher/ban");
}

export async function stopAllGames(): Promise<void> {
	await invoke("stop_all_games");
}

export async function getGameLogs(): Promise<{ logs: string[] }> {
	return apiRequest<{ logs: string[] }>("/v1/launcher/logs");
}

export type LiteralLogFile = {
	fileName: string;
	content: string;
	linesCount: number;
	source: "crash-report" | "latest.log" | "launcher.log" | "memory";
	filePath?: string;
};

export async function getLiteralLogFile(profileId?: string): Promise<LiteralLogFile> {
	const query = profileId ? `?profileId=${encodeURIComponent(profileId)}` : "";
	return apiRequest<LiteralLogFile>(`/v1/launcher/logs/file${query}`);
}

export async function clearGameLogs(): Promise<{ status: string }> {
	return apiRequest<{ status: string }>("/v1/launcher/logs/clear", {
		method: "POST",
	});
}

export type JavaTrouve = {
	chemin: string;
	major: number;
	version: string;
	vendeur: string;
	arch: string;
	origine: string;
};

export async function detecterJava(): Promise<JavaTrouve[]> {
	return apiRequest<JavaTrouve[]>("/v1/launcher/java");
}

export async function installerJava(
	major: number,
): Promise<{ success: boolean; java: JavaTrouve }> {
	return apiRequest<{ success: boolean; java: JavaTrouve }>(
		"/v1/launcher/java/install",
		{
			method: "POST",
			body: JSON.stringify({ major }),
		},
	);
}
