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
  theme: ThemePreference;
};
import { waitForApi } from "../../../../shared/api/http";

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
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setSaveState("idle");
    setSaveError(null);
    waitForApi()
      .then(fetchSettings)
      .then((s) => {
        if (cancelled) return;
        const form = fromSettings(s);
        setInitial(form);
        setValues(form);
        if (s.jvmArgs.trim().length > 0) setShowAdvancedJvm(true);
      })
      // Sans les réglages réels, "Enregistrer" les écraserait avec les valeurs par défaut.
      .catch((e) => {
        if (cancelled) return;
        setSaveState("error");
        setSaveError(e instanceof Error ? e.message : "Réglages illisibles");
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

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
    // Chargement raté : « réessayer » relit les réglages au lieu de les écraser.
    if (!initial) return setAttempt((n) => n + 1);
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
    loaded: initial !== null,
    hasChanges,
    reset,
    save,
    saveState,
    saveError,
  };
}
