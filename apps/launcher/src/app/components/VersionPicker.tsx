import { useEffect, useState } from "react";
import type { RemoteConfiguration } from "@paranoia/contracts";

export const VERSION_KEY = "paranoia.versionPreferee";

const MOJANG = "https://launchercontent.mojang.com";
let images: Promise<Record<string, string>> | null = null;

function mojangImages() {
	images ??= fetch(`${MOJANG}/v2/javaPatchNotes.json`)
		.then((r) => r.json())
		.then((d: { entries: { version: string; image?: { url: string } }[] }) =>
			Object.fromEntries(d.entries.filter((e) => e.image).map((e) => [e.version, MOJANG + e.image!.url])),
		)
		.catch(() => ({}));
	return images;
}

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

// "1.21.11" → "1.21", "26.1.2" → "26" (nouvelle numérotation de Mojang)
export const familyOf = (v: string) => (v.startsWith("1.") ? v.split(".").slice(0, 2).join(".") : v.split(".")[0]!);

export function VersionPicker({
	config,
	value,
	onChange,
}: {
	config: RemoteConfiguration | null;
	value: string;
	onChange: (v: string) => void;
}) {
	const [query, setQuery] = useState("");
	const [image, setImage] = useState<string | null>(null);
	useEffect(() => {
		let on = true;
		void mojangImages().then((m) => {
			if (on) setImage(m[value] ?? m[familyOf(value)] ?? null);
		});
		return () => {
			on = false;
		};
	}, [value]);

	const versions = config?.supportedMinecraftVersions ?? [];
	const snapshot = config?.latestSnapshot;
	const paranoia = new Set(config?.clientModVersions ?? []);
	const needle = query.trim().toLowerCase();
	// Par le début : "1.8" ne doit pas proposer 1.21.8.
	const matches = (v: string) => v.toLowerCase().startsWith(needle);

	const rows: [string, string[]][] = [];
	const recommended = versions.filter((v) => paranoia.has(v));
	if (!needle && recommended.length) rows.push(["Conseillées", recommended]);
	const families = new Map<string, string[]>();
	for (const v of versions.filter(matches)) families.set(familyOf(v), [...(families.get(familyOf(v)) ?? []), v]);
	rows.push(...families);
	if (snapshot && matches(snapshot)) rows.push(["Snapshot", [snapshot]]);

	return (
		<div className="flex flex-col gap-3">
			<div className="relative flex h-20 shrink-0 items-end overflow-hidden rounded-xl bg-gradient-to-br from-[#7a2bd9] to-[#4a1a8c] text-white [@media(max-height:560px)]:hidden">
				{image && <img src={image} alt="" className="absolute inset-0 size-full object-cover" />}
				<div className="relative w-full bg-gradient-to-t from-black/85 to-transparent p-3 pt-8" aria-live="polite">
					<span className="block text-2xl font-black leading-none">{value}</span>
					<span className="text-xs font-bold opacity-90">
						{value === snapshot
							? "Version de test"
							: paranoia.has(value)
								? "Avec le client Paranoia"
								: "Minecraft normal"}
					</span>
				</div>
			</div>

			<input
				type="search"
				value={query}
				onChange={(e) => setQuery(e.target.value)}
				onKeyDown={(e) => {
					// Entrée choisit la première version trouvée au lieu de valider le formulaire.
					if (e.key !== "Enter") return;
					e.preventDefault();
					const first = rows[0]?.[1][0];
					if (needle && first) onChange(first);
				}}
				placeholder="Chercher une version (ex. 1.8.9)"
				aria-label="Chercher une version"
				className="w-full rounded-md border border-divider bg-ground px-3 py-2 text-sm font-bold text-ink placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
			/>

			<div className="flex max-h-[min(12rem,24vh)] flex-col gap-3 overflow-y-auto p-1">
				{rows.map(([label, list]) => (
					<div key={label} role="group" aria-label={label} className="flex gap-3">
						<span className="w-24 shrink-0 pt-1.5 text-xs font-black uppercase opacity-60">{label}</span>
						<div className="flex flex-wrap gap-1.5">
							{list.map((v) => (
								<button
									key={v}
									type="button"
									aria-pressed={v === value}
									title={paranoia.has(v) ? "Avec le client Paranoia" : undefined}
									onClick={() => onChange(v)}
									className={`rounded-md border-2 px-3 py-1 text-sm font-black transition-colors ${focus} ${
										v === value
											? "border-current bg-accent text-on-accent"
											: "border-transparent bg-black/20 hover:bg-black/35"
									}`}
								>
									{v}
									{paranoia.has(v) && <span aria-hidden className="ml-1 text-[10px]">★</span>}
								</button>
							))}
						</div>
					</div>
				))}
				{rows.length === 0 && <p className="m-0 text-sm opacity-70">Aucune version ne correspond.</p>}
			</div>
		</div>
	);
}
