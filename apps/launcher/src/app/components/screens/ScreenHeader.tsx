/**
 * En-tête commun des écrans : titre, sous-titre et zone d'actions.
 */
export function ScreenHeader({
	title,
	subtitle,
	children,
}: {
	title: string;
	subtitle: string;
	children?: React.ReactNode;
}) {
	return (
		<header className="flex flex-wrap items-end justify-between gap-4">
			<div className="flex flex-col gap-1.5">
				<h1 className="m-0 text-[26px] font-medium tracking-[-0.01em]">
					{title}
				</h1>
				<p className="m-0 text-sm text-neutral-300">{subtitle}</p>
			</div>
			{children}
		</header>
	);
}
