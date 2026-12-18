/**
 * Hook d'amorçage : attend le backend, charge la configuration distante,
 * les profils et les réglages avant d'afficher l'interface.
 */
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { NewsItem, RemoteConfiguration } from "@paranoia/contracts";

import { fetchRemoteConfiguration } from "../../shared/api/catalogClient";
import { fetchNews } from "../../shared/api/launcherInfoClient";
import { waitForApi } from "../../shared/api/http";

type UseBootstrapOptions = {
	refreshProfiles: () => Promise<unknown>;
	setError: (message: string | null) => void;
	fallbackError: string;
};

export function useBootstrap({
	refreshProfiles,
	setError,
	fallbackError,
}: UseBootstrapOptions) {
	const [loading, setLoading] = useState(true);
	const [failed, setFailed] = useState(false);
	const [attempt, setAttempt] = useState(0);
	const [config, setConfig] = useState<RemoteConfiguration | null>(null);
	const [news, setNews] = useState<NewsItem[]>([]);

	useEffect(() => {
		let cancelled = false;

		async function bootstrap() {
			setLoading(true);
			setError(null);
			setFailed(false);
			try {
				if (attempt > 0) await invoke("restart_backend").catch(console.warn);
				await waitForApi();
				const [remoteConfig, latestNews] = await Promise.all([
					fetchRemoteConfiguration(),
					fetchNews().catch(() => [] as NewsItem[]),
					refreshProfiles(),
				]);
				if (cancelled) return;
				setConfig(remoteConfig);
				setNews(latestNews);
			} catch (e) {
				if (cancelled) return;
				setError(e instanceof Error ? e.message : fallbackError);
				setFailed(true);
			} finally {
				if (!cancelled) setLoading(false);
			}
		}

		void bootstrap();
		return () => {
			cancelled = true;
		};
	}, [attempt]);

	return {
		loading,
		failed,
		config,
		news,
		retry: () => setAttempt((n) => n + 1),
	};
}
