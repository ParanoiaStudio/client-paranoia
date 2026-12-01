/**
 * Journaux du jeu : tampon en mémoire pour l'écran Journaux, écriture dans
 * le fichier de l'instance et lecture du fichier littéral.
 */
import fs from "node:fs";
import path from "node:path";
import { instanceDir, paranoiaDataDir } from "./paths.js";

export type LiteralLogFile = {
	fileName: string;
	content: string;
	linesCount: number;
	source: "crash-report" | "latest.log" | "launcher.log" | "memory";
	filePath?: string;
};

const maxLogLines = 1000;
let gameLogs: string[] = [];

export function getGameLogs(): string[] { return gameLogs; }
export function clearGameLogs(): void { gameLogs = []; }

export function addLog(msg: string): void {
	const timestamp = new Date().toLocaleTimeString();
	gameLogs.push(`[${timestamp}] ${msg}`);
	if (gameLogs.length > maxLogLines) gameLogs = gameLogs.slice(-maxLogLines);
}

export function getLiteralLogFile(profileId?: string): LiteralLogFile {
	const maxLogSizeBytes = 5 * 1024 * 1024;
	const readSafe = (filePath: string): string => {
		try {
			const stat = fs.statSync(filePath);
			if (stat.size > maxLogSizeBytes) {
				const fd = fs.openSync(filePath, "r");
				const buffer = Buffer.alloc(maxLogSizeBytes);
				fs.readSync(fd, buffer, 0, maxLogSizeBytes, stat.size - maxLogSizeBytes);
				fs.closeSync(fd);
				return `... [Début du fichier tronqué : affichage des 5 derniers Mo] ...\n${buffer.toString("utf-8")}`;
			}
			return fs.readFileSync(filePath, "utf-8");
		} catch (error) {
			console.warn(`[Launcher] Erreur lecture fichier log ${filePath}:`, error);
			return "";
		}
	};

	if (profileId) {
		try {
			const gameDir = instanceDir(profileId);
			const crashDir = path.join(gameDir, "crash-reports");
			if (fs.existsSync(crashDir)) {
				const crashFiles = fs.readdirSync(crashDir)
					.filter((file) => file.startsWith("crash-") && file.endsWith(".txt"))
					.map((file) => ({ name: file, time: fs.statSync(path.join(crashDir, file)).mtimeMs }))
					.sort((a, b) => b.time - a.time);
				if (crashFiles.length > 0 && crashFiles[0]) {
					const targetPath = path.join(crashDir, crashFiles[0].name);
					const content = readSafe(targetPath);
					if (content.trim()) return { fileName: crashFiles[0].name, content, linesCount: content.split("\n").length, source: "crash-report", filePath: targetPath };
				}
			}

			const latestLogPath = path.join(gameDir, "logs", "latest.log");
			if (fs.existsSync(latestLogPath)) {
				const content = readSafe(latestLogPath);
				if (content.trim()) return { fileName: "latest.log", content, linesCount: content.split("\n").length, source: "latest.log", filePath: latestLogPath };
			}
		} catch (error) {
			console.warn("[Launcher] Erreur lors de l'accès aux logs d'instance:", error);
		}
	}

	try {
		const launcherLogPath = path.join(paranoiaDataDir(), "launcher.log");
		if (fs.existsSync(launcherLogPath)) {
			const content = readSafe(launcherLogPath);
			if (content.trim()) return { fileName: "launcher.log", content, linesCount: content.split("\n").length, source: "launcher.log", filePath: launcherLogPath };
		}
	} catch (error) {
		console.warn("[Launcher] Erreur lors de l'accès au launcher.log:", error);
	}

	return { fileName: "session.log", content: gameLogs.join("\n"), linesCount: gameLogs.length, source: "memory" };
}

export function logToFile(rootPath: string, message: string): void {
	const file = path.join(rootPath, "launcher.log");
	try {
		if ((fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0) > 512 * 1024) fs.rmSync(file, { force: true });
		fs.appendFileSync(file, `[${new Date().toISOString()}] ${message}\n`);
	} catch {
	}
}