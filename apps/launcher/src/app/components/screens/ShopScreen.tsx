/**
 * Écran de la boutique (espace réservé).
 */
import { StorefrontIcon as Store } from "@phosphor-icons/react";

import { ScreenHeader } from "./ScreenHeader";

export function ShopScreen() {
	return (
		<div className="flex min-h-0 flex-1 flex-col items-start gap-4 overflow-auto p-6">
			<ScreenHeader
				title="Boutique"
				subtitle="Capes et objets cosmétiques Paranoia."
			/>

			<div className="elev-sm flex items-center gap-3 rounded-lg border-2 border-divider bg-surface p-4">
				<Store className="size-[26px] shrink-0 text-accent-300" />
				<span className="flex flex-col gap-px">
					<span className="text-[15px] font-semibold">Bientôt disponible</span>
					<span className="text-[13px] text-neutral-300">
						La boutique n'est pas encore ouverte.
					</span>
				</span>
			</div>
		</div>
	);
}
