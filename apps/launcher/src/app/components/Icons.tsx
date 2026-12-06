/**
 * Les icônes de l'interface : Phosphor en version pleine.
 */
import { createElement } from "react";
import type { ComponentType } from "react";
import * as P from "@phosphor-icons/react";
import type { Icon as PhosphorIcon, IconWeight } from "@phosphor-icons/react";

export type Icon = ComponentType<{ className?: string }>;

function icone(composant: PhosphorIcon, weight: IconWeight = "fill"): Icon {
	return function ParanoiaIcon({ className }) {
		return createElement(composant, { weight, "aria-hidden": true, ...(className ? { className } : {}) });
	};
}

export const HomeIcon = icone(P.HouseIcon);
export const ProfilesIcon = icone(P.StackIcon);
export const ModsIcon = icone(P.PuzzlePieceIcon);
export const ModulesIcon = icone(P.SlidersHorizontalIcon);
export const SearchIcon = icone(P.MagnifyingGlassIcon, "bold");
export const ShirtIcon = icone(P.TShirtIcon);
export const ShopIcon = icone(P.StorefrontIcon);
export const AccountIcon = icone(P.UserCircleIcon);
export const SettingsIcon = icone(P.GearSixIcon);
export const LogsIcon = icone(P.TerminalWindowIcon);
export const PlayIcon = icone(P.PlayIcon);
export const BugIcon = icone(P.BugBeetleIcon);
export const AlertIcon = icone(P.WarningIcon);
export const ArrowIcon = icone(P.ArrowUpRightIcon, "bold");
export const CloseIcon = icone(P.XIcon, "bold");
export const ChevronDownIcon = icone(P.CaretDownIcon, "bold");
export const ChevronLeftIcon = icone(P.CaretLeftIcon, "bold");
export const CheckIcon = icone(P.CheckIcon, "bold");
export const PlusIcon = icone(P.PlusIcon, "bold");
export const SwitchIcon = icone(P.CaretUpDownIcon, "bold");
export const ExpandIcon = icone(P.CornersOutIcon, "bold");
export const MinimizeIcon = icone(P.MinusIcon, "bold");
export const MaximizeIcon = icone(P.SquareIcon, "bold");
export const RestoreIcon = icone(P.CopyIcon, "bold");
