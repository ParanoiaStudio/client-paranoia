/**
 * Vérifie auprès de l'API si le compte ou la machine est banni avant le
 * lancement ; mémorise un bannissement permanent et calcule l'identifiant matériel (hwid).
 */
import { createHash } from "node:crypto";
import os from "node:os";
import { env } from "../../config/env.js";

const TIMEOUT_MS = 5000;

export function hwid(): string {
	const mac = Object.values(os.networkInterfaces())
		.flat()
		.find((i) => i && !i.internal && i.mac !== "00:00:00:00:00:00")?.mac ?? "";
	return createHash("sha256").update(`${os.platform()}|${os.hostname()}|${mac}`).digest("hex");
}

export let permanentBan: string | null = null;

export async function checkBan(
	account: { accessToken: string },
	url: string | undefined = env.BAN_API_URL,
): Promise<string | null> {
	if (!url) return null;
	try {
		const res = await fetch(url, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				accessToken: account.accessToken,
				hwid: hwid(),
			}),
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		const data: unknown = await res.json().catch(() => null);
		if (data && typeof data === "object" && (data as { banned?: unknown }).banned === true) {
			const { reason: raw, permanent } = data as { reason?: unknown; permanent?: unknown };
			const reason = typeof raw === "string" && raw.trim() ? raw.trim() : "Non spécifiée";
			if (permanent === true) permanentBan = reason;
			return reason;
		}
		if (!res.ok) console.warn(`[Launcher] API du site a renvoyé ${res.status} (jeton Minecraft refusé ?)`);
		return null;
	} catch (err) {
		console.warn("[Launcher] Impossible de joindre l'API du site, on autorise par précaution:", err);
		return null;
	}
}
