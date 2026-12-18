/**
 * Prépare la session de lancement : vérifie que le jeton du compte est
 * utilisable, le renouvelle sinon, et retrouve un compte par pseudo.
 */
import {
  deleteAccount,
  getAccount,
  isExpired,
  listAccounts,
  saveAccount,
  type StoredAccount,
} from "./accounts.store.js";
import {
  EchecRenouvellement,
  refreshMicrosoftAccount,
} from "./auth.microsoft.js";


export async function sessionUtilisable(
  accountId: string,
): Promise<StoredAccount | null> {
  const compte = getAccount(accountId);
  if (!compte) {
    return null;
  }

  if (!isExpired(compte)) {
    return compte;
  }

  let enCours = renouvellements.get(compte.id);
  if (!enCours) {
    enCours = renouveler(compte).finally(() => renouvellements.delete(compte.id));
    renouvellements.set(compte.id, enCours);
  }
  return enCours;
}

// Microsoft remplace le jeton à chaque usage : deux demandes en parallèle avec
// l'ancien feraient refuser la seconde, et le compte serait supprimé à tort.
const renouvellements = new Map<string, Promise<StoredAccount>>();

async function renouveler(compte: StoredAccount): Promise<StoredAccount> {
  try {
    return saveAccount(await refreshMicrosoftAccount(compte.refreshToken));
  } catch (err) {
    if (err instanceof EchecRenouvellement && err.definitif) {
      deleteAccount(compte.id);
    }
    throw err;
  }
}

export function compteParPseudonyme(pseudonyme: string): StoredAccount | null {
  const cible = (pseudonyme || "").toLowerCase();
  if (!cible) {
    return null;
  }
  return (
    listAccounts().find(
      (compte) => (compte.minecraftUsername || "").toLowerCase() === cible,
    ) ?? null
  );
}


export interface DemandeDeSession {
  
  id?: string | undefined;
  minecraftUuid: string;
  minecraftUsername: string;
  accessToken: string;
}


export async function sessionDeLancement(
  demande: DemandeDeSession,
): Promise<DemandeDeSession> {
  const enregistre = 
  (demande.id ? getAccount(demande.id) : null) ??
  compteParPseudonyme(demande.minecraftUsername);

  if (!enregistre) {
    return demande;
  }

  if (!isExpired(enregistre)) {
    return {
      id: enregistre.id,
      minecraftUuid: enregistre.minecraftUuid,
      minecraftUsername: enregistre.minecraftUsername,
      accessToken: enregistre.accessToken,
    };
  }

  try {
    const renouvelee = await sessionUtilisable(enregistre.id);
    if (!renouvelee) {
      return demande;
    }
    return {
      id:renouvelee.id,
      minecraftUuid: renouvelee.minecraftUuid,
      minecraftUsername: renouvelee.minecraftUsername,
      accessToken: renouvelee.accessToken,
    };
  
  } catch (err) {

    if (err instanceof EchecRenouvellement && !err.definitif) {
      console.warn(
        `[auth] Impossible de joindre Microsoft (${err.message}), lancement hors-ligne autorise avec le compte de ${enregistre.minecraftUsername}`,
      );
      return {
        id: enregistre.id,
        minecraftUsername: enregistre.minecraftUsername,
        minecraftUuid: enregistre.minecraftUuid,
        accessToken: enregistre.accessToken,
        
      };
    }

    throw err;
  }
  
}