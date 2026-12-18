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

/** Un fichier raté n'arrête pas les autres ; les problèmes sont rendus pour être affichés. */
export async function importProfilesFromPaths(paths: string[]): Promise<string[]> {
	const problems: string[] = [];
	for (const filePath of paths) {
		const name = path.basename(filePath);
		try {
		logger.info({ filePath }, "[Import] Traitement du fichier");
		if (!fs.existsSync(filePath)) {
			problems.push(`${name} : fichier introuvable`);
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
				ramMb: content.ramMb || 0,
				resolution: content.resolution || "",
				optionsTxtPath: content.optionsTxtPath
			});
		} else if (ext === ".lcpack") {
			logger.info("[Import] Traitement lcpack (Lunar)...");
			await importLunarPack(filePath);
		} else if (ext === ".mrpack" || ext === ".zip") {
			const { warnings } = await importArchive(filePath);
			problems.push(...warnings.map((w) => `${name} : ${w}`));
		} else if (fs.statSync(filePath).isDirectory()) {
			createProfile({
				name: path.basename(filePath),
				minecraftVersion: "1.20.4",
				profileTypeId: "vanilla",
				graphicsModeId: "fast",
				ramMb: 0,
				resolution: "",
				optionsTxtPath: path.join(filePath, "options.txt")
			});
		} else {
			problems.push(`${name} : format non reconnu`);
		}
		} catch (err) {
			logger.warn({ err, filePath }, "[Import] echec");
			problems.push(`${name} : ${err instanceof Error ? err.message : String(err)}`);
		}
	}
	return problems;
}
