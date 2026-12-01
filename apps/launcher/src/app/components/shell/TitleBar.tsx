/**
 * Barre de titre personnalisée : boutons de fenêtre et interrupteur du mode Événement.
 */
import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";

import { useAppVersion } from "../../hooks/useAppVersion";

type EventSwitchProps = {
	on: boolean;
	onToggle: () => void;
};

export function TitleBar({ eventSwitch }: { eventSwitch?: EventSwitchProps }) {
	const version = useAppVersion();
	const [maximized, setMaximized] = useState(false);

	useEffect(() => {
		const window = getCurrentWindow();
		let cancelled = false;

		const sync = () => {
			void window
				.isMaximized()
				.then((value) => {
					if (!cancelled) setMaximized(value);
				})
				.catch(() => {
				});
		};

		sync();
		const unlisten = window.onResized(sync);
		return () => {
			cancelled = true;
			void unlisten.then((stop) => stop()).catch(() => {});
		};
	}, []);

	return (
		<div
			data-tauri-drag-region
			className="flex h-12 shrink-0 items-center justify-between border-b border-divider bg-gradient-to-b from-surface to-ground px-3"
		>
			<div
				data-tauri-drag-region
				className="flex min-w-0 items-center gap-3"
			>
				<img
					alt="Paranoia Client"
					className="h-[22px] w-auto shrink-0"
					draggable={false}
					src="/assets/paranoia-wordmark.png"
				/>
				<span className="truncate text-xs uppercase tracking-[0.08em] text-neutral-300">
					launcher {version}
				</span>
			</div>

			<div className="flex shrink-0 items-center gap-1.5 text-neutral-300">
				{eventSwitch && (
					<button
						type="button"
						role="switch"
						aria-checked={eventSwitch.on}
						onClick={eventSwitch.onToggle}
						title="Mode événement"
						className="mr-2 flex items-center gap-2 text-xs uppercase tracking-[0.08em] transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
					>
						Événement
						<span className={`flex h-[18px] w-8 items-center rounded-full p-0.5 transition-colors duration-200 ${eventSwitch.on ? "bg-accent-600" : "bg-well"}`}>
							<span className={`size-3.5 rounded-full bg-ink transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${eventSwitch.on ? "translate-x-3.5" : ""}`} />
						</span>
					</button>
				)}
				<WindowButton
					label="Réduire"
					onClick={() => void getCurrentWindow().minimize()}
				>
					<Minus className="size-[15px]" />
				</WindowButton>
				<WindowButton
					label={maximized ? "Restaurer" : "Agrandir"}
					onClick={() => void getCurrentWindow().toggleMaximize()}
				>
					{maximized ? (
						<Copy className="size-[13px]" />
					) : (
						<Square className="size-[13px]" />
					)}
				</WindowButton>
				<WindowButton
					label="Fermer"
					danger
					onClick={() => void getCurrentWindow().close()}
				>
					<X className="size-[15px]" />
				</WindowButton>
			</div>
		</div>
	);
}

function WindowButton({
	label,
	danger,
	onClick,
	children,
}: {
	label: string;
	danger?: boolean;
	onClick: () => void;
	children: React.ReactNode;
}) {
	return (
		<button
			aria-label={label}
			title={label}
			type="button"
			onClick={onClick}
			className={`grid size-7 place-items-center rounded-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
				danger
					? "hover:bg-accent-800 hover:text-accent-100"
					: "hover:bg-well hover:text-ink"
			}`}
		>
			{children}
		</button>
	);
}
