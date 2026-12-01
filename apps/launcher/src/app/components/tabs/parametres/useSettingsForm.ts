/**
 * État du formulaire de paramètres : chargement depuis le backend, détection
 * des modifications, annulation et sauvegarde. Aucune UI ici.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  fetchSettings,
  saveSettings,
  type LauncherSettings,
} from "../../../../shared/api/settingsClient";
import type { ThemePreference } from "../../../theme/season";

export type Lang = "fr" | "en";

/** Valeurs éditables. La RAM est en Go (le backend la stocke en Mo). */
export type SettingsForm = {
  ramMin: number;
  ramMax: number;
  javaPath: string;
  jvmArgs: string;
  width: number;
  height: number;
  fullscreen: boolean;
  keepOpen: boolean;
  autoConnect: boolean;
  lang: Lang;
  // pas éditable ici, mais conservé pour ne pas écraser le thème choisi
  theme: ThemePreference;
};

export type SaveState = "idle" | "saving" | "saved" | "error";

const DEFAULTS: SettingsForm = {
  ramMin: 2,
  ramMax: 4,
  javaPath: "",
  jvmArgs: "",
  width: 1280,
  height: 720,
  fullscreen: false,
  keepOpen: false,
  autoConnect: true,
  lang: "fr",
  theme: "auto",
};

const clampGo = (v: number) => Math.max(1, Math.min(16, v));

function fromSettings(s: LauncherSettings): SettingsForm {
  return {
    ramMin: Math.round(s.ramMinMb / 1024),
    ramMax: Math.round(s.ramMaxMb / 1024),
    javaPath: s.javaPath,
    jvmArgs: s.jvmArgs,
    width: s.width,
    height: s.height,
    fullscreen: s.fullscreen,
    keepOpen: s.keepLauncherOpen,
    autoConnect: s.autoConnect,
    lang: s.language === "en" ? "en" : "fr",
    theme: s.theme ?? "auto",
  };
}

export function useSettingsForm(onSaved?: () => void) {
  const { i18n } = useTranslation();
  const [values, setValues] = useState<SettingsForm>(DEFAULTS);
  const [initial, setInitial] = useState<SettingsForm | null>(null);
  const [showAdvancedJvm, setShowAdvancedJvm] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSettings()
      .then((s) => {
        if (cancelled) return;
        const form = fromSettings(s);
        setInitial(form);
        setValues(form);
        if (s.jvmArgs.trim().length > 0) setShowAdvancedJvm(true);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const patch = (changes: Partial<SettingsForm>) =>
    setValues((v) => ({ ...v, ...changes }));

  /** Le minimum ne peut pas dépasser le maximum, et inversement. */
  const setRamMin = (val: number) => {
    const ramMin = clampGo(val);
    patch({ ramMin, ...(ramMin > values.ramMax ? { ramMax: ramMin } : {}) });
  };
  const setRamMax = (val: number) => {
    const ramMax = clampGo(val);
    patch({ ramMax, ...(ramMax < values.ramMin ? { ramMin: ramMax } : {}) });
  };

  const setLang = (lang: Lang) => {
    patch({ lang });
    void i18n.changeLanguage(lang);
  };

  const hasChanges =
    initial !== null &&
    (Object.keys(values) as (keyof SettingsForm)[]).some((k) => values[k] !== initial[k]);

  function reset() {
    if (!initial) return;
    setValues(initial);
    void i18n.changeLanguage(initial.lang);
  }

  async function save() {
    setSaveState("saving");
    setSaveError(null);
    const payload: LauncherSettings = {
      ramMinMb: values.ramMin * 1024,
      ramMaxMb: values.ramMax * 1024,
      javaPath: values.javaPath,
      jvmArgs: values.jvmArgs,
      width: values.width,
      height: values.height,
      fullscreen: values.fullscreen,
      keepLauncherOpen: values.keepOpen,
      autoConnect: values.autoConnect,
      language: values.lang,
      theme: values.theme,
    };
    try {
      const saved = fromSettings(await saveSettings(payload));
      setInitial(saved);
      patch({ ramMin: saved.ramMin, ramMax: saved.ramMax });
      onSaved?.();
      setSaveState("saved");
      setTimeout(() => setSaveState("idle"), 2500);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Sauvegarde impossible");
      setSaveState("error");
    }
  }

  return {
    values,
    patch,
    setRamMin,
    setRamMax,
    setLang,
    showAdvancedJvm,
    setShowAdvancedJvm,
    loaded,
    hasChanges,
    reset,
    save,
    saveState,
    saveError,
  };
}
