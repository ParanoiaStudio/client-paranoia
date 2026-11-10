/**
 * Hook : nombre de contenus installés dans une instance.
 */
import { useEffect, useState } from "react";
import type { LauncherProfile } from "@paranoia/contracts";

import { listInstalledMods } from "../../shared/api/modsClient";

export function useModCount(
	profile: LauncherProfile | null,
	screen: string,
): number | null {
	const [modCount, setModCount] = useState<number | null>(null);
	const profileId = profile?.id;

	useEffect(() => {
		let cancelled = false;

		if (!profileId) {
			setModCount(null);
			return;
		}

		listInstalledMods(profileId)
			.then((mods) => {
				if (!cancelled) setModCount(mods.length);
			})
			.catch(() => {
				if (!cancelled) setModCount(null);
			});

		return () => {
			cancelled = true;
		};
	}, [profileId, screen]);

	return modCount;
}
