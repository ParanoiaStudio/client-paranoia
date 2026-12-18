/**
 * Hook : réglages du launcher chargés depuis le backend.
 */
import { useCallback, useEffect, useState } from "react";

import i18n from "../../i18n";
import { waitForApi } from "../../shared/api/http";
import {
	fetchSettings,
	type LauncherSettings,
} from "../../shared/api/settingsClient";

export function useSettings() {
	const [settings, setSettings] = useState<LauncherSettings | null>(null);

	const reload = useCallback(async () => {
		try {
			await waitForApi();
			const loaded = await fetchSettings();
			setSettings(loaded);
			void i18n.changeLanguage(loaded.language);
		} catch {
		}
	}, []);

	useEffect(() => {
		void reload();
	}, [reload]);

	return { settings, reload };
}
