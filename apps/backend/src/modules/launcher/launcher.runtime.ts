/**
 * Utilitaires de lancement : mode plein écran dans `options.txt` et
 * chemin de la console voisine d'un fichier.
 */
import fs from "node:fs";

export function applyWindowMode(optionsPath: string, fullscreen: boolean): void {
	try {
		const line = `fullscreen:${fullscreen}`;
		let content = fs.existsSync(optionsPath)
			? fs.readFileSync(optionsPath, "utf8")
			: "";
		const pattern = /^fullscreen:.*$/m;
		content = pattern.test(content)
			? content.replace(pattern, line)
			: (content.length > 0 && !content.endsWith("\n") ? content + "\n" : content) + line + "\n";
		fs.writeFileSync(optionsPath, content);
	} catch (error) {
		console.warn("[Launcher] mode d'affichage non applique:", error);
	}
}

export function consoleVoisine(chemin: string): string {
	if (!chemin.toLowerCase().endsWith("javaw.exe")) return chemin;
	const voisine = chemin.slice(0, -"javaw.exe".length) + "java.exe";
	return fs.existsSync(voisine) ? voisine : chemin;
}