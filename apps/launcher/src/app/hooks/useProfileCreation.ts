/**
 * Hook du formulaire de création d'instance : champs, import des touches,
 * installation et gestion des erreurs.
 */
import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { LauncherProfile, RemoteConfiguration } from "@paranoia/contracts";

import { createInstallationManifest } from "../../shared/api/catalogClient";
import { createProfile, importKeybinds } from "../../shared/api/profilesClient";
import type { DetectedProfile } from "../components/ProfileCreation";

type UseProfileCreationOptions = {
	config: RemoteConfiguration | null;
	profiles: LauncherProfile[];
	refreshProfiles: () => Promise<unknown>;
	setError: (message: string | null) => void;
	onInstalled: () => void;
	fallbackError: string;
};

export function useProfileCreation({
	config,
	profiles,
	refreshProfiles,
	setError,
	onInstalled,
	fallbackError,
}: UseProfileCreationOptions) {
	const [installing, setInstalling] = useState(false);
	const [isCreating, setIsCreating] = useState(false);
	const [minecraftVersion, setMinecraftVersion] = useState("1.21.1");
	const [profileType, setProfileType] = useState("pvp");
	const [graphicsMode, setGraphicsMode] = useState("performance");
	const [profileName, setProfileName] = useState("Mon profil");
	const [importSettings, setImportSettings] = useState(false);
	const [keybindSource, setKeybindSource] = useState("auto");
	const [detectedProfiles, setDetectedProfiles] = useState<DetectedProfile[]>(
		[],
	);
	const [detectionDone, setDetectionDone] = useState(false);

	useEffect(() => {
		if (!config) return;
		const saved = localStorage.getItem("paranoia.versionPreferee");
		// Sans choix enregistré : la plus récente qui a le client Paranoia, pas la plus récente tout court.
		const version =
			saved && config.supportedMinecraftVersions.includes(saved)
				? saved
				: (config.supportedMinecraftVersions.find((v) => config.clientModVersions?.includes(v)) ?? config.supportedMinecraftVersions[0]);
		if (version) setMinecraftVersion(version);
		const type = config.profileTypes[0];
		if (type) setProfileType(type.id);
		const graphics = config.graphicsModes[0];
		if (graphics) setGraphicsMode(graphics.id);
	}, [config]);

	useEffect(() => {
		if (!importSettings || detectedProfiles.length > 0) return;
		invoke<DetectedProfile[]>("get_detected_profiles")
			.then(setDetectedProfiles)
			.catch((err: unknown) =>
				console.error("Erreur de detection des profils :", err),
			)
			.finally(() => setDetectionDone(true));
	}, [importSettings, detectedProfiles.length]);

	const selectedType = useMemo(
		() => config?.profileTypes.find((x) => x.id === profileType),
		[config, profileType],
	);
	const selectedGraphics = useMemo(
		() => config?.graphicsModes.find((x) => x.id === graphicsMode),
		[config, graphicsMode],
	);

	// "p:<id>" = une instance de l'appli (touches copiées après création) ; sinon un launcher détecté.
	const ownSourceId = importSettings && keybindSource.startsWith("p:") ? keybindSource.slice(2) : null;

	function optionsTxtPath(): string | undefined {
		if (!importSettings || ownSourceId) return undefined;
		if (keybindSource === "auto") return detectedProfiles[0]?.options_path;
		return detectedProfiles.find((p) => p.id === keybindSource)?.options_path;
	}

	async function install() {
		if (installing || !profileName.trim()) return;
		try {
			setError(null);
			setInstalling(true);
			await createInstallationManifest({
				minecraftVersion,
				profileTypeId: profileType,
				graphicsModeId: graphicsMode,
				locale: "fr-FR",
			});
			const created = await createProfile({
				name: profileName.trim(),
				minecraftVersion,
				profileTypeId: profileType,
				graphicsModeId: graphicsMode,
				ramMb: 0,
				optionsTxtPath: optionsTxtPath(),
			});
			// L'instance existe deja : un echec d'import des touches ne doit pas faire croire que la creation a echoue.
			let keybindError: string | null = null;
			if (ownSourceId) {
				await importKeybinds(created.id, { sourceProfileId: ownSourceId }).catch((e: unknown) => {
					keybindError = e instanceof Error ? e.message : "Import des touches impossible";
				});
			}
			await refreshProfiles();
			setIsCreating(false);
			setInstalling(false);
			onInstalled();
			if (keybindError) setError(`Instance créée, mais touches non importées : ${keybindError}`);
		} catch (e) {
			setInstalling(false);
			setError(e instanceof Error ? e.message : fallbackError);
		}
	}

	function start() {
		setInstalling(false);
		setError(null);
		setIsCreating(true);
	}

	return {
		installing,
		isCreating,
		setIsCreating,
		start,
		minecraftVersion,
		setMinecraftVersion,
		profileType,
		setProfileType,
		graphicsMode,
		setGraphicsMode,
		profileName,
		setProfileName,
		importSettings,
		setImportSettings,
		keybindSource,
		setKeybindSource,
		detectedProfiles,
		detectionDone,
		ownProfiles: profiles,
		selectedType,
		selectedGraphics,
		install,
	};
}
