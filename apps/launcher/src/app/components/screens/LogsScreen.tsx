/**
 * Écran des journaux du jeu (enveloppe de l'onglet Journaux).
 */
import { LogsTab } from "../tabs/LogsTab";
import { ScreenHeader } from "./ScreenHeader";

export function LogsScreen() {
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 p-6">
			<ScreenHeader
				title="Journaux"
				subtitle="Sortie du service de lancement et du jeu."
			/>

			<div className="flex min-h-0 flex-1 flex-col">
				<LogsTab />
			</div>
		</div>
	);
}
