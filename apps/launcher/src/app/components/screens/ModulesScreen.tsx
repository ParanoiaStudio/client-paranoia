/**
 * Modules ParanoiaMod d'une instance, réglables jeu fermé.
 *
 * Même rangement que le menu en jeu (catégories, puis groupes) pour qu'on s'y
 * retrouve des deux côtés ; comme Lunar ou Badlion : recherche, filtre par
 * catégorie, interrupteur par module, et préréglages réutilisables d'une
 * instance à l'autre. Le détail (options, position du HUD) reste en jeu.
 */
import { useEffect, useMemo, useState } from "react";
import type { LauncherProfile } from "@paranoia/contracts";
import { PlayIcon, SearchIcon } from "../Icons";
import {
	applyModulePreset,
	deleteModulePreset,
	getInstanceModules,
	getModulePresets,
	getParanoiaMod,
	saveModulePreset,
	setInstanceModules,
	type InstanceModules,
	type ModulePreset,
	type ParanoiaModule,
} from "../../../shared/api/paranoiaModClient";

type Props = {
	profiles: LauncherProfile[];
	selectedProfileId: string | null;
	setSelectedProfileId: (id: string) => void;
	running: boolean;
	onPlay: (profile: LauncherProfile) => void;
};

type Filter = "all" | "on" | "off";

const field =
	"h-9 rounded-[10px] bg-well px-3 text-sm text-ink outline-none transition-colors hover:bg-well-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-300";

export function ModulesScreen({ profiles, selectedProfileId, setSelectedProfileId, running, onPlay }: Props) {
	const profile = profiles.find((p) => p.id === selectedProfileId) ?? profiles[0] ?? null;
	const [covered, setCovered] = useState<string[] | null>(null);
	const [data, setData] = useState<InstanceModules | null>(null);
	const [presets, setPresets] = useState<ModulePreset[]>([]);
	const [category, setCategory] = useState<string>("all");
	const [filter, setFilter] = useState<Filter>("all");
	const [query, setQuery] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [naming, setNaming] = useState<string | null>(null);

	useEffect(() => {
		void getParanoiaMod().then((m) => setCovered(m.minecraftVersions)).catch(() => setCovered([]));
		void getModulePresets().then(setPresets).catch(() => {});
	}, []);

	useEffect(() => {
		setData(null);
		setError(null);
		if (!profile) return;
		void getInstanceModules(profile.id).then(setData).catch((e) => setError(e instanceof Error ? e.message : String(e)));
	}, [profile?.id, running]);

	const isCovered = !!profile && !!covered?.includes(profile.minecraftVersion);
	const modules = data?.available ? data.modules : [];

	const visible = useMemo(() => {
		const q = query.trim().toLowerCase();
		return modules.filter(
			(m) =>
				(category === "all" || m.category === category) &&
				(filter === "all" || (filter === "on") === m.enabled) &&
				(!q || m.name.toLowerCase().includes(q) || m.group.toLowerCase().includes(q)),
		);
	}, [modules, category, filter, query]);

	// catégorie puis groupe, dans l'ordre du menu en jeu
	const groups = useMemo(() => {
		if (!data?.available) return [];
		const order = new Map(data.categories.map((c, i) => [c.id, i]));
		const label = new Map(data.categories.map((c) => [c.id, c.label]));
		const map = new Map<string, { key: string; title: string; sort: [number, number]; items: ParanoiaModule[] }>();
		for (const m of visible) {
			const key = `${m.category}/${m.group}`;
			if (!map.has(key)) map.set(key, { key, title: category === "all" ? `${label.get(m.category)} · ${m.group}` : m.group, sort: [order.get(m.category) ?? 99, m.groupOrder], items: [] });
			map.get(key)!.items.push(m);
		}
		return [...map.values()].sort((a, b) => a.sort[0] - b.sort[0] || a.sort[1] - b.sort[1]);
	}, [visible, data, category]);

	async function run(action: () => Promise<InstanceModules>) {
		setBusy(true);
		setError(null);
		try {
			setData(await action());
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setBusy(false);
		}
	}

	const locked = running || busy;
	const count = (cat: string) => {
		const list = cat === "all" ? modules : modules.filter((m) => m.category === cat);
		return `${list.filter((m) => m.enabled).length}/${list.length}`;
	};

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-4 text-ink">
			<header className="flex flex-wrap items-end justify-between gap-3">
				<div className="flex flex-col gap-1">
					<h1 className="m-0 font-display text-3xl font-bold tracking-[-0.01em]">Modules</h1>
					<p className="m-0 text-sm text-neutral-400">
						{data?.available ? `ParanoiaMod ${data.modVersion} · ${modules.filter((m) => m.enabled).length} modules activés` : "Les modules de ParanoiaMod, instance par instance."}
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<label className="sr-only" htmlFor="modules-instance">
						Instance
					</label>
					<select id="modules-instance" className={`${field} max-w-56 cursor-pointer`} value={profile?.id ?? ""} onChange={(e) => setSelectedProfileId(e.target.value)}>
						{profiles.map((p) => (
							<option key={p.id} value={p.id}>
								{p.name} · {p.minecraftVersion}
							</option>
						))}
					</select>
					{data?.available && (
						<>
							<label className="sr-only" htmlFor="modules-preset">
								Préréglage
							</label>
							<select
								id="modules-preset"
								className={`${field} cursor-pointer`}
								value=""
								disabled={locked}
								onChange={(e) => {
									const v = e.target.value;
									if (v === "__save") setNaming("");
									else if (v.startsWith("__del:")) void deleteModulePreset(v.slice(6)).then(() => setPresets((l) => l.filter((p) => p.id !== v.slice(6))));
									else if (v && profile) void run(() => applyModulePreset(profile.id, v));
								}}
							>
								<option value="">Préréglages…</option>
								<option value="default">Réglages d'origine</option>
								{presets.map((p) => (
									<option key={p.id} value={p.id}>
										{p.name} ({p.enabled.length})
									</option>
								))}
								<option value="__save">Enregistrer la sélection…</option>
								{presets.length > 0 && (
									<optgroup label="Supprimer">
										{presets.map((p) => (
											<option key={p.id} value={`__del:${p.id}`}>
												{p.name}
											</option>
										))}
									</optgroup>
								)}
							</select>
						</>
					)}
				</div>
			</header>

			{naming !== null && profile && (
				<form
					className="flex flex-wrap items-center gap-2 rounded-[14px] bg-surface p-3"
					onSubmit={(e) => {
						e.preventDefault();
						if (!naming.trim()) return;
						void saveModulePreset(profile.id, naming).then((p) => {
							setPresets((l) => [...l, p]);
							setNaming(null);
						});
					}}
				>
					<label htmlFor="preset-name" className="text-sm text-neutral-300">
						Nom du préréglage
					</label>
					<input id="preset-name" autoFocus maxLength={40} value={naming} onChange={(e) => setNaming(e.target.value)} placeholder="PvP, Survie…" className={`${field} min-w-48 flex-1`} />
					<button type="submit" disabled={!naming.trim()} className="h-9 rounded-[10px] bg-white px-4 text-sm font-semibold text-black disabled:opacity-50">
						Enregistrer
					</button>
					<button type="button" onClick={() => setNaming(null)} className="h-9 rounded-[10px] px-3 text-sm text-neutral-400 hover:text-ink">
						Annuler
					</button>
				</form>
			)}

			{running && data?.available && (
				<p className="m-0 rounded-[14px] bg-surface px-4 py-3 text-sm text-neutral-300">
					Minecraft est lancé : les modules se règlent dans le menu en jeu (Maj droite). Ils redeviennent modifiables ici quand le jeu est fermé.
				</p>
			)}
			{error && (
				<p role="alert" className="m-0 rounded-[14px] bg-danger-dim px-4 py-3 text-sm text-danger">
					{error}
				</p>
			)}

			{!profile ? (
				<Empty title="Aucune instance" text="Crée une instance pour régler ses modules." />
			) : covered && !isCovered ? (
				<Empty
					title={`ParanoiaMod ne couvre pas Minecraft ${profile.minecraftVersion}`}
					text={`Versions couvertes : ${covered.join(", ") || "aucune pour l'instant"}. Cette instance garde l'ancien mod client.`}
				/>
			) : data && !data.available ? (
				<Empty
					title="Lance l'instance une fois"
					text="Au premier démarrage, ParanoiaMod publie la liste de ses modules. Ils apparaîtront ici ensuite."
					action={
						<button type="button" disabled={running} onClick={() => onPlay(profile)} className="flex h-10 items-center gap-2 rounded-full bg-white px-5 text-sm font-bold text-black disabled:opacity-50">
							<PlayIcon className="size-4 shrink-0" />
							Lancer {profile.name}
						</button>
					}
				/>
			) : !data ? (
				<p className="m-0 text-sm text-neutral-500">Chargement des modules…</p>
			) : (
				<div className="grid min-h-0 flex-1 grid-cols-[11rem_minmax(0,1fr)] gap-3">
					<nav aria-label="Catégories" className="flex flex-col gap-0.5 rounded-[14px] bg-surface p-2">
						{[{ id: "all", label: "Tous" }, ...data.categories].map((c) => (
							<button
								key={c.id}
								type="button"
								onClick={() => setCategory(c.id)}
								aria-current={category === c.id ? "true" : undefined}
								className={`flex h-9 items-center justify-between rounded-[10px] px-3 text-left text-sm font-medium transition-colors duration-150 ${
									category === c.id ? "bg-white text-black" : "text-neutral-300 hover:bg-well hover:text-ink"
								}`}
							>
								{c.label}
								<span className={`text-xs tabular-nums ${category === c.id ? "text-neutral-600" : "text-neutral-500"}`}>{count(c.id)}</span>
							</button>
						))}
					</nav>

					<section aria-label="Liste des modules" className="flex min-h-0 flex-col gap-3 rounded-[14px] bg-surface p-3">
						<div className="flex flex-wrap items-center gap-2">
							<label className="relative min-w-48 flex-1">
								<span className="sr-only">Rechercher un module</span>
								<SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-500" />
								<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un module" className={`${field} w-full pl-9`} />
							</label>
							<div role="radiogroup" aria-label="Filtrer" className="flex rounded-[10px] bg-well p-0.5">
								{(
									[
										["all", "Tous"],
										["on", "Activés"],
										["off", "Désactivés"],
									] as const
								).map(([v, l]) => (
									<button
										key={v}
										type="button"
										role="radio"
										aria-checked={filter === v}
										onClick={() => setFilter(v)}
										className={`h-8 rounded-[8px] px-3 text-sm transition-colors ${filter === v ? "bg-well-hover text-ink" : "text-neutral-400 hover:text-ink"}`}
									>
										{l}
									</button>
								))}
							</div>
						</div>

						<div className="no-scrollbar -mx-1 min-h-0 flex-1 overflow-y-auto px-1">
							{groups.length === 0 ? (
								<p className="m-0 px-1 py-6 text-center text-sm text-neutral-500">Aucun module ne correspond à « {query} ».</p>
							) : (
								groups.map((g) => (
									<div key={g.key} className="mb-4">
										<h2 className="m-0 mb-1.5 px-1 text-xs font-semibold text-neutral-500">{g.title}</h2>
										<ul className="m-0 grid list-none gap-1 p-0 md:grid-cols-2">
											{g.items.map((m) => (
												<li key={m.id} className="flex h-11 items-center gap-3 rounded-[10px] bg-well px-3">
													<span className="flex min-w-0 flex-1 items-center gap-2">
														<span className="truncate text-sm font-medium">{m.name}</span>
														{m.hud && <span className="shrink-0 rounded-[6px] bg-well-hover px-1.5 py-px text-[10px] font-semibold text-neutral-400">HUD</span>}
													</span>
													{m.conflict && (
														<span className="truncate text-xs text-warning" title={`${m.conflict} fait déjà la même chose`}>
															Doublon : {m.conflict}
														</span>
													)}
													<button
														type="button"
														role="switch"
														aria-checked={m.enabled}
														aria-label={`${m.enabled ? "Désactiver" : "Activer"} ${m.name}`}
														disabled={locked}
														onClick={() => profile && void run(() => setInstanceModules(profile.id, { [m.id]: !m.enabled }))}
														className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-300 disabled:opacity-50 ${
															m.enabled ? "bg-accent" : "bg-neutral-700"
														}`}
													>
														<span className={`absolute left-0.5 top-0.5 size-4 rounded-full bg-white transition-transform duration-150 ${m.enabled ? "translate-x-4" : ""}`} />
													</button>
												</li>
											))}
										</ul>
									</div>
								))
							)}
						</div>
					</section>
				</div>
			)}
		</div>
	);
}

function Empty({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
	return (
		<div className="flex flex-col items-start gap-3 rounded-[14px] bg-surface p-6">
			<h2 className="m-0 font-display text-lg font-bold">{title}</h2>
			<p className="m-0 max-w-prose text-sm text-neutral-400">{text}</p>
			{action}
		</div>
	);
}
