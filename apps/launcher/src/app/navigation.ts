/**
 * Écrans, fenêtres superposées et entrées de navigation de l'application.
 */
import {
	Home,
	Layers,
	Puzzle,
	Shirt,
	SlidersHorizontal,
	Store,
	Terminal,
	UserCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type Screen =
	| "home"
	| "versions"
	| "profile"
	| "import"
	| "mods"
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
	icon: LucideIcon;
	label: string;
	upcoming?: boolean;
};

export const PRIMARY_NAV: NavItem[] = [
	{ screen: "home", icon: Home, label: "Accueil" },
	{ screen: "versions", icon: Layers, label: "Profils" },
	{ screen: "mods", icon: Puzzle, label: "Mods" },
	{ screen: "cosmetics", icon: Shirt, label: "Cosmétiques", upcoming: true },
	{ screen: "shop", icon: Store, label: "Boutique", upcoming: true },
	{ screen: "accounts", icon: UserCircle, label: "Comptes" },
];

export const SECONDARY_NAV: NavItem[] = [
	{ screen: "settings", icon: SlidersHorizontal, label: "Paramètres" },
	{ screen: "logs", icon: Terminal, label: "Journaux" },
];
