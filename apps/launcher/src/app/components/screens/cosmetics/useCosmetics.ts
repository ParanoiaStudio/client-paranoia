/**
 * État et actions de l'écran Cosmétiques : catalogue (mis en cache module),
 * profil du joueur, achat / équipement / retrait d'un emplacement.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { listSavedAccounts } from "../../../../shared/api/authClient";
import { compteActif } from "../../../../shared/api/compteActif";
import { apiRequest } from "../../../../shared/api/http";
import type { CosmeticItem, CosmeticType, CosmeticsProfile } from "./shared";

let catalogCache: CosmeticItem[] | null = null;

const errMsg = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function useCosmetics() {
  const [catalog, setCatalog] = useState<CosmeticItem[]>(catalogCache ?? []);
  const [profile, setProfile] = useState<CosmeticsProfile | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(catalogCache === null);
  const [skinUrl, setSkinUrl] = useState<string | undefined>();

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const [items, me] = await Promise.all([
        apiRequest<CosmeticItem[]>("/v1/cosmetics/catalog"),
        apiRequest<CosmeticsProfile>("/v1/cosmetics/me"),
      ]);
      catalogCache = items;
      setCatalog(items);
      setProfile(me);
      try {
        const [accounts, activeId] = await Promise.all([listSavedAccounts(), compteActif()]);
        setSkinUrl((accounts.find((account) => account.id === activeId) ?? accounts[0])?.skinUrl);
      } catch {
        setSkinUrl(undefined);
      }
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(catalogCache === null);
    void refresh();
  }, [refresh]);

  const owned = useMemo(() => new Set(profile?.owned ?? []), [profile]);
  const equipped = useMemo(() => new Set(profile?.equipped ?? []), [profile]);

  const equippedByType = useMemo(() => {
    const map = new Map<CosmeticType, CosmeticItem>();
    for (const item of catalog) if (equipped.has(item.id)) map.set(item.type, item);
    return map;
  }, [catalog, equipped]);

  const typeOf = (id: string) => catalog.find((item) => item.id === id)?.type;

  const putEquipped = (ids: string[]) =>
    apiRequest("/v1/cosmetics/equipped", { method: "PUT", body: JSON.stringify({ ids }) });

  /** Achète si besoin, puis équipe (un seul objet par type) ou retire s'il est déjà porté. */
  async function act(item: CosmeticItem) {
    if (busy) return;
    setBusy(item.id);
    setError(null);
    try {
      if (!owned.has(item.id)) {
        await apiRequest("/v1/cosmetics/purchase", { method: "POST", body: JSON.stringify({ id: item.id }) });
      }
      const next =
        owned.has(item.id) && equipped.has(item.id)
          ? [...equipped].filter((id) => id !== item.id)
          : [...[...equipped].filter((id) => typeOf(id) !== item.type), item.id];
      await putEquipped(next);
      await refresh();
    } catch (err) {
      // L'achat a pu réussir avant l'échec : recharger évite de le proposer à nouveau.
      await refresh();
      setError(errMsg(err));
    } finally {
      setBusy(null);
    }
  }

  async function clearSlot(type: CosmeticType) {
    if (busy) return;
    setError(null);
    setBusy(`slot-${type}`);
    try {
      await putEquipped([...equipped].filter((id) => typeOf(id) !== type));
      await refresh();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(null);
    }
  }

  return { catalog, profile, busy, error, loading, refresh, skinUrl, setSkinUrl, owned, equipped, equippedByType, act, clearSlot };
}
