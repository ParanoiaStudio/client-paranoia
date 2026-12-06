/**
 * Client du backend pour ParanoiaMod : modules d'une instance et préréglages.
 */
import { apiRequest } from "./http";

export type ModuleCategory = { id: string; label: string };
export type ParanoiaModule = {
	id: string;
	name: string;
	category: string;
	group: string;
	groupOrder: number;
	enabledByDefault: boolean;
	hud: boolean;
	conflict?: string;
	enabled: boolean;
};
export type InstanceModules =
	| { available: false; reason: "never_launched" }
	| { available: true; modVersion: string; categories: ModuleCategory[]; modules: ParanoiaModule[] };
export type ModulePreset = { id: string; name: string; enabled: string[]; createdAt: string };

export const getParanoiaMod = () => apiRequest<{ version: string | null; minecraftVersions: string[] }>("/v1/paranoia-mod");

export const getInstanceModules = (profileId: string) =>
	apiRequest<InstanceModules>(`/v1/paranoia-mod/instances/${encodeURIComponent(profileId)}/modules`);

export const setInstanceModules = (profileId: string, changes: Record<string, boolean>) =>
	apiRequest<InstanceModules>(`/v1/paranoia-mod/instances/${encodeURIComponent(profileId)}/modules`, {
		method: "PATCH",
		body: JSON.stringify({ changes }),
	});

export const getModulePresets = () => apiRequest<ModulePreset[]>("/v1/paranoia-mod/presets");

export const saveModulePreset = (profileId: string, name: string) =>
	apiRequest<ModulePreset>("/v1/paranoia-mod/presets", { method: "POST", body: JSON.stringify({ profileId, name }) });

export const deleteModulePreset = (id: string) =>
	apiRequest<{ status: string }>(`/v1/paranoia-mod/presets/${encodeURIComponent(id)}`, { method: "DELETE" });

export const applyModulePreset = (profileId: string, presetId: string) =>
	apiRequest<InstanceModules>(
		`/v1/paranoia-mod/instances/${encodeURIComponent(profileId)}/presets/${encodeURIComponent(presetId)}/apply`,
		{ method: "POST" },
	);
