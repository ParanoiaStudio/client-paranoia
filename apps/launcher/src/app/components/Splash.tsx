import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useTranslation } from "react-i18next";

type Step = { text: string; progress: number };

export function Splash() {
	const { t } = useTranslation();
	const [step, setStep] = useState<Step | null>(null);

	useEffect(() => {
		const off = listen<Step>("splash", (e) => setStep(e.payload));
		return () => void off.then((f) => f());
	}, []);

	return (
		<div data-tauri-drag-region className="flex h-screen flex-col items-center justify-center gap-10 bg-black text-white select-none">
			<img alt="" src="/assets/paranoia-emblem.png" className="pointer-events-none h-16 w-auto brightness-0 invert" />
			<div className="pointer-events-none flex w-[60%] max-w-[440px] flex-col gap-1.5">
				<span role="status" className="truncate text-sm text-neutral-400">
					{step?.text || t("splash.preparing")}
				</span>
				<div className="h-1.5 overflow-hidden rounded-[3px] bg-well">
					<div className="h-full bg-accent transition-[width] duration-500" style={{ width: `${step?.progress ?? 0}%` }} />
				</div>
			</div>
			<button
				type="button"
				onClick={() => void invoke("stop_all_games")}
				className="rounded-md px-4 py-2 text-sm text-neutral-400 hover:text-white focus-visible:outline-2 focus-visible:outline-accent"
			>
				{t("splash.cancel", "Annuler")}
			</button>
		</div>
	);
}
