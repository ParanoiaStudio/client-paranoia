/**
 * Formulaire de création d'instance (une seule vue) : nom, version, import
 * des touches, type de profil et mode graphique.
 */
import { CircleNotchIcon as Loader2 } from "@phosphor-icons/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { VersionPicker } from "./VersionPicker";
import type {
	GraphicsModeDefinition,
	LauncherProfile,
	ProfileTypeDefinition,
	RemoteConfiguration,
} from "@paranoia/contracts";

export type DetectedProfile = {
	id: string;
	label: string;
	options_path: string;
	launcher: string;
};

type ProfileCreationProps = {
	installing: boolean;
	connected: boolean;
	error: string | null;
	profileName: string;
	setProfileName: (name: string) => void;
	minecraftVersion: string;
	setMinecraftVersion: (v: string) => void;
	config: RemoteConfiguration | null;
	importSettings: boolean;
	setImportSettings: (v: boolean) => void;
	keybindSource: string;
	setKeybindSource: (v: string) => void;
	detectedProfiles: DetectedProfile[];
	detectionDone: boolean;
	ownProfiles: LauncherProfile[];
	profileType: string;
	setProfileType: (t: string) => void;
	graphicsMode: string;
	setGraphicsMode: (g: string) => void;
	selectedType: ProfileTypeDefinition | undefined;
	selectedGraphics: GraphicsModeDefinition | undefined;
	handleInstall: () => void;
};

const EASE = "ease-[cubic-bezier(0.23,1,0.32,1)]";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const select = `w-full appearance-none rounded-md border border-divider bg-ground px-3 py-2.5 font-bold text-ink ${focus}`;

const STEPS = ["Nom", "Style de jeu", "Version", "Options"];

function Label({ children }: { children: React.ReactNode }) {
	return <div className="mb-2 text-sm font-bold text-neutral-400">{children}</div>;
}

export function ProfileCreation({
	installing,
	connected,
	error,
	profileName,
	setProfileName,
	minecraftVersion,
	setMinecraftVersion,
	config,
	importSettings,
	setImportSettings,
	keybindSource,
	setKeybindSource,
	detectedProfiles,
	detectionDone,
	ownProfiles,
	profileType,
	setProfileType,
	graphicsMode,
	setGraphicsMode,
	selectedType,
	selectedGraphics,
	handleInstall,
}: ProfileCreationProps) {
	const { t } = useTranslation();
	const [step, setStep] = useState(0);
	const last = step === STEPS.length - 1;
	const canNext = step !== 0 || profileName.trim().length > 0;
	const canCreate = connected && profileName.trim().length > 0 && !installing;
	const noClientMod =
		!!config?.clientModVersions?.length && !config.clientModVersions.includes(minecraftVersion);


	return (
		<form
			className="flex min-h-0 flex-col"
			onSubmit={(e) => {
				e.preventDefault();
				if (!last) {
					if (canNext) setStep(step + 1);
				} else if (canCreate) handleInstall();
			}}
		>
			<fieldset disabled={installing} className="flex h-[min(28rem,calc(90vh-11rem))] min-h-0 flex-col gap-4 p-6">
				<p className="m-0 text-xs font-black uppercase text-neutral-400">
					{step + 1} / {STEPS.length} · {STEPS[step]}
				</p>
				<div key={step} className="enter-rise min-h-0 flex-1 space-y-6 overflow-y-auto">
					{step === 0 && (
					<div>
						<label htmlFor="profile-name" className="sr-only">
							{t("wizard.name_label")}
						</label>
						<input
							id="profile-name"
							type="text"
							value={profileName}
							maxLength={48}
							autoFocus
							onChange={(e) => setProfileName(e.target.value)}
							placeholder={t("wizard.name_placeholder")}
							className={`w-full border-0 border-b-2 border-divider bg-transparent pb-2 text-3xl font-black text-ink placeholder:text-neutral-500 transition-colors duration-150 focus:border-accent ${focus}`}
						/>
					</div>
					)}

					{step === 1 && (
						<>
					<div>
						<Label>{t("wizard.step3")}</Label>
						<div role="radiogroup" className="divide-y divide-divider overflow-hidden rounded-md border border-divider">
							{config?.profileTypes.map((p) => {
								const on = profileType === p.id;
								return (
									<button
										key={p.id}
										type="button"
										role="radio"
										aria-checked={on}
										onClick={() => setProfileType(p.id)}
										className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors duration-150 ${focus} ${
											on ? "bg-accent/15" : "bg-ground hover:bg-well"
										}`}
									>
										<span
											className={`mt-1 size-3.5 shrink-0 rounded-full border-2 transition-colors duration-150 ${
												on ? "border-accent bg-accent" : "border-neutral-600"
											}`}
										/>
										<span>
											<span className="block font-black text-ink">{p.label}</span>
											<span className="text-sm text-neutral-400">{p.description}</span>
										</span>
									</button>
								);
							})}
						</div>
					</div>
					<div>
						<Label>{t("wizard.step4")}</Label>
						<div role="radiogroup" className="flex rounded-md border border-divider bg-ground p-1">
							{config?.graphicsModes.map((g) => (
								<button
									key={g.id}
									type="button"
									role="radio"
									aria-checked={graphicsMode === g.id}
									onClick={() => setGraphicsMode(g.id)}
									className={`flex-1 rounded px-3 py-2 text-sm font-black transition-[background-color,color,transform] duration-150 ${EASE} active:scale-[0.97] ${focus} ${
										graphicsMode === g.id ? "bg-accent text-on-accent" : "text-neutral-400 hover:text-ink"
									}`}
								>
									{g.label}
								</button>
							))}
						</div>
						{selectedGraphics && <p className="mt-2 text-sm text-neutral-400">{selectedGraphics.description}</p>}
					</div>
						</>
					)}

					{step === 2 && (
					<div>
						<VersionPicker
							config={config}
							value={minecraftVersion}
							onChange={(v) => {
								setMinecraftVersion(v);
								setStep(3); // choisir une version = « Suivant »
							}}
						/>
					</div>
					)}

					{step === 3 && (
					<div>
						<label className="flex cursor-pointer items-start gap-3">
							<input
								type="checkbox"
								className={`mt-1 size-4 accent-accent ${focus}`}
								checked={importSettings}
								onChange={(e) => setImportSettings(e.target.checked)}
							/>
							<span>
								<span className="block font-bold text-ink">{t("wizard.import_settings")}</span>
								<span className="text-xs text-neutral-400">{t("wizard.import_settings_desc")}</span>
							</span>
						</label>
						{importSettings && (
							<select
								value={keybindSource}
								onChange={(e) => setKeybindSource(e.target.value)}
								className={`${select} mt-3`}
								aria-label={t("wizard.which_profile")}
							>
								{ownProfiles.length > 0 && (
									<optgroup label="Mes instances">
										{ownProfiles.map((p) => (
											<option key={p.id} value={`p:${p.id}`}>
												{p.name}
											</option>
										))}
									</optgroup>
								)}
								<option value="auto">{t("wizard.auto")}</option>
								<optgroup label={t("wizard.detected")}>
									{detectedProfiles.length === 0 && <option disabled>{detectionDone ? "Aucun autre launcher détecté" : t("wizard.searching")}</option>}
									{detectedProfiles.map((p) => (
										<option key={p.id} value={p.id}>
											{p.label}
										</option>
									))}
								</optgroup>
							</select>
						)}
					</div>
					)}
					{step >= 2 && (
						<div>
						{noClientMod && (
							<p className="mt-2 text-xs text-warning/90">
								Pas de client Paranoia pour cette version : l'instance se lancera en Minecraft normal.
							</p>
						)}
						{config?.latestSnapshot === minecraftVersion && (
							<p className="mt-2 text-xs text-warning/90">
								Version de test de Mojang. Fabric et les mods d'optimisation manquent parfois, et un monde
								ouvert dans une snapshot ne se rouvre pas toujours avant. À réserver à un profil dédié.
							</p>
						)}
						</div>
					)}
				</div>
			</fieldset>

			<div className="border-t border-divider bg-surface px-6 py-3">
				{error && (
					<p role="alert" className="mb-3 rounded-md border border-red-500 bg-danger/10 px-3 py-2 text-sm font-bold text-danger">
						{error}
					</p>
				)}
				{!connected && (
					<p className="mb-3 text-sm font-bold text-warning">{t("wizard.step1_error")}</p>
				)}
				<div className="flex items-center justify-between gap-4">
					<button
						type="button"
						onClick={() => setStep(step - 1)}
						disabled={step === 0 || installing}
						className={`rounded-md px-4 py-2.5 font-black text-neutral-400 transition-colors hover:text-ink disabled:invisible ${focus}`}
					>
						Retour
					</button>
					<p className="min-w-0 truncate text-sm text-neutral-400">
						{minecraftVersion} · <span className="font-bold text-ink">{selectedType?.label}</span> ·{" "}
						{selectedGraphics?.label}
					</p>
					<button
						type="submit"
						disabled={last ? !canCreate : !canNext}
						className={`inline-flex shrink-0 items-center gap-2 rounded-md bg-accent px-6 py-2.5 font-black text-ground transition-[opacity,transform] duration-150 ${EASE} active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 ${focus}`}
					>
						{installing && <Loader2 className="size-4 animate-spin" aria-hidden />}
						{last ? (installing ? t("wizard.preparing") : t("wizard.forge")) : "Suivant"}
					</button>
				</div>
			</div>
		</form>
	);
}
