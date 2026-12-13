/** Confirmation en deux clics : la demande s'annule seule après 4 s. */
import { useEffect, useState } from "react";

export function useConfirm<T = true>() {
	const [pending, setPending] = useState<T | null>(null);

	useEffect(() => {
		if (pending === null) return;
		const timer = setTimeout(() => setPending(null), 4000);
		return () => clearTimeout(timer);
	}, [pending]);

	return [pending, setPending] as const;
}
