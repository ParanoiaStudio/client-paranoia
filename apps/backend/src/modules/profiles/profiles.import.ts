/**
 * Import de profils depuis des chemins locaux (glisser-déposer) : choisit
 * le bon importeur selon le type de fichier.
 */
import fs from "node:fs";
import path from "node:path";
import { createProfile } from "./profiles.store.js";
import { importLunarPack } from "./lunar.importer.js";
import { importArchive } from "./archive.importer.js";
import { logger } from "../../logger.js";

export async function importProfilesFromPaths(paths: string[]) {
	for (const filePath of paths) {
		logger.info({ filePath }, "[Import] Traitement du fichier");
		if (!fs.existsSync(filePath)) {
			console.error("[Import] Le fichier n'existe pas:", filePath);
			continue;
		}

		const ext = path.extname(filePath).toLowerCase();
		logger.info({ ext }, "[Import] Extension détectée");
		
		if (ext === ".paraconf") {
			logger.info("[Import] Traitement paraconf...");
			const content = JSON.parse(fs.readFileSync(filePath, "utf-8"));
			createProfile({
				name: content.name || "Profil importé",
				minecraftVersion: content.minecraftVersion || "1.20.4",
				profileTypeId: content.profileTypeId || "vanilla",
				graphicsModeId: content.graphicsModeId || "fast",
				ramMb: content.ramMb || 4096,
				resolution: content.resolution || "1920x1080",
				optionsTxtPath: content.optionsTxtPath
			});
		} else if (ext === ".lcpack") {
			logger.info("[Import] Traitement lcpack (Lunar)...");
			await importLunarPack(filePath);
		} else if (ext === ".mrpack" || ext === ".zip") {
			const { warnings } = await importArchive(filePath);
			for (const warning of warnings) {
				logger.warn({ filePath }, `[Import] ${warning}`);
			}
		} else if (fs.statSync(filePath).isDirectory()) {
			createProfile({
				name: path.basename(filePath),
				minecraftVersion: "1.20.4",
				profileTypeId: "vanilla",
				graphicsModeId: "fast",
				ramMb: 4096,
				resolution: "1920x1080",
				optionsTxtPath: path.join(filePath, "options.txt")
			});
		}
	}
}