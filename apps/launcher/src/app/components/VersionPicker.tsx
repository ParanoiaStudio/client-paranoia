import { useEffect, useState } from "react";
import type { RemoteConfiguration } from "@paranoia/contracts";

export const VERSION_KEY = "paranoia.versionPreferee";

const MOJANG = "https://launchercontent.mojang.com";
let images: Promise<Record<string, string>> | null = null;

function mojangImages() {
	images ??= fetch(`${MOJANG}/v2/javaPatchNotes.json`)
		.then((r) => r.json())
		.then((d: { entries: { version: string; image?: { url: string } }[] }) =>
			Object.fromEntries(d.entries.filter((e) => e.image).map((e) => [e.version, MOJANG + e.image!.url])),
		)
		.catch(() => ({}));
	return images;
}

const SNAPSHOT = "Snapshot";
const groupOf = (v: string, snapshot?: string) => (v === snapshot ? SNAPSHOT : v.split(".").slice(0, 2).join("."));

function Card({ label, imageOf, tag, active, onPick }: { label: string; imageOf: string[]; tag?: string | undefined; active: boolean; onPick: () => void }) {
	const [src, setSrc] = useState<string | null>(null);
	const key = imageOf.join();
	useEffect(() => {
		let on = true;
		void mojangImages().then((m) => {
			const found = imageOf.find((v) => m[v]);
			if (on) setSrc(found ? m[found]! : null);
		});
		return () => {
			on = false;
		};
	}, [key]);
	return (
		<button
			type="button"
			onClick={onPick}
			aria-pressed={active}
			className={`relative aspect-[4/3] overflow-hidden rounded-xl bg-gradient-to-br from-[#7a2bd9] to-[#4a1a8c] text-left text-white transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
				active ? "ring-4 ring-accent" : "opacity-80 hover:opacity-100"
			}`}
		>
			{src && <img src={src} alt="" className="absolute inset-0 size-full object-cover" />}
			<span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2 pt-6">
				<span className="block text-base font-black">{label}</span>
				{tag && <span className="block text-[10px] font-bold uppercase opacity-80">{tag}</span>}
			</span>
		</button>
	);
}

export function VersionPicker({
	config,
	value,
	onChange,
}: {
	config: RemoteConfiguration | null;
	value: string;
	onChange: (v: string) => void;
}) {
	const [open, setOpen] = useState<string | null>(null);
	const snapshot = config?.latestSnapshot;
	const all = [...(config?.supportedMinecraftVersions ?? []), ...(snapshot ? [snapshot] : [])];
	const groups = new Map<string, string[]>();
	for (const v of all) groups.set(groupOf(v, snapshot), [...(groups.get(groupOf(v, snapshot)) ?? []), v]);

	const tagOf = (v: string) => (v === snapshot ? SNAPSHOT : config?.clientModVersions?.includes(v) ? "Client Paranoia" : undefined);
	const inOpen = open ? groups.get(open) : null;

	if (open && inOpen) {
		return (
			<div className="flex flex-col gap-2">
				<button type="button" onClick={() => setOpen(null)} className="self-start text-xs font-black uppercase opacity-80 hover:opacity-100">
					← {open}
				</button>
				<div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
					{inOpen.map((v) => (
						<Card key={v} label={v} imageOf={[v]} tag={tagOf(v)} active={v === value} onPick={() => onChange(v)} />
					))}
				</div>
			</div>
		);
	}

	return (
		<div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
			{[...groups].map(([g, vs]) => (
				<Card
					key={g}
					label={g}
					imageOf={[g, ...vs]}
					tag={vs.length > 1 ? `${vs.length} versions` : tagOf(vs[0]!)}
					active={vs.includes(value)}
					onPick={() => (vs.length > 1 ? setOpen(g) : onChange(vs[0]!))}
				/>
			))}
		</div>
	);
}
