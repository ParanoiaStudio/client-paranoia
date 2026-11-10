/**
 * Hook : nombre de contenus installés pour chaque instance d'une liste.
 */
import { useEffect, useState } from "react";
import type { LauncherProfile } from "@paranoia/contracts";

import { listInstalledMods } from "../../shared/api/modsClient";

export function useModCounts(profiles: LauncherProfile[]): Record<string, number | null | undefined> {
	const [counts, setCounts] = useState<Record<string, number | null | undefined>>({});
	const key = profiles.map((p) => p.id).join("|");

	useEffect(() => {
		let cancelled = false;

		for (const profile of profiles) {
			listInstalledMods(profile.id, "mod")
				.then((mods) => mods.length)
				.catch(() => null)
				.then((count) => {
					if (!cancelled) setCounts((current) => ({ ...current, [profile.id]: count }));
				});
		}

		return () => {
			cancelled = true;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [key]);

	return counts;
}
