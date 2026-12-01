/**
 * Composant racine du launcher : amorçage, connexion, navigation entre
 * écrans, lancement du jeu, mode Événement et fenêtres superposées.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { LauncherProfile } from "@paranoia/contracts";

import { UpdateModal } from "./components/UpdateModal";
import { AppOverlays } from "./components/AppOverlays";
import { Sidebar } from "./components/shell/Sidebar";
import { StatusBar } from "./components/shell/StatusBar";
import { TitleBar } from "./components/shell/TitleBar";
import { AccountsScreen } from "./components/screens/AccountsScreen";
import { CosmeticsScreen } from "./components/screens/CosmeticsScreen";
import { EventScreen } from "./components/screens/EventScreen";
import { HomeScreen } from "./components/screens/HomeScreen";
import { LogsScreen } from "./components/screens/LogsScreen";
import { ImportScreen } from "./components/screens/ImportScreen";
import { ModsScreen } from "./components/screens/ModsScreen";
import { ProfileScreen } from "./components/screens/ProfileScreen";
import { ProfilesScreen } from "./components/screens/ProfilesScreen";
import { SettingsScreen } from "./components/screens/SettingsScreen";
import { ShopScreen } from "./components/screens/ShopScreen";
import {
	BootstrapErrorScreen,
	LoadingScreen,
	LoginScreen,
} from "./components/screens/StatusScreens";
import type { CatalogKind } from "../shared/api/modsClient";
import type { Overlay, Screen } from "./navigation";
import { bandeauSaison } from "./theme/season";

import { useAppVersion } from "./hooks/useAppVersion";
import { useAuth } from "./hooks/useAuth";
import { useBootstrap } from "./hooks/useBootstrap";
import { useFileDrop } from "./hooks/useFileDrop";
import { useLaunch } from "./hooks/useLaunch";
import { useLobbyCape } from "./hooks/useLobbyCape";
import { useModCount } from "./hooks/useModCount";
import { useProfileCreation } from "./hooks/useProfileCreation";
import { useProfiles } from "./hooks/useProfiles";
import { useSettings } from "./hooks/useSettings";
import { useTheme } from "./hooks/useTheme";
import { useUpdater } from "./hooks/useUpdater";

export function App() {
	const { t } = useTranslation();

	const [error, setError] = useState<string | null>(null);
	const [screen, setScreen] = useState<Screen>("home");
	const [overlay, setOverlay] = useState<Overlay>("none");
	const [modsKind, setModsKind] = useState<CatalogKind>("mod");
	const [bugReportData, setBugReportData] = useState<
		{ category?: string | undefined; description?: string | undefined } | undefined
	>(undefined);
	const version = useAppVersion();
	const [eventMode, setEventMode] = useState(() => {
		try {
			return localStorage.getItem("paranoia.eventMode") === "1";
		} catch {
			return false;
		}
	});

	const {
		connected,
		restoringSession,
		account,
		accounts,
		connectingMicrosoft,
		connexionAutomatiqueAutorisee,
		devModeAvailable,
		handleMicrosoftConnect,
		handleLocalDevContinue,
		handleSwitchAccount,
		handleLogout,
		handleDeleteAccount,
	} = useAuth(setError);

	const {
		state: updateState,
		dismiss: dismissUpdate,
	} = useUpdater();

	const {
		profiles,
		selectedProfileId,
		setSelectedProfileId,
		refreshProfiles,
		handleDeleteProfile,
		handleFavoriteProfile,
	} = useProfiles(setError);

	const { loading, failed, config, news, retry } = useBootstrap({
		refreshProfiles,
		setError,
		fallbackError: t("app.error_load"),
	});

	const { settings, reload: reloadSettings } = useSettings();

	// Le thème avant tout le reste: il ne dépend que des réglages, et le reste
	// de l'application n'a pas à l'attendre. Tant que les réglages ne sont pas
	// lus, « auto » s'applique — c'est le défaut, et c'est ce que verra de toute
	// façon l'immense majorité des joueurs.
	const theme = useTheme(settings?.theme ?? "auto");
	const saison = bandeauSaison(theme);
	const { isDragging, isProcessing } = useFileDrop(refreshProfiles);

	const mainProfile =
		profiles.find((p) => p.id === selectedProfileId) ?? profiles[0] ?? null;

	const { installState, status, launch, cancel } = useLaunch({
		profile: mainProfile,
		account,
		setError,
	});

	const running = installState === "running";
	const modCount = useModCount(mainProfile, screen);
	const lobbyCape = useLobbyCape(screen === "cosmetics");

	const creation = useProfileCreation({
		config,
		profiles,
		refreshProfiles,
		setError,
		onInstalled: () => setOverlay("none"),
		fallbackError: t("wizard.install_fail"),
	});

	const event = config?.event ?? null;
	const eventOn = eventMode;
	function toggleEvent() {
		setEventMode((on) => {
			localStorage.setItem("paranoia.eventMode", on ? "0" : "1");
			return !on;
		});
	}

	function openCreation() {
		creation.start();
		setOverlay("create_profile");
	}

	function play(profile: LauncherProfile) {
		setOverlay("none");
		setScreen("home");
		void launch(profile);
	}

	if (failed && !config) {
		return <BootstrapErrorScreen error={error} onRetry={retry} />;
	}

	if (loading || restoringSession || !config) {
		return <LoadingScreen />;
	}

	if (!connected) {
		return (
			<LoginScreen
				account={account}
				accounts={accounts}
				connectingMicrosoft={connectingMicrosoft}
				connexionAutomatiqueAutorisee={connexionAutomatiqueAutorisee}
				devModeAvailable={devModeAvailable}
				onConnectMicrosoft={handleMicrosoftConnect}
				onLocalDevContinue={handleLocalDevContinue}
				onSwitchAccount={handleSwitchAccount}
				onLogout={handleLogout}
			/>
		);
	}

	return (
		<div className="flex h-dvh w-full flex-col overflow-hidden bg-ground">
			<TitleBar eventSwitch={{ on: eventOn, onToggle: toggleEvent }} />

			<div className="flex min-h-0 flex-1">
				{!eventOn && <Sidebar
					current={screen}
					onNavigate={setScreen}
					modCount={modCount}
					account={account}
					accounts={accounts}
					onSwitchAccount={handleSwitchAccount}
					onAddAccount={handleMicrosoftConnect}
				/>}

				<main key={eventOn ? "event" : "normal"} className={`flex min-w-0 flex-1 flex-col${eventOn ? "" : " enter-rise"}`}>
					{eventOn && (
						<EventScreen
							event={event}
							profiles={profiles}
							running={running}
							status={status}
							onRefresh={refreshProfiles}
							onPlay={play}
							onStop={() => void cancel()}
						/>
					)}
					{!eventOn && screen === "home" && (
						<HomeScreen
							profile={mainProfile}
							modCount={modCount}
							account={account}
							lobbyCape={lobbyCape}
							saison={saison}
							running={running}
							status={status}
							news={news}
							onPlay={() => mainProfile && play(mainProfile)}
							onStop={() => void cancel()}
							onGoVersions={() => setScreen("versions")}
							onGoCosmetics={() => setScreen("cosmetics")}
							onReportBug={(initialData) => {
								setBugReportData(initialData);
								setOverlay("report_bug");
							}}
						/>
					)}

					{!eventOn && screen === "versions" && (
						<ProfilesScreen
							profiles={profiles}
							activeId={mainProfile?.id ?? null}
							running={running}
							onOpen={(id) => {
								setSelectedProfileId(id);
								setScreen("profile");
							}}
							onPlay={play}
							onCreate={openCreation}
							onImport={() => setScreen("import")}
							onBrowseModpacks={() => {
								setModsKind("modpack");
								setScreen("mods");
							}}
						/>
					)}

					{!eventOn && screen === "profile" &&
						(mainProfile ? (
							<ProfileScreen
								profile={mainProfile}
								config={config}
								running={running}
								onBack={() => setScreen("versions")}
								onPlay={() => play(mainProfile)}
								onFavorite={() => void handleFavoriteProfile(mainProfile.id)}
								onDelete={() => handleDeleteProfile(mainProfile.id)}
								onRefresh={refreshProfiles}
								onBrowse={(kind) => {
									setModsKind(kind);
									setScreen("mods");
								}}
							/>
						) : (
							<ProfilesScreen
								profiles={profiles}
								activeId={null}
								running={running}
								onOpen={(id) => setSelectedProfileId(id)}
								onPlay={play}
								onCreate={openCreation}
								onImport={() => setScreen("import")}
								onBrowseModpacks={() => {
									setModsKind("modpack");
									setScreen("mods");
								}}
							/>
						))}

					{!eventOn && screen === "import" && (
						<ImportScreen
							onBack={() => setScreen("versions")}
							onRefresh={refreshProfiles}
							onOpenProfile={(profile) => {
								setSelectedProfileId(profile.id);
								setScreen("profile");
							}}
						/>
					)}

					{!eventOn && screen === "mods" && (
						<ModsScreen
							profiles={profiles}
							selectedProfileId={selectedProfileId}
							setSelectedProfileId={setSelectedProfileId}
							kind={modsKind}
							setKind={setModsKind}
							refreshProfiles={refreshProfiles}
							onOpenProfile={(id) => {
								setSelectedProfileId(id);
								setScreen("profile");
							}}
							onGoProfiles={() => setScreen("versions")}
							setError={setError}
						/>
					)}

					{!eventOn && screen === "cosmetics" && <CosmeticsScreen />}
					{!eventOn && screen === "shop" && <ShopScreen />}

					{!eventOn && screen === "accounts" && (
						<AccountsScreen
							account={account}
							accounts={accounts}
							connecting={connectingMicrosoft}
							onConnect={handleMicrosoftConnect}
							onSwitch={handleSwitchAccount}
							onDeleteAccount={handleDeleteAccount}
						/>
					)}

					{!eventOn && screen === "settings" && (
						<SettingsScreen
							error={error}
							setError={setError}
							refreshProfiles={refreshProfiles}
							onSaved={reloadSettings}
							onLogout={handleLogout}
						/>
					)}

					{!eventOn && screen === "logs" && <LogsScreen />}
				</main>
			</div>

			<StatusBar
				ramMaxMb={settings?.ramMaxMb ?? null}
				instanceCount={profiles.length}
				version={version}
			/>

			<UpdateModal
				state={updateState}
				onDismiss={dismissUpdate}
			/>

			<AppOverlays
				active={overlay}
				onClose={() => {
					setOverlay("none");
					setBugReportData(undefined);
				}}
				config={config}
				error={error}
				onClearError={() => setError(null)}
				connected={connected}
				mainProfile={mainProfile}
				running={running}
				creation={creation}
				isDragging={isDragging}
				isProcessing={isProcessing}
				account={account}
				ramMaxMb={settings?.ramMaxMb}
				launcherVersion={version}
				bugReportData={bugReportData}
			/>
		</div>
	);
}
