/**
 * Écrans, fenêtres superposées et entrées de navigation de l'application.
 */
import {
	AccountIcon,
	HomeIcon,
	LogsIcon,
	ModsIcon,
	ModulesIcon,
	ProfilesIcon,
	SettingsIcon,
	ShirtIcon,
	ShopIcon,
} from "./components/Icons";
import type { Icon } from "./components/Icons";

export type Screen =
	| "home"
	| "versions"
	| "profile"
	| "import"
	| "mods"
	| "modules"
	| "cosmetics"
	| "shop"
	| "accounts"
	| "settings"
	| "logs";

export type Overlay = "none" | "create_profile" | "report_bug";

export const NAV_PARENT: Partial<Record<Screen, Screen>> = {
	profile: "versions",
	import: "versions",
};

export type NavItem = {
	screen: Screen;
	icon: Icon;
	label: string;
	upcoming?: boolean;
};

export const PRIMARY_NAV: NavItem[] = [
	{ screen: "home", icon: HomeIcon, label: "Accueil" },
	{ screen: "versions", icon: ProfilesIcon, label: "Profils" },
	{ screen: "modules", icon: ModulesIcon, label: "Modules" },
	{ screen: "mods", icon: ModsIcon, label: "Mods" },
	{ screen: "cosmetics", icon: ShirtIcon, label: "Cosmétiques", upcoming: true },
	{ screen: "shop", icon: ShopIcon, label: "Boutique", upcoming: true },
	{ screen: "accounts", icon: AccountIcon, label: "Comptes" },
];

export const SECONDARY_NAV: NavItem[] = [
	{ screen: "settings", icon: SettingsIcon, label: "Paramètres" },
	{ screen: "logs", icon: LogsIcon, label: "Journaux" },
];
