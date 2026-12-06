/**
 * Onglet « Paramètres » du launcher. Orchestre la navigation latérale, les
 * sections (Java, RAM, fenêtre, comportement, langue, import) et la barre
 * d'enregistrement. La logique vit dans `parametres/useSettingsForm` et
 * `parametres/useJavaInstaller`, l'affichage dans les sections voisines.
 */
import { useState } from "react";
import type { SettingsSection } from "./parametres.constants";
import { BehaviorSection } from "./parametres/BehaviorSection";
import { ImportSection } from "./parametres/ImportSection";
import { JavaSection } from "./parametres/JavaSection";
import { LanguageSection } from "./parametres/LanguageSection";
import { RamSection } from "./parametres/RamSection";
import { SaveBar } from "./parametres/SaveBar";
import { SettingsNav } from "./parametres/SettingsNav";
import { WindowSection } from "./parametres/WindowSection";
import { useJavaInstaller } from "./parametres/useJavaInstaller";
import { useSettingsForm } from "./parametres/useSettingsForm";

type ParametresTabProps = {
  importJson: string;
  setImportJson: (json: string) => void;
  handleImportProfile: () => void;
  error: string | null;
  onSaved?: () => void;
};

export function ParametresTab({ importJson, setImportJson, handleImportProfile, error, onSaved }: ParametresTabProps) {
  const [active, setActive] = useState<SettingsSection>("java");
  const form = useSettingsForm(onSaved);
  const java = useJavaInstaller();
  const { values: v, patch } = form;
  const show = (s: SettingsSection) => active === s || active === "all";

  return (
    <div className="flex flex-col md:flex-row gap-6 min-h-0 pb-20 items-start">
      <SettingsNav active={active} onSelect={setActive} />

      <div className="flex-1 min-w-0 space-y-6 w-full">
        {show("java") && (
          <JavaSection
            java={java}
            javaPath={v.javaPath}
            jvmArgs={v.jvmArgs}
            showAdvanced={form.showAdvancedJvm}
            onJavaPath={(javaPath) => patch({ javaPath })}
            onJvmArgs={(jvmArgs) => patch({ jvmArgs })}
            onToggleAdvanced={() => form.setShowAdvancedJvm(!form.showAdvancedJvm)}
          />
        )}
        {show("ram") && (
          <RamSection
            ramMin={v.ramMin}
            ramMax={v.ramMax}
            onMin={form.setRamMin}
            onMax={form.setRamMax}
            onPreset={(ramMin, ramMax) => patch({ ramMin, ramMax })}
          />
        )}
        {show("window") && (
          <WindowSection
            theme={v.theme}
            onTheme={(theme) => patch({ theme })}
            fullscreen={v.fullscreen}
            width={v.width}
            height={v.height}
            onFullscreen={(fullscreen) => patch({ fullscreen })}
            onSize={(width, height) => patch({ width, height })}
          />
        )}
        {show("behavior") && (
          <BehaviorSection
            keepOpen={v.keepOpen}
            autoConnect={v.autoConnect}
            onKeepOpen={(keepOpen) => patch({ keepOpen })}
            onAutoConnect={(autoConnect) => patch({ autoConnect })}
          />
        )}
        {show("language") && <LanguageSection lang={v.lang} onChange={form.setLang} />}
        {show("import") && (
          <ImportSection importJson={importJson} setImportJson={setImportJson} onImport={handleImportProfile} error={error} />
        )}
      </div>

      <SaveBar
        hasChanges={form.hasChanges}
        loaded={form.loaded}
        saveState={form.saveState}
        saveError={form.saveError}
        onReset={form.reset}
        onSave={form.save}
      />
    </div>
  );
}
