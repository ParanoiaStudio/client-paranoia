/**
 * Barre d'état du bas de fenêtre : version et état de la connexion.
 */
import { Boxes, HardDrive } from "lucide-react";

type StatusBarProps = {
	ramMaxMb: number | null;
	instanceCount: number;
	version: string;
};

export function StatusBar({
	ramMaxMb,
	instanceCount,
	version,
}: StatusBarProps) {
	return (
		<div className="flex shrink-0 items-center justify-between gap-4 border-t border-white/10 bg-surface px-6 py-2 text-[12.5px] text-neutral-300">
			<div className="flex min-w-0 items-center gap-6">
				<span className="flex shrink-0 items-center gap-1.5">
					<HardDrive className="size-3.5" />
					RAM {ramMaxMb === null ? "—" : `${Math.round(ramMaxMb / 1024)} Go`}
				</span>
				<span className="flex shrink-0 items-center gap-1.5">
					<Boxes className="size-3.5" />
					{instanceCount} instance{instanceCount > 1 ? "s" : ""}
				</span>
			</div>
			<span className="shrink-0 truncate">© Paranoia Client — {version}</span>
		</div>
	);
}
