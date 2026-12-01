/**
 * Hook : version du launcher lue depuis Tauri.
 */
import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";

export function useAppVersion(): string {
	const [version, setVersion] = useState("dev");

	useEffect(() => {
		getVersion()
			.then(setVersion)
			.catch(() => {
			});
	}, []);

	return version;
}
