/** Barre flottante d'enregistrement : état des modifications, annuler, sauvegarder. */
import { WarningIcon as AlertTriangle, CheckIcon as Check, CircleNotchIcon as Loader2, ArrowCounterClockwiseIcon as RotateCcw } from "@phosphor-icons/react";
import type { SaveState } from "./useSettingsForm";
import { FOCUS } from "./ui";

type Props = {
  hasChanges: boolean;
  loaded: boolean;
  saveState: SaveState;
  saveError: string | null;
  onReset: () => void;
  onSave: () => void;
};

const SAVE_LABEL: Record<SaveState, string> = {
  idle: "Enregistrer les modifications",
  saving: "Enregistrement...",
  saved: "Paramètres enregistrés !",
  error: "Erreur, réessayer",
};

export function SaveBar({ hasChanges, loaded, saveState, saveError, onReset, onSave }: Props) {
  return (
    <>
      <div className="fixed bottom-4 left-6 right-6 md:left-64 z-20 bg-surface/95 backdrop-blur-md border border-divider rounded-xl p-3.5 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {hasChanges ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-warning bg-amber-400/10 px-2.5 py-1 rounded-full border border-amber-400/20">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              Modifications non enregistrées
            </span>
          ) : (
            <span role="status" className="text-xs text-neutral-400">{loaded ? "Tous les paramètres sont à jour." : saveState === "error" ? "Réglages non chargés." : "Chargement des réglages…"}</span>
          )}
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
          {hasChanges && (
            <button
              type="button"
              onClick={onReset}
              className={`px-3.5 py-2 text-xs font-medium text-neutral-300 hover:text-ink hover:bg-well rounded-lg border border-divider transition-colors cursor-pointer flex items-center gap-1.5 ${FOCUS}`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Annuler
            </button>
          )}
          <button
            type="button"
            onClick={onSave}
            disabled={saveState === "saving" || (!loaded && saveState !== "error")}
            className={`px-5 py-2.5 bg-accent hover:bg-accent-600 disabled:opacity-50 disabled:cursor-not-allowed text-on-accent text-xs font-semibold rounded-lg transition-colors flex items-center gap-2 cursor-pointer shadow-md ${FOCUS}`}
          >
            {saveState === "saving" && <Loader2 className="w-4 h-4 animate-spin" />}
            {saveState === "saved" && <Check className="w-4 h-4 text-success" />}
            {saveState === "error" && <AlertTriangle className="w-4 h-4 text-danger" />}
            {!loaded && saveState === "error" ? "Réessayer le chargement" : SAVE_LABEL[saveState]}
          </button>
        </div>
      </div>

      {saveState === "error" && saveError && (
        <div role="alert" className="fixed bottom-20 right-6 z-20 p-3 rounded-lg border border-danger/30 bg-danger/10 text-xs text-danger flex items-center gap-2 shadow-lg">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}
    </>
  );
}
