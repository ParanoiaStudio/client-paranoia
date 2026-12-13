/**
 * Barre latérale de navigation (entrées principales et secondaires).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import type { MicrosoftAccount } from "@paranoia/contracts";

import { NAV_PARENT, PRIMARY_NAV, SECONDARY_NAV } from "../../navigation";
import { AccountIcon, AlertIcon, CheckIcon, ChevronLeftIcon, PlusIcon, SwitchIcon } from "../Icons";
import { ToileDAraignee } from "./SeasonDecor";
import type { NavItem, Screen } from "../../navigation";

type SidebarProps = {
	current: Screen;
	onNavigate: (screen: Screen) => void;
	modCount: number | null;
	account: MicrosoftAccount | null;
	accounts?: MicrosoftAccount[];
	onSwitchAccount?: (account: MicrosoftAccount) => void;
	onAddAccount?: () => void;
	onReportBug?: () => void;
};

const BUG_ITEM: NavItem = { screen: "home", icon: AlertIcon, label: "Signaler un bug" };

export function Sidebar({
	current,
	onNavigate,
	modCount,
	account,
	accounts = [],
	onSwitchAccount,
	onAddAccount,
	onReportBug,
}: SidebarProps) {
	const lit = NAV_PARENT[current] ?? current;
	const [menuOpen, setMenuOpen] = useState(false);
	const menuRef = useRef<HTMLDivElement>(null);
	const navRef = useRef<HTMLElement>(null);
	const premierRendu = useRef(true);
	const [collapsed, setCollapsed] = useState(() => localStorage.getItem("paranoia.sidebarRepliee") === "1");

	useLayoutEffect(() => {
		const instant = premierRendu.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		premierRendu.current = false;
		localStorage.setItem("paranoia.sidebarRepliee", collapsed ? "1" : "0");
		const tween = gsap.to(navRef.current, { width: collapsed ? 72 : 248, duration: instant ? 0 : 0.35, ease: "power3.inOut" });
		return () => void tween.kill();
	}, [collapsed]);

	useEffect(() => {
		if (!menuOpen) return;
		function handleClickOutside(e: MouseEvent) {
			if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
				setMenuOpen(false);
			}
		}
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") setMenuOpen(false);
		};
		document.addEventListener("mousedown", handleClickOutside);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", handleClickOutside);
			document.removeEventListener("keydown", onKey);
		};
	}, [menuOpen]);

	return (
		<nav
			ref={navRef}
			aria-label="Navigation principale"
			className="relative z-10 flex shrink-0 flex-col justify-between gap-4 border-r border-divider bg-ground px-3 py-5"
		>
			{/* Accrochée au coin, et dimensionnée pour tenir dans les 252 pixels de
			    la colonne: pas d'`overflow-hidden` sur la barre, qui rognerait le
			    menu des comptes quand il s'ouvre vers le haut. */}
			{!collapsed && <ToileDAraignee className="left-0 top-0 size-[140px] text-neutral-300" />}
			<div className="no-scrollbar flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
				<div className="mb-4 flex shrink-0 items-center gap-2 overflow-hidden">
					<span className="grid h-8 w-12 shrink-0 place-items-center rounded-full bg-accent">
						<img alt="" src="/assets/paranoia-emblem.png" className="h-5 w-auto brightness-0 invert" />
					</span>
					{!collapsed && <span className="font-display text-sm font-bold tracking-tight">PARANOIA</span>}
				</div>
				<button
					type="button"
					onClick={() => setCollapsed((v) => !v)}
					aria-expanded={!collapsed}
					aria-label={collapsed ? "Déplier le menu" : "Replier le menu"}
					title={collapsed ? "Déplier le menu" : "Replier le menu"}
					className="mb-2 grid h-8 w-12 shrink-0 place-items-center self-end rounded-md text-neutral-400 transition-colors hover:bg-well hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
				>
					<ChevronLeftIcon className={`size-3.5 transition-transform ${collapsed ? "rotate-180" : ""}`} />
				</button>
				{PRIMARY_NAV.map((item) => (
					<NavButton
						key={item.screen}
						item={item}
						active={lit === item.screen}
						collapsed={collapsed}
						onClick={() => onNavigate(item.screen)}
						{...(item.screen === "mods" && modCount !== null
							? { count: modCount }
							: {})}
					/>
				))}
			</div>

			<div className="flex shrink-0 flex-col gap-1.5">
				{SECONDARY_NAV.map((item) => (
					<NavButton
						key={item.screen}
						item={item}
						active={lit === item.screen}
						collapsed={collapsed}
						onClick={() => onNavigate(item.screen)}
					/>
				))}

				{onReportBug && (
					<NavButton item={BUG_ITEM} active={false} collapsed={collapsed} onClick={onReportBug} />
				)}

				<div ref={menuRef} className="relative">
					{menuOpen && (
						<div className="elev-md absolute bottom-full left-0 w-56 mb-2 flex flex-col gap-1 rounded-md border border-divider bg-surface p-1.5 shadow-2xl z-50 animate-in fade-in slide-in-from-bottom-2 duration-150">
							<div className="flex items-center justify-between px-2 py-1 text-xs text-neutral-400 font-semibold">
								<span>Comptes</span>
								{accounts.length > 1 && (
									<span className="text-[11px] text-neutral-500 font-normal">
										{accounts.length}
									</span>
								)}
							</div>
							<div className="flex flex-col gap-1 max-h-48 overflow-y-auto no-scrollbar">
								{accounts.map((acc) => {
									const isCurrent = acc.id === account?.id;
									return (
										<button
											key={acc.id}
											type="button"
											onClick={() => {
												if (!isCurrent && onSwitchAccount) {
													onSwitchAccount(acc);
												}
												setMenuOpen(false);
											}}
											className={`flex items-center gap-2 rounded-md p-1.5 text-left transition-colors ${
												isCurrent
													? "bg-accent/15 text-accent-200 border border-accent/30"
													: "hover:bg-neutral-800 text-neutral-200 border border-transparent"
											}`}
										>
											<span className="size-6 shrink-0 overflow-hidden rounded-sm bg-neutral-700">
												<img
													alt=""
													className="size-full"
													src={`https://minotar.net/helm/${acc.minecraftUsername}/48`}
												/>
											</span>
											<span className="flex-1 min-w-0 truncate text-xs font-medium">
												{acc.minecraftUsername}
											</span>
											{isCurrent && (
												<CheckIcon className="size-3.5 shrink-0 text-accent" />
											)}
										</button>
									);
								})}
							</div>
							<div className="my-1 border-t border-divider" />
							{onAddAccount && (
								<button
									type="button"
									onClick={() => {
										setMenuOpen(false);
										onAddAccount();
									}}
									className="flex items-center gap-2 rounded-md p-1.5 text-left text-xs font-medium text-neutral-300 hover:bg-neutral-800 hover:text-ink transition-colors"
								>
									<PlusIcon className="size-3.5 text-accent-300" />
									<span>Ajouter un compte</span>
								</button>
							)}
							<button
								type="button"
								onClick={() => {
									setMenuOpen(false);
									onNavigate("accounts");
								}}
								className="flex items-center gap-2 rounded-md p-1.5 text-left text-xs font-medium text-neutral-400 hover:bg-neutral-800 hover:text-ink transition-colors"
							>
								<AccountIcon className="size-3.5" />
								<span>Gérer les comptes</span>
							</button>
						</div>
					)}

					<button
						type="button"
						onClick={() => setMenuOpen((prev) => !prev)}
						aria-expanded={menuOpen}
						className="elev-sm flex w-full items-center gap-2 rounded-md bg-well p-[7px] text-left transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
					>
						<span className="size-[34px] shrink-0 overflow-hidden rounded-sm bg-gradient-to-br from-accent-700 to-accent-500">
							{account?.minecraftUsername && (
								<img
									alt=""
									className="size-full"
									src={`https://minotar.net/helm/${account.minecraftUsername}/68`}
								/>
							)}
						</span>
						<span className={collapsed ? "sr-only" : "flex min-w-0 flex-1 flex-col"}>
							<span className="truncate text-sm font-medium">
								{account?.minecraftUsername ?? "Hors ligne"}
							</span>
							<span className="truncate text-xs text-neutral-400">
								{account ? "Compte Microsoft" : "Aucun compte"}
							</span>
						</span>
						{!collapsed && <SwitchIcon className="size-3.5 shrink-0 text-neutral-400" />}
					</button>
				</div>
			</div>
		</nav>
	);
}

function NavButton({
	item,
	active,
	collapsed,
	count,
	onClick,
}: {
	item: NavItem;
	active: boolean;
	collapsed: boolean;
	count?: number;
	onClick: () => void;
}) {
	const Icon = item.icon;

	return (
		<button
			type="button"
			onClick={onClick}
			title={collapsed ? item.label : undefined}
			aria-current={active ? "page" : undefined}
			className={`relative flex shrink-0 items-center gap-3 overflow-hidden rounded-md px-3.5 py-2.5 text-left text-[15px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
				active ? "text-ink" : "text-neutral-200 hover:bg-well"
			}`}
		>
			{active && (
				<span aria-hidden className="nav-active pointer-events-none absolute inset-0 rounded-md" />
			)}
			<Icon
				className={`relative size-5 shrink-0 ${active ? "text-accent-300" : ""}`}
			/>
			<span className={collapsed ? "sr-only" : "relative flex-1 truncate"}>{item.label}</span>
			{item.upcoming && !collapsed && (
				<span className="relative shrink-0 rounded-sm border border-neutral-700 bg-neutral-800/30 px-1.5 py-px text-[10px] font-medium text-neutral-400" title="À venir">
					bientôt
				</span>
			)}
			{count !== undefined && !collapsed && (
				<span className="relative shrink-0 text-[12.5px] text-neutral-300">
					{count}
				</span>
			)}
		</button>
	);
}
