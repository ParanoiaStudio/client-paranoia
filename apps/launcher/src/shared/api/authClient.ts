/**
 * Client du backend pour l'authentification Microsoft et les comptes enregistrés.
 */
import {
  MicrosoftAuthUrlResponse,
  MicrosoftAuthCallbackRequest,
  MicrosoftAccount,
} from "@paranoia/contracts";
import { apiRequest, ErreurApi, waitForApi } from "./http";

export async function getMicrosoftAuthorizeUrl(
  redirectUri: string,
): Promise<MicrosoftAuthUrlResponse> {
  const query = new URLSearchParams({ redirectUri });
  return apiRequest<MicrosoftAuthUrlResponse>(
    `/v1/auth/microsoft/url?${query.toString()}`,
  );
}

export async function completeMicrosoftCallback(
  req: MicrosoftAuthCallbackRequest,
): Promise<MicrosoftAccount> {
  return apiRequest<MicrosoftAccount>("/v1/auth/microsoft/callback", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export type CodeConnexion = {
  userCode: string;
  deviceCode: string;
  verificationUri: string;
  interval: number;
  expiresIn: number;
};

export async function startDeviceLogin(): Promise<CodeConnexion> {
  return apiRequest<CodeConnexion>("/v1/auth/microsoft/device", { method: "POST" });
}

/** null tant que le code n'est pas validé. */
export async function pollDeviceLogin(deviceCode: string): Promise<MicrosoftAccount | null> {
  const res = await apiRequest<MicrosoftAccount | { pending: true }>("/v1/auth/microsoft/device/poll", {
    method: "POST",
    body: JSON.stringify({ deviceCode }),
  });
  return "pending" in res ? null : res;
}

export async function listSavedAccounts(): Promise<MicrosoftAccount[]> {
  return apiRequest<MicrosoftAccount[]>("/v1/auth/accounts");
}

export async function comptesEnregistres(
  attenteMaxMs?: number,
): Promise<MicrosoftAccount[]> {
  await waitForApi(attenteMaxMs);

  try {
    return await listSavedAccounts();
  } catch {
    await new Promise((resoudre) => setTimeout(resoudre, 500));
    return listSavedAccounts();
  }
}

export type Renouvellement =
  | { etat: "ok"; compte: MicrosoftAccount }
  | { etat: "reconnexion" }
  | { etat: "banni"; raison: string }
  | { etat: "reessayer"; raison: string };

export async function refreshAccount(
  accountId: string,
): Promise<Renouvellement> {
  try {
    const compte = await apiRequest<MicrosoftAccount>(
      `/v1/auth/accounts/${encodeURIComponent(accountId)}/refresh`,
      { method: "POST" },
    );
    return { etat: "ok", compte };
  } catch (err) {
    const status = err instanceof ErreurApi ? err.status : 0;
    if (status === 403) {
      return { etat: "banni", raison: err instanceof Error ? err.message : "" };
    }
    if (status === 401 || status === 404) {
      return { etat: "reconnexion" };
    }
    return {
      etat: "reessayer",
      raison: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function forgetAccount(accountId: string): Promise<void> {
  await apiRequest<void>(
    `/v1/auth/accounts/${encodeURIComponent(accountId)}`,
    { method: "DELETE" },
  );
}
