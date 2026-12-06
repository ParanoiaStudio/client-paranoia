/**
 * Versions et intervalles de version au format de fabric.mod.json :
 * "1.21.11", ">=0.16", "~1.21", "^2.0", "1.21.x", "*", plusieurs termes séparés
 * par des espaces (ET) ou un tableau de chaînes (OU).
 */

type Parsed = { nums: number[]; pre: string[] | null };

/** Partie numérique (avant "-" et "+") ; null si ce n'est pas du semver. */
export function parseVersion(raw: string): Parsed | null {
	const noBuild = raw.trim().split("+")[0] ?? "";
	const dash = noBuild.indexOf("-");
	const core = dash >= 0 ? noBuild.slice(0, dash) : noBuild;
	const pre = dash >= 0 ? noBuild.slice(dash + 1).split(".") : null;
	const parts = core.split(".");
	if (parts.length === 0 || !parts.every((p) => /^\d+$/.test(p))) return null;
	return { nums: parts.map(Number), pre };
}

function comparePre(a: string[] | null, b: string[] | null): number {
	if (!a && !b) return 0;
	if (!a) return 1;
	if (!b) return -1;
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		const x = a[i];
		const y = b[i];
		if (x === undefined) return -1;
		if (y === undefined) return 1;
		const nx = /^\d+$/.test(x);
		const ny = /^\d+$/.test(y);
		if (nx && ny) {
			if (Number(x) !== Number(y)) return Number(x) - Number(y);
		} else if (nx !== ny) {
			return nx ? -1 : 1;
		} else if (x !== y) {
			return x < y ? -1 : 1;
		}
	}
	return 0;
}

function compareParsed(a: Parsed, b: Parsed): number {
	for (let i = 0; i < Math.max(a.nums.length, b.nums.length); i++) {
		const d = (a.nums[i] ?? 0) - (b.nums[i] ?? 0);
		if (d !== 0) return d;
	}
	return comparePre(a.pre, b.pre);
}

/** Compare deux versions ; celles qui ne sont pas du semver passent après, par ordre alphabétique. */
export function compareVersions(a: string, b: string): number {
	const pa = parseVersion(a);
	const pb = parseVersion(b);
	if (pa && pb) return compareParsed(pa, pb);
	if (pa) return 1;
	if (pb) return -1;
	return a.localeCompare(b);
}

function matchesTerm(version: string, term: string): boolean {
	const m = /^(>=|<=|>|<|=|~|\^)?\s*(.*)$/.exec(term.trim());
	const op = m?.[1] ?? "";
	const body = m?.[2] ?? "";
	if (body === "" || body === "*") return true;

	const parts = (body.split("+")[0] ?? "").split("-")[0]!.split(".");
	const wildAt = parts.findIndex((p) => /^[xX*]$/.test(p));
	const v = parseVersion(version);

	if (wildAt >= 0) {
		if (!v) return false;
		const fixed = parts.slice(0, wildAt).map(Number);
		if (fixed.some(Number.isNaN)) return false;
		if (op === "" || op === "=") {
			return fixed.every((n, i) => (v.nums[i] ?? 0) === n);
		}
		return matchesTerm(version, `${op}${[...fixed, 0].join(".")}`);
	}

	const target = parseVersion(body);
	if (!v || !target) {
		// Hors semver, Fabric ne sait comparer que l'égalité exacte.
		return (op === "" || op === "=") && version.trim() === body.trim();
	}
	const c = compareParsed(v, target);
	switch (op) {
		case ">=":
			return c >= 0;
		case "<=":
			return c <= 0;
		case ">":
			return c > 0;
		case "<":
			return c < 0;
		case "~": {
			const upper = target.nums.length >= 2 ? [target.nums[0]!, target.nums[1]! + 1] : [target.nums[0]! + 1];
			return c >= 0 && compareParsed(v, { nums: upper, pre: [] }) < 0;
		}
		case "^":
			return c >= 0 && compareParsed(v, { nums: [target.nums[0]! + 1], pre: [] }) < 0;
		default:
			return c === 0;
	}
}

/** Vrai si `version` satisfait l'intervalle déclaré (chaîne ou tableau de chaînes). */
export function satisfies(version: string, predicate: string | string[]): boolean {
	const alternatives = Array.isArray(predicate) ? predicate : predicate.split("||");
	if (alternatives.length === 0) return true;
	return alternatives.some((alt) =>
		alt
			.trim()
			.split(/\s+/)
			.filter(Boolean)
			.every((term) => matchesTerm(version, term)),
	);
}

/** Intervalle lisible : ">=1.21 <1.22" → "1.21 ou plus, avant 1.22". */
export function describePredicate(predicate: string | string[]): string {
	const alts = Array.isArray(predicate) ? predicate : [predicate];
	return alts
		.map((alt) =>
			alt
				.trim()
				.split(/\s+/)
				.filter(Boolean)
				.map((term) => {
					const m = /^(>=|<=|>|<|=|~|\^)?\s*(.*)$/.exec(term);
					const op = m?.[1] ?? "";
					const v = (m?.[2] ?? "").replace(/-$/, "");
					if (v === "*" || v === "") return "n'importe quelle version";
					switch (op) {
						case ">=":
							return `${v} ou plus récent`;
						case ">":
							return `plus récent que ${v}`;
						case "<=":
							return `${v} ou plus ancien`;
						case "<":
							return `avant ${v}`;
						case "~":
						case "^":
							return `compatible avec ${v}`;
						default:
							return v;
					}
				})
				.join(", "),
		)
		.join(" ou ");
}
