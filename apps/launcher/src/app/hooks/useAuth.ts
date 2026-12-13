/**
 * Hook d'authentification : comptes enregistrés, connexion Microsoft,
 * renouvellement avec patience, vérification de bannissement et déconnexion.
 */
import { useState, useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { selfDestructIfPermaBanned } from "./useLaunch";
import { useTranslation } from "react-i18next";
import type { MicrosoftAccount } from "@paranoia/contracts";
import {
  getMicrosoftAuthorizeUrl,
  completeMicrosoftCallback,
  comptesEnregistres,
  listSavedAccounts,
  refreshAccount,
  forgetAccount,
  type Renouvellement,
} from "../../shared/api/authClient";
import { choisitCompteActif, compteActif } from "../../shared/api/compteActif";
import { ErreurApi } from "../../shared/api/http";
import { fetchSettings } from "../../shared/api/settingsClient";

const REDIRECT_URI = "https://login.live.com/oauth20_desktop.srf";

function surWindows(): boolean {
  return navigator.userAgent.toLowerCase().includes("windows");
}

async function renouvelleAvecPatience(
  accountId: string,
  annule: () => boolean,
): Promise<Renouvellement> {
  let dernier: Renouvellement = { etat: "reessayer", raison: "jamais tente" };

  for (let essai = 1; essai <= 3; essai++) {
    dernier = await refreshAccount(accountId);
    if (dernier.etat !== "reessayer" || annule()) {
      return dernier;
    }
    if (essai < 3) {
      await new Promise((resoudre) => setTimeout(resoudre, essai * 2000));
    }
  }

  return dernier;
}

export function useAuth(setError: (err: string | null) => void) {
  const { t } = useTranslation();
  const [connected, setConnected] = useState(false);
  const [account, setAccount] = useState<MicrosoftAccount | null>(null);
  const [accounts, setAccounts] = useState<MicrosoftAccount[]>([]);
  const [connectingMicrosoft, setConnectingMicrosoft] = useState(false);
  const [restoringSession, setRestoringSession] = useState(true);
  const [magasinLu, setMagasinLu] = useState(false);
  const [deconnexionVolontaire, setDeconnexionVolontaire] = useState(false);
  const fenetreConnexion = useRef<string | null>(null);
  const codeRecu = useRef(false);
  const dernierChoix = useRef("");


  useEffect(() => {
    let cancelled = false;

    async function restore() {
      try {
        const saved = await comptesEnregistres();
        if (cancelled) {
          return;
        }

        setMagasinLu(true);
        if (saved.length === 0) {
          return;
        }

        setAccounts(saved);

        // Réglage illisible : on garde le défaut, la connexion automatique.
        const settings = await fetchSettings().catch(() => null);
        if (cancelled || settings?.autoConnect === false) {
          return;
        }

        const savedActiveId = await compteActif();
        const activeTarget = saved.find((a) => a.id === savedActiveId) ?? saved[0];
        if (!activeTarget) {
          return;
        }

        const resultat = await renouvelleAvecPatience(activeTarget.id, () => cancelled);
        if (cancelled) {
          return;
        }

        if (resultat.etat === "ok") {
          const usable = resultat.compte;
          setAccount(usable);
          choisitCompteActif(usable.id);
          setAccounts((prev) =>
            prev.map((a) => (a.id === usable.id ? usable : a)),
          );
          setConnected(true);
        } else if (resultat.etat === "banni") {
          setError(resultat.raison);
          void selfDestructIfPermaBanned(setError);
        } else if (resultat.etat === "reconnexion") {
          setAccounts((prev) => prev.filter((a) => a.id !== activeTarget.id));
          choisitCompteActif(null);
          setError(t("topbar.session_expired", { name: activeTarget.minecraftUsername }));
        } else {
          setAccount(activeTarget);
          setConnected(true);
          console.warn("[auth] session non renouvelee:", resultat.raison);
        }
      } catch (err) {
        console.warn(
          "[auth] comptes enregistres illisibles:",
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        if (!cancelled) {
          setRestoringSession(false);
        }
      }
    }

    restore();
    return () => {
      cancelled = true;
    };
  }, []);


  /** Le compte qui vient de se connecter devient le compte actif. */
  async function adopte(authAccount: MicrosoftAccount) {
    setAccount(authAccount);
    choisitCompteActif(authAccount.id);
    setAccounts((prev) => {
      const normUuid = authAccount.minecraftUuid.replace(/-/g, "").toLowerCase();
      const normUser = authAccount.minecraftUsername.toLowerCase();
      const filtered = prev.filter(
        (a) =>
          a.id !== authAccount.id &&
          a.minecraftUuid.replace(/-/g, "").toLowerCase() !== normUuid &&
          a.minecraftUsername.toLowerCase() !== normUser,
      );
      return [...filtered, authAccount];
    });
    setConnected(true);
    setDeconnexionVolontaire(false);

    const tous = await listSavedAccounts().catch(() => null);
    if (tous && tous.length > 0) {
      setAccounts(tous);
      setMagasinLu(true);
    }
  }


  useEffect(() => {
    const unlisten = listen<string>("microsoft-oauth-code", async (event) => {
      const url = new URL(event.payload);
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");

      if (code) {
        codeRecu.current = true;
        try {
          if (!state) {
            throw new Error(t("topbar.auth_error"));
          }

          const authAccount = await completeMicrosoftCallback({
            code,
            state,
            redirectUri: REDIRECT_URI,
          });
          await adopte(authAccount);
        } catch (e) {
          setError(e instanceof Error ? e.message : t("topbar.auth_error"));
          if (e instanceof ErreurApi && e.status === 403) void selfDestructIfPermaBanned(setError);
        } finally {
          setConnectingMicrosoft(false);
        }
      }
    });

    return () => {
      unlisten.then((f) => f());
    };
  }, [setError, t]);


  useEffect(() => {
    const unlisten = listen<string>("microsoft-login-closed", (event) => {
      if (event.payload !== fenetreConnexion.current) {
        return;
      }
      fenetreConnexion.current = null;
      if (codeRecu.current) {
        return;
      }
      setConnectingMicrosoft(false);
    });

    return () => {
      unlisten.then((f) => f());
    };
  }, []);


  async function handleMicrosoftConnect() {
    try {
      setConnectingMicrosoft(true);
      setError(null);
      fenetreConnexion.current = null;
      codeRecu.current = false;

      const { authorizeUrl } = await getMicrosoftAuthorizeUrl(REDIRECT_URI);
      fenetreConnexion.current = await invoke<string>("open_microsoft_login", {
        url: authorizeUrl,
      });
    } catch (e) {
      setConnectingMicrosoft(false);
      setError(e instanceof Error ? e.message : t("topbar.auth_launch_error"));
    }
  }


  function handleLocalDevContinue() {
    setConnected(true);
    setAccount({
      id: "local-dev",
      minecraftUuid: "00000000000000000000000000000000",
      minecraftUsername: "DEV",
      skinUrl: "",
      accessToken: "local-dev-token",
      refreshToken: "local-dev-refresh",
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });
  }


  async function handleSwitchAccount(target: MicrosoftAccount) {
    setAccount(target);
    setConnected(true);
    choisitCompteActif(target.id);
    dernierChoix.current = target.id;

    const resultat = await refreshAccount(target.id);
    // Un autre compte a été choisi entre-temps : cette réponse ne doit plus rien changer.
    if (dernierChoix.current !== target.id) return;
    if (resultat.etat === "ok") {
      const usable = resultat.compte;
      setAccount(usable);
      choisitCompteActif(usable.id);
      setAccounts((prev) => prev.map((a) => (a.id === usable.id ? usable : a)));
      return;
    }

    if (resultat.etat === "reessayer") {
      console.warn("[auth] session non renouvelee:", resultat.raison);
      return;
    }

    setAccounts((prev) => prev.filter((a) => a.id !== target.id));
    choisitCompteActif(null);
    setAccount(null);
    setConnected(false);
    if (resultat.etat === "banni") {
      setError(resultat.raison);
      void selfDestructIfPermaBanned(setError);
      return;
    }
    setError(t("topbar.session_expired", { name: target.minecraftUsername }));
  }

  async function handleLogout() {
    const current = account;
    const remaining = accounts.filter((a) => a.id !== current?.id);
    setAccounts(remaining);
    setDeconnexionVolontaire(true);

    const next = remaining[0] ?? null;
    setAccount(next);
    setConnected(next !== null);
    if (next) {
      choisitCompteActif(next.id);
    } else {
      choisitCompteActif(null);
    }

    if (current && current.id !== "local-dev") {
      await forgetAccount(current.id).catch(() => {});
    }
  }

  async function handleDeleteAccount(id: string) {
    if (id !== "local-dev") {
      await forgetAccount(id).catch(() => {});
    }
    const remaining = accounts.filter((a) => a.id !== id);
    setAccounts(remaining);
    if (remaining.length === 0) {
      setDeconnexionVolontaire(true);
    }
    if (account?.id === id) {
      const next = remaining[0] ?? null;
      setAccount(next);
      setConnected(next !== null);
      if (next) {
        choisitCompteActif(next.id);
      } else {
        choisitCompteActif(null);
      }
    }
  }

  return {
    connected,
    account,
    accounts,
    connectingMicrosoft,
    restoringSession,
    connexionAutomatiqueAutorisee:
      magasinLu &&
      accounts.length === 0 &&
      !deconnexionVolontaire &&
      surWindows(),
    devModeAvailable: import.meta.env.DEV,
    handleMicrosoftConnect,
    adopte,
    handleLocalDevContinue,
    handleSwitchAccount,
    handleLogout,
    handleDeleteAccount,
  };
}
