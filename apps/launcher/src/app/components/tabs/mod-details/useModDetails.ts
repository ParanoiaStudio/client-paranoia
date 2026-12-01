/**
 * Charge la fiche complète d'un mod (projet + versions compatibles) quand la
 * modale s'ouvre, et la vide à la fermeture.
 */
import { useCallback, useEffect, useState } from "react";
import {
  getProject,
  listProjectVersions,
  type ModProject,
  type ModSearchHit,
  type ModVersion,
} from "../../../../shared/api/modsClient";

export function useModDetails(
  hit: ModSearchHit | null,
  isOpen: boolean,
  gameVersion?: string,
  loader?: string,
) {
  const [project, setProject] = useState<ModProject | null>(null);
  const [versions, setVersions] = useState<ModVersion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!hit) return;
    setLoading(true);
    setError(null);
    Promise.all([
      getProject(hit.projectId),
      listProjectVersions(hit.projectId, { gameVersion, loader }).catch(() => [] as ModVersion[]),
    ])
      .then(([projData, versionsData]) => {
        setProject(projData);
        setVersions(versionsData);
      })
      .catch((err) => {
        console.error("Failed to load mod details:", err);
        setError("Impossible de charger les informations complètes du mod.");
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hit?.projectId, gameVersion, loader]);

  useEffect(() => {
    if (isOpen && hit) {
      load();
    } else {
      setProject(null);
      setVersions([]);
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, hit?.projectId]);

  return { project, versions, loading, error, reload: load };
}
