import { useState } from "react";
import { useTranslation } from "react-i18next";

import { saveSettings, type LauncherSettings } from "../../../shared/api/settingsClient";
import type { RemoteConfiguration } from "@paranoia/contracts";
import { VERSION_KEY, VersionPicker } from "../VersionPicker";
import { Mascotte } from "../shell/Mascotte";
import { THEME_PREFERENCES, type ThemePreference } from "../../theme/season";

export const SETUP_KEY = "paranoia.setupDone";

export function setupDone(): boolean {
	try {
		return localStorage.getItem(SETUP_KEY) === "1";
	} catch {
		return true;
	}
}

const choice = (active: boolean) =>
	`rounded-xl px-4 py-2.5 text-sm font-black uppercase transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
		active ? "bg-white text-[#7a2bd9]" : "bg-white/15 text-white hover:bg-white/25"
	}`;

export function FirstRunSetup({
	settings,
	config,
	onDone,
}: {
	settings: LauncherSettings | null;
	config: RemoteConfiguration | null;
	onDone: () => void;
}) {
	const { t, i18n } = useTranslation();
	const [step, setStep] = useState(0);
	const [lang, setLang] = useState<"fr" | "en">(settings?.language ?? "fr");
	const [version, setVersion] = useState(
		() => config?.supportedMinecraftVersions.find((v) => config.clientModVersions?.includes(v)) ?? config?.supportedMinecraftVersions[0] ?? "",
	);
	const [theme, setTheme] = useState<ThemePreference>(settings?.theme ?? "auto");

	async function finish(chosen = version) {
		try {
			if (settings) await saveSettings({ ...settings, language: lang, theme });
		} catch {
		}
		if (chosen) localStorage.setItem(VERSION_KEY, chosen);
		localStorage.setItem(SETUP_KEY, "1");
		onDone();
	}

	return (
		<div className="fixed inset-0 z-50 grid place-items-center bg-ground p-8">
			<div
				key={step}
				className="enter-rise relative flex min-h-80 w-full max-w-lg flex-col items-start gap-4 overflow-hidden rounded-2xl bg-[#7a2bd9] p-8 pb-10 text-left text-white"
			>
				{step < 3 && <Mascotte className="bottom-0 -right-16 translate-y-[36%] aspect-square h-72" />}
				<span className="relative text-xs font-black uppercase opacity-70">{step + 1} / 4</span>
				<h1 className="relative m-0 text-3xl font-black uppercase">{t(`setup.title${step}`)}</h1>
				<p className="relative m-0 max-w-[16rem] text-sm">{t(`setup.desc${step}`)}</p>

				{step === 1 && (
					<div className="relative flex gap-2">
						{(["fr", "en"] as const).map((l) => (
							<button
								key={l}
								type="button"
								className={choice(lang === l)}
								aria-pressed={lang === l}
								onClick={() => {
									setLang(l);
									void i18n.changeLanguage(l);
								}}
							>
								{l === "fr" ? "Français" : "English"}
							</button>
						))}
					</div>
				)}

				{step === 2 && (
					<div className="relative flex flex-wrap gap-2">
						{THEME_PREFERENCES.map((p) => (
							<button key={p} type="button" className={choice(theme === p)} aria-pressed={theme === p} onClick={() => setTheme(p)}>
								{t(`setup.theme_${p}`)}
							</button>
						))}
					</div>
				)}

				{step === 3 && config && (
					<div className="relative w-full">
						<VersionPicker
							config={config}
							value={version}
							onChange={(v) => {
								setVersion(v);
								void finish(v); // choisir une version = « C'est parti »
							}}
						/>
					</div>
				)}

				<button
					type="button"
					onClick={() => (step < 3 ? setStep(step + 1) : void finish())}
					className="relative mt-auto rounded-xl bg-white px-6 py-3 text-sm font-black uppercase text-[#7a2bd9] transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
				>
					{step < 3 ? t("setup.next") : t("setup.finish")}
				</button>
			</div>
		</div>
	);
}
