/**
 * Prépare `options.txt` d'une instance avant le lancement : copie initiale
 * (fichier choisi ou Minecraft classique), préréglages graphique et Sodium, mode fenêtre.
 */
import fs from "node:fs";
import path from "node:path";
import type { LauncherSettings } from "../settings/settings.store.js";
import type { StoredLauncherProfile } from "../profiles/profiles.store.js";
import { vanillaMinecraftDir } from "./paths.js";
import { applyGraphicsPreset } from "./graphicsPreset.js";
import { applySodiumPreset } from "./sodiumPreset.js";
import { applyWindowMode } from "./launcher.runtime.js";

export async function prepareInstanceOptions(
	gameDir: string,
	profile: StoredLauncherProfile,
	settings: LauncherSettings,
	onLog: (message: string) => void,
): Promise<void> {
	const targetOptionsPath = path.join(gameDir, "options.txt");
	const customOptionsPath = profile.optionsTxtPath;

	if (!fs.existsSync(targetOptionsPath)) {
		const sourcePath = customOptionsPath && fs.existsSync(customOptionsPath)
			? customOptionsPath
			: path.join(vanillaMinecraftDir(), "options.txt");
		if (fs.existsSync(sourcePath)) {
			try {
				fs.copyFileSync(sourcePath, targetOptionsPath);
				onLog(`[Launcher] Copie de options.txt depuis : ${sourcePath}`);
			} catch (error) {
				console.warn("[Launcher] Impossible de copier options.txt:", error);
				onLog(`[Launcher] Impossible de copier options.txt : ${error instanceof Error ? error.message : String(error)}`);
			}
		}
	}

	await applyGraphicsPreset(gameDir, profile.graphicsModeId);
	await applySodiumPreset(gameDir);
	applyWindowMode(targetOptionsPath, settings.fullscreen);
}