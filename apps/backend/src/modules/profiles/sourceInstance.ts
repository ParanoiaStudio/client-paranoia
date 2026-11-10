/**
 * Décrit une instance Minecraft externe (version, loader, mods) à partir de
 * son `options.txt` ou du `mmc-pack.json`, pour l'écran d'import.
 */
import fs from "node:fs";
import path from "node:path";

export interface SourceInstanceInfo {
	name?: string;
	minecraftVersion?: string;
	profileTypeId?: "fabric" | "vanilla";
	unsupportedLoader?: string;
}

function readJson(file: string): any | null {
	try {
		return JSON.parse(fs.readFileSync(file, "utf-8"));
	} catch {
		return null;
	}
}

function fromMmcPack(pack: any): SourceInstanceInfo {
	const info: SourceInstanceInfo = {};
	for (const c of Array.isArray(pack?.components) ? pack.components : []) {
		if (c.uid === "net.minecraft" && typeof c.version === "string") {
			info.minecraftVersion = c.version;
		} else if (c.uid === "net.fabricmc.fabric-loader") {
			info.profileTypeId = "fabric";
		} else if (c.uid === "org.quiltmc.quilt-loader") {
			info.unsupportedLoader = "quilt";
		} else if (c.uid === "net.minecraftforge") {
			info.unsupportedLoader = "forge";
		} else if (c.uid === "net.neoforged") {
			info.unsupportedLoader = "neoforge";
		}
	}
	return info;
}

export function inspectSourceInstance(optionsPath: string): SourceInstanceInfo {
	const gameDir = path.dirname(optionsPath);
	const candidates = [gameDir, path.dirname(gameDir)];

	for (const dir of candidates) {
		const mmc = readJson(path.join(dir, "mmc-pack.json"));
		if (mmc) {
			const info = fromMmcPack(mmc);
			const cfg = path.join(dir, "instance.cfg");
			if (fs.existsSync(cfg)) {
				const match = /^name=(.+)$/m.exec(fs.readFileSync(cfg, "utf-8"));
				if (match?.[1]) info.name = match[1].trim();
			}
			return info;
		}

		const curse = readJson(path.join(dir, "minecraftinstance.json"));
		if (curse) {
			const info: SourceInstanceInfo = {};
			if (typeof curse.name === "string") info.name = curse.name;
			const version = curse.baseModLoader?.minecraftVersion ?? curse.gameVersion;
			if (typeof version === "string") info.minecraftVersion = version;

			const loader = String(curse.baseModLoader?.name ?? "").toLowerCase();
			if (loader.startsWith("fabric")) info.profileTypeId = "fabric";
			else if (loader.startsWith("forge")) info.unsupportedLoader = "forge";
			else if (loader.startsWith("neoforge")) info.unsupportedLoader = "neoforge";
			else if (loader.startsWith("quilt")) info.unsupportedLoader = "quilt";
			return info;
		}
	}
	return {};
}

export interface SourceDescription extends SourceInstanceInfo {
	optionsPath: string;
	modCount: number;
}

export function describeSource(optionsPath: string): SourceDescription {
	let modCount = 0;
	try {
		modCount = fs
			.readdirSync(path.join(path.dirname(optionsPath), "mods"))
			.filter((name) => name.toLowerCase().endsWith(".jar")).length;
	} catch {
	}
	return { optionsPath, modCount, ...inspectSourceInstance(optionsPath) };
}
