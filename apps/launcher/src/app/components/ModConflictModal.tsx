/**
 * Page des conflits de mods : explique chaque problème en clair et propose de
 * le corriger (télécharger la bonne version, installer une dépendance,
 * supprimer un mod). Rien ne change avant « Corriger et lancer », qui vaut
 * confirmation : les mods à supprimer sont listés juste au-dessus.
 */
import { CircleNotchIcon as Loader2, WarningIcon as AlertTriangle } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import {
	fixModConflicts,
	getModConflicts,
	type ModConflictIssue,
	type ModConflictReport,
} from "../../shared/api/modsClient";
import { ignoreModIssues, type ModConflictState } from "../hooks/useLaunch";
import { Modal } from "./Modal";

const SKIP = "__skip";

type Props = {
	state: ModConflictState | null;
	onClose: () => void;
	onResolved: (state: ModConflictState) => void;
};

function initialChoices(issues: ModConflictIssue[]): Record<string, string | null> {
	return Object.fromEntries(issues.map((i) => [i.id, i.recommended ?? (i.blocking ? null : SKIP)]));
}

export function ModConflictModal({ state, onClose, onResolved }: Props) {
	const [report, setReport] = useState<ModConflictReport | null>(null);
	const [choices, setChoices] = useState<Record<string, string | null>>({});
	const [busy, setBusy] = useState(false);
	const [failures, setFailures] = useState<string[]>([]);

	useEffect(() => {
		setReport(state?.report ?? null);
		setChoices(initialChoices(state?.report?.issues ?? []));
		setFailures([]);
		setBusy(false);
	}, [state]);

	if (!state) return null;
	const issues = report?.issues ?? [];
	const missingChoice = issues.some((i) => choices[i.id] == null);
	const blocking = issues.some((i) => i.blocking);
	// Ce que « Corriger et lancer » va effacer, montré avant le clic.
	const toDelete = [
		...new Set(
			issues.flatMap((issue) =>
				(issue.options.find((o) => o.id === choices[issue.id])?.actions ?? []).flatMap((a) => (a.type === "delete" ? [a.file] : [])),
			),
		),
	];

	async function fix() {
		if (!state) return;
		setBusy(true);
		setFailures([]);
		try {
			const groups = issues.flatMap((issue) => {
				const option = issue.options.find((o) => o.id === choices[issue.id]);
				return option ? [{ label: option.label, actions: option.actions }] : [];
			});
			const result = groups.length ? await fixModConflicts(state.profile.id, groups) : { applied: 0, failed: [] };
			const next = await getModConflicts(state.profile.id);
			const stillBlocking = next.issues.some((i) => i.blocking);
			if (result.failed.length === 0 && !stillBlocking) {
				onResolved(state);
				return;
			}
			// Une correction peut en révéler une autre (ex. la nouvelle version demande une dépendance).
			setFailures(result.failed.map((f) => `${f.label} : ${f.error}`));
			setReport(next);
			setChoices(initialChoices(next.issues));
		} catch (e) {
			setFailures([e instanceof Error ? e.message : String(e)]);
		} finally {
			setBusy(false);
		}
	}

	return (
		<Modal isOpen onClose={busy ? () => {} : onClose} title="Conflits de mods" maxWidth="max-w-2xl">
			<div className="flex flex-col gap-5 text-sm">
				<p className="text-neutral-300 leading-relaxed">
					{state.afterCrash ? "Minecraft n'a pas pu démarrer : " : "Avant de lancer, "}
					{issues.length > 0
						? `${issues.length === 1 ? "un problème a été trouvé" : `${issues.length} problèmes ont été trouvés`} dans les mods de « ${state.profile.name} » (Minecraft ${report?.minecraftVersion}). ${
								blocking ? "Le jeu ne démarrera pas sans correction." : "Le jeu peut démarrer, mais mieux vaut faire le ménage."
							} Choisis comment les régler.`
						: "Fabric a refusé les mods de cette instance, mais la cause n'a pas pu être identifiée automatiquement. Le détail est dans l'onglet Journaux."}
				</p>

				{issues.map((issue) => (
					<section key={issue.id} className="flex flex-col gap-3 rounded-xl bg-surface p-4">
						<div className="flex flex-col gap-1">
							<h3 className="font-semibold text-ink">{issue.title}</h3>
							<p className="text-neutral-400 leading-relaxed">{issue.explanation}</p>
						</div>
						<div className="flex flex-col gap-1" role="radiogroup" aria-label={issue.title}>
							{[...issue.options, ...(issue.blocking ? [] : [{ id: SKIP, label: "Ne rien changer", actions: [] }])].map((option) => {
								const selected = choices[issue.id] === option.id;
								return (
									<label
										key={option.id}
										className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors ${
											selected ? "bg-well text-ink" : "text-neutral-300 hover:bg-well/60"
										}`}
									>
										<input
											type="radio"
											name={issue.id}
											className="accent-[var(--color-accent)]"
											checked={selected}
											disabled={busy}
											onChange={() => setChoices((c) => ({ ...c, [issue.id]: option.id }))}
										/>
										<span className="flex-1">{option.label}</span>
										{option.id === issue.recommended && <span className="text-xs font-medium text-accent">Conseillé</span>}
									</label>
								);
							})}
						</div>
					</section>
				))}

				{failures.length > 0 && (
					<div className="flex items-start gap-3 rounded-xl bg-surface p-4 text-danger">
						<AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
						<ul className="flex flex-col gap-1 text-neutral-300">
							{failures.map((f) => (
								<li key={f}>{f}</li>
							))}
						</ul>
					</div>
				)}

				{issues.length > 0 && (
					<p className="text-xs text-neutral-500">
						{toDelete.length > 0
							? `Fichiers supprimés définitivement : ${toDelete.join(", ")}.`
							: "Aucun fichier ne sera supprimé."}
					</p>
				)}
			</div>

			{/* Le corps de Modal défile : la barre d'actions reste collée en bas. */}
			<div className="sticky -bottom-6 -mx-6 -mb-6 mt-5 flex items-center justify-end gap-3 border-t border-divider bg-surface px-6 py-4">
				<button
					type="button"
					onClick={onClose}
					disabled={busy}
					className="rounded-xl border border-divider bg-well px-5 py-2 text-sm font-medium text-neutral-300 transition-colors hover:text-ink disabled:opacity-50"
				>
					{issues.length > 0 ? "Annuler" : "Fermer"}
				</button>
				{issues.length > 0 && !blocking && !state.afterCrash && (
					<button
						type="button"
						onClick={() => {
							if (report) ignoreModIssues(state.profile.id, report);
							onResolved(state);
						}}
						disabled={busy}
						className="rounded-xl border border-divider bg-well px-5 py-2 text-sm font-medium text-neutral-300 transition-colors hover:text-ink disabled:opacity-50"
					>
						Lancer quand même
					</button>
				)}
				{issues.length > 0 && (
					<button
						type="button"
						onClick={() => void fix()}
						disabled={busy || missingChoice}
						className="flex items-center gap-2 rounded-xl bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent/90 disabled:opacity-50"
					>
						{busy && <Loader2 className="h-4 w-4 animate-spin" />}
						{busy ? "Correction..." : missingChoice ? "Choisis une option pour chaque problème" : "Corriger et lancer"}
					</button>
				)}
			</div>
		</Modal>
	);
}
