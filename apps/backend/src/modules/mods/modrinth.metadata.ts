/**
 * Métadonnées des mods installés : fichier JSON par instance et type de
 * contenu, plus lecture (avec cache par date de modification) des informations contenues dans le .jar.
 */
import fs from "node:fs";
import path from "node:path";
import AdmZip from "adm-zip";
import { instanceDir } from "../launcher/paths.js";
import type { ModContentType } from "./modrinth.service.js";

export type ModMetadata = {
	name?: string | undefined;
	iconUrl?: string | undefined;
	projectId?: string | undefined;
};

function metaFilePath(profileId: string, type: ModContentType = "mod"): string {
	return path.join(instanceDir(profileId), `${type === "mod" ? "mods" : type}-metadata.json`);
}

export async function loadModsMetadata(
	profileId: string,
	type: ModContentType = "mod",
): Promise<Record<string, ModMetadata>> {
	try {
		const file = metaFilePath(profileId, type);
		if (!fs.existsSync(file)) return {};
		return JSON.parse(await fs.promises.readFile(file, "utf8"));
	} catch {
		return {};
	}
}

export async function saveModsMetadata(
	profileId: string,
	data: Record<string, ModMetadata>,
	type: ModContentType = "mod",
): Promise<void> {
	try {
		const file = metaFilePath(profileId, type);
		await fs.promises.writeFile(file, JSON.stringify(data, null, 2), "utf8");
	} catch {
	}
}

const jarMetaCache = new Map<string, { mtime: number } & ModMetadata>();

function extractJarMetadata(filePath: string): ModMetadata {
	try {
		const zip = new AdmZip(filePath);
		const manifestEntry = zip.getEntry("fabric.mod.json") ?? zip.getEntry("quilt.mod.json");
		if (manifestEntry) {
			const meta = JSON.parse(manifestEntry.getData().toString("utf8"));
			const name = typeof meta.name === "string" ? meta.name : undefined;
			const iconPath = typeof meta.icon === "string"
				? meta.icon
				: meta.icon && typeof meta.icon === "object"
					? meta.icon["128"] ?? meta.icon["64"] ?? meta.icon["32"] ?? Object.values(meta.icon)[0]
					: undefined;
			if (iconPath) {
				const iconEntry = zip.getEntry(iconPath.startsWith("/") ? iconPath.slice(1) : iconPath);
				if (iconEntry) {
					return {
						...(name ? { name } : {}),
						iconUrl: `data:image/png;base64,${iconEntry.getData().toString("base64")}`,
					};
				}
			}
			return name ? { name } : {};
		}

		const packPng = zip.getEntry("pack.png");
		return packPng
			? { iconUrl: `data:image/png;base64,${packPng.getData().toString("base64")}` }
			: {};
	} catch {
		return {};
	}
}

export function getJarMetadata(filePath: string, mtime: number): ModMetadata {
	const cached = jarMetaCache.get(filePath);
	if (cached && cached.mtime === mtime) return cached;
	const meta = extractJarMetadata(filePath);
	jarMetaCache.set(filePath, { mtime, ...meta });
	return meta;
}