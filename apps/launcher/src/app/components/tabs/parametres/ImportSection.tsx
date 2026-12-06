/** Section « Import de profil » : colle un JSON exporté et le valide. */
import { WarningIcon as AlertTriangle, BracketsCurlyIcon as FileJson, UploadSimpleIcon as Upload } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { FOCUS, SectionCard } from "./ui";

type Props = {
  importJson: string;
  setImportJson: (json: string) => void;
  onImport: () => void;
  error: string | null;
};

export function ImportSection({ importJson, setImportJson, onImport, error }: Props) {
  const { t } = useTranslation();
  return (
    <SectionCard icon={FileJson} title={t("settings.import_title")} description={t("settings.import_desc")}>
      <div className="pt-3 border-t border-divider space-y-3">
        <label htmlFor="json-import-box" className="text-xs text-neutral-300 block">
          Configuration de profil exportée (JSON) :
        </label>
        <textarea
          id="json-import-box"
          rows={4}
          className={`w-full bg-well border border-divider rounded-lg p-3 text-xs text-ink font-mono placeholder:text-neutral-500 transition-colors resize-none ${FOCUS}`}
          value={importJson}
          onChange={(e) => setImportJson(e.target.value)}
          placeholder='{ "name": "Mon profil", "minecraftVersion": "1.21.1", "ramMb": 4096 }'
        />
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onImport}
            disabled={!importJson.trim()}
            className={`px-4 py-2 bg-well hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed text-on-accent text-xs font-semibold rounded-lg border border-divider transition-colors flex items-center gap-2 cursor-pointer ${FOCUS}`}
          >
            <Upload className="w-3.5 h-3.5 text-accent" />
            {t("settings.import_validate")}
          </button>
          {error && (
            <span className="text-xs text-danger flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {error}
            </span>
          )}
        </div>
      </div>
    </SectionCard>
  );
}
