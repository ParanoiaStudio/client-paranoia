/**
 * Hook : réglages du launcher chargés depuis le backend.
 */
import { useCallback, useEffect, useState } from "react";

import {
	fetchSettings,
	type LauncherSettings,
} from "../../shared/api/settingsClient";

export function useSettings() {
	const [settings, setSettings] = useState<LauncherSettings | null>(null);

	const reload = useCallback(async () => {
		try {
			setSettings(await fetchSettings());
		} catch {
		}
	}, []);

	useEffect(() => {
		void reload();
	}, [reload]);

	return { settings, reload };
}
