/**
 * Écran des paramètres : enveloppe de l'onglet Paramètres avec retour et rafraîchissement.
 */
import { useState } from "react";
import { SignOutIcon as LogOut } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import type { LauncherProfile } from "@paranoia/contracts";

import { importProfile } from "../../../shared/api/profilesClient";
import { ParametresTab } from "../tabs/ParametresTab";
import { ScreenHeader } from "./ScreenHeader";
import { useConfirm } from "./useConfirm";

type SettingsScreenProps = {
	error: string | null;
	setError: (message: string | null) => void;
	refreshProfiles: () => Promise<unknown>;
	onSaved: () => void;
	onLogout: () => void;
};

export function SettingsScreen({
	error,
	setError,
	refreshProfiles,
	onSaved,
	onLogout,
}: SettingsScreenProps) {
	const { t } = useTranslation();
	const [importJson, setImportJson] = useState("");
	const [confirmLogout, setConfirmLogout] = useConfirm();

	async function handleImportProfile() {
		try {
			const parsed = JSON.parse(importJson) as Partial<LauncherProfile>;
			if (
				!parsed.name ||
				!parsed.minecraftVersion ||
				!parsed.profileTypeId ||
				!parsed.graphicsModeId ||
				parsed.ramMb === undefined ||
				parsed.resolution === undefined
			) {
				throw new Error(t("settings.import_error"));
			}
			await importProfile({
				name: parsed.name,
				minecraftVersion: parsed.minecraftVersion,
				profileTypeId: parsed.profileTypeId,
				graphicsModeId: parsed.graphicsModeId,
				ramMb: parsed.ramMb,
				resolution: parsed.resolution,
			});
			setImportJson("");
			await refreshProfiles();
		} catch (e) {
			setError(
				e instanceof Error && !(e instanceof SyntaxError) ? e.message : t("settings.import_format_error"),
			);
		}
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-6">
			<ScreenHeader
				title={t("settings.title")}
				subtitle={t("settings.subtitle")}
			>
				<button
					type="button"
					onClick={() => (confirmLogout ? onLogout() : setConfirmLogout(true))}
					className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-divider px-3 py-2 text-[13.5px] font-medium text-neutral-300 transition-colors hover:border-danger hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
				>
					<LogOut className="size-3.5" />
					{confirmLogout ? "Confirmer la déconnexion" : "Déconnexion"}
				</button>
			</ScreenHeader>

			<ParametresTab
				importJson={importJson}
				setImportJson={setImportJson}
				handleImportProfile={handleImportProfile}
				error={error}
				onSaved={onSaved}
			/>
		</div>
	);
}
