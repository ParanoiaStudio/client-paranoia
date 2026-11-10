/**
 * Hook : cape équipée à afficher dans l'aperçu 3D du lobby.
 */
import { useEffect, useState } from "react";

import { apiRequest } from "../../shared/api/http";

type CosmeticItem = {
	id: string;
	type: string;
	textureUrl?: string;
	previewUrl: string;
};

export function useLobbyCape(wardrobeOpen: boolean): string | undefined {
	const [lobbyCape, setLobbyCape] = useState<string | undefined>();

	useEffect(() => {
		let annule = false;

		void (async () => {
			try {
				const [items, me] = await Promise.all([
					apiRequest<CosmeticItem[]>("/v1/cosmetics/catalog"),
					apiRequest<{ equipped: string[] }>("/v1/cosmetics/me"),
				]);

				const cape = items.find(
					(item) => item.type === "cape" && me.equipped.includes(item.id),
				);
				if (!annule) {
					setLobbyCape(cape?.textureUrl ?? cape?.previewUrl);
				}
			} catch {
				if (!annule) {
					setLobbyCape(undefined);
				}
			}
		})();

		return () => {
			annule = true;
		};
	}, [wardrobeOpen]);

	return lobbyCape;
}
