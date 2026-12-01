import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Coffee,
  Cpu,
  Download,
  FileJson,
  Globe,
  Layers,
  Loader2,
  Monitor,
  Palette,
  RotateCcw,
  Search,
  Sliders,
  Terminal,
  Upload,
} from "lucide-react";
import {
  fetchSettings,
  saveSettings,
  type LauncherSettings,
} from "../../../shared/api/settingsClient";
import { resoudreTheme, type ThemePreference } from "../../theme/season";
import {
  detecterJava as demandeLesJava,
  installerJava,
  type JavaTrouve,
} from "../../../shared/api/launcherClient";

type ParametresTabProps = {
  importJson: string;
  setImportJson: (json: string) => void;
  handleImportProfile: () => void;
  error: string | null;
  onSaved?: () => void;
};

type SettingsSection =
  | "appearance"
  | "java"
  | "ram"
  | "window"
  | "behavior"
  | "language"
  | "import"
  | "all";

type RAMPreset = {
  label: string;
  min: number;
  max: number;
  description: string;
};

const RAM_PRESETS: RAMPreset[] = [
  { label: "Léger", min: 2, max: 4, description: "Configuration standard (Vanilla / OptiFine)" },
  { label: "Modpacks", min: 3, max: 6, description: "Recommandé pour la majorité des mods" },
  { label: "Performance", min: 4, max: 8, description: "Packs volumineux et shaders actifs" },
  { label: "Haute capacité", min: 6, max: 12, description: "Gros modpacks techniques" },
];

const RESOLUTION_PRESETS = [
  { label: "720p HD", width: 1280, height: 720 },
  { label: "900p HD+", width: 1600, height: 900 },
  { label: "1080p FHD", width: 1920, height: 1080 },
];

const THEME_CHOIX: { id: ThemePreference; label: string; detail: string }[] = [
  {
    id: "auto",
    label: "Automatique",
    detail: "Suit le calendrier : Halloween pendant tout octobre, Nocturne le reste de l'année.",
  },
  { id: "nocturne", label: "Nocturne", detail: "Le thème violet, en toute saison." },
  { id: "halloween", label: "Halloween", detail: "Le thème orange, en toute saison." },
];

type ManagedJavaTarget = {
  major: number;
  title: string;
  versionName: string;
  description: string;
  tag: string;
};

const MANAGED_JAVA_TARGETS: ManagedJavaTarget[] = [
  {
    major: 8,
    title: "Java 8",
    versionName: "Temurin OpenJDK 8",
    description: "Requis pour Minecraft 1.16.5 et toutes les versions antérieures (1.12.2, 1.8.9, 1.7.10...)",
    tag: "Anciennes versions",
  },
  {
    major: 17,
    title: "Java 17",
    versionName: "Temurin OpenJDK 17",
    description: "Requis pour Minecraft 1.17 jusqu'à 1.20.4",
    tag: "Versions intermédiaires",
  },
  {
    major: 21,
    title: "Java 21",
    versionName: "Temurin OpenJDK 21",
    description: "Requis pour Minecraft 1.20.5+ et les versions récentes (1.21+)",
    tag: "Versions récentes",
  },
  {
    major: 25,
    title: "Java 25",
    versionName: "Adoptium OpenJDK 25",
    description: "Dernière version OpenJDK pour performances expérimentales",
    tag: "Moderne & Expérimental",
  },
];

function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  id,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  id: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div className="flex flex-col">
        <label
          htmlFor={id}
          className="text-sm font-medium text-ink cursor-pointer select-none"
        >
          {label}
        </label>
        {description && (
          <span className="text-xs text-neutral-400 mt-0.5 select-none leading-relaxed">
            {description}
          </span>
        )}
      </div>
      <button
        type="button"
        id={id}
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border border-divider transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
          checked ? "bg-accent" : "bg-well"
        }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full shadow-sm transition duration-200 ease-in-out ${
            checked ? "translate-x-5 bg-ink" : "translate-x-0 bg-neutral-400"
          }`}
        />
      </button>
    </div>
  );
}

export function ParametresTab({
  importJson,
  setImportJson,
  handleImportProfile,
  error,
  onSaved,
}: ParametresTabProps) {
  const { t, i18n } = useTranslation();

  // Navigation interne par catégories (type Modrinth / Prism Launcher)
  const [activeSection, setActiveSection] = useState<SettingsSection>("java");

  // Réglages du formulaire
  const [ramMin, setRamMin] = useState(2);
  const [ramMax, setRamMax] = useState(4);
  const [javaPath, setJavaPath] = useState("");
  const [javasTrouves, setJavasTrouves] = useState<JavaTrouve[] | null>(null);
  const [detection, setDetection] = useState(false);
  const [jvmArgs, setJvmArgs] = useState("");
  const [showAdvancedJvm, setShowAdvancedJvm] = useState(false);
  const [resolution, setResolution] = useState({ width: 1280, height: 720 });
  const [fullscreen, setFullscreen] = useState(false);
  const [autoConnect, setAutoConnect] = useState(true);
  const [keepOpen, setKeepOpen] = useState(false);
  const [selectedLang, setSelectedLang] = useState<"fr" | "en">("fr");
  const [theme, setTheme] = useState<ThemePreference>("auto");

  // Téléchargement des Java
  const [installingJava, setInstallingJava] = useState<Record<number, boolean>>({});
  const [installingAll, setInstallingAll] = useState(false);
  const [javaNotice, setJavaNotice] = useState<string | null>(null);

  // État de sauvegarde
  const [initialSettings, setInitialSettings] = useState<LauncherSettings | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    fetchSettings()
      .then((s) => {
        if (cancelled) return;
        setInitialSettings(s);
        setRamMin(Math.round(s.ramMinMb / 1024));
        setRamMax(Math.round(s.ramMaxMb / 1024));
        setJavaPath(s.javaPath);
        setJvmArgs(s.jvmArgs);
        if (s.jvmArgs.trim().length > 0) {
          setShowAdvancedJvm(true);
        }
        setResolution({ width: s.width, height: s.height });
        setFullscreen(s.fullscreen);
        setKeepOpen(s.keepLauncherOpen);
        setAutoConnect(s.autoConnect);
        const resolvedLang = s.language === "en" ? "en" : "fr";
        setSelectedLang(resolvedLang);
        setTheme(s.theme ?? "auto");
      })
      .catch(() => {
        // En cas d'erreur de chargement initial, les valeurs par défaut restent en place
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });

    // Détecte automatiquement les Java disponibles au chargement
    demandeLesJava()
      .then((javas) => {
        if (!cancelled) setJavasTrouves(javas);
      })
      .catch(() => {
        if (!cancelled) setJavasTrouves([]);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function handleRamMinChange(val: number) {
    const clamped = Math.max(1, Math.min(16, val));
    setRamMin(clamped);
    if (clamped > ramMax) {
      setRamMax(clamped);
    }
  }

  function handleRamMaxChange(val: number) {
    const clamped = Math.max(1, Math.min(16, val));
    setRamMax(clamped);
    if (clamped < ramMin) {
      setRamMin(clamped);
    }
  }

  function applyRamPreset(preset: RAMPreset) {
    setRamMin(preset.min);
    setRamMax(preset.max);
  }

  async function rafraichirJava() {
    setDetection(true);
    try {
      const javas = await demandeLesJava();
      setJavasTrouves(javas);
    } catch {
      setJavasTrouves([]);
    } finally {
      setDetection(false);
    }
  }

  async function handleInstallJava(major: number) {
    setInstallingJava((prev) => ({ ...prev, [major]: true }));
    setJavaNotice(null);
    try {
      await installerJava(major);
      const updated = await demandeLesJava();
      setJavasTrouves(updated);
      setJavaNotice(`Java ${major} a été téléchargé et installé avec succès.`);
    } catch (e) {
      setJavaNotice(`Erreur lors de l'installation de Java ${major} : ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setInstallingJava((prev) => ({ ...prev, [major]: false }));
    }
  }

  async function handleInstallAllJavas() {
    setInstallingAll(true);
    setJavaNotice(null);
    let successCount = 0;
    for (const target of MANAGED_JAVA_TARGETS) {
      const alreadyInstalled = javasTrouves?.some((j) => j.major === target.major);
      if (!alreadyInstalled) {
        setInstallingJava((prev) => ({ ...prev, [target.major]: true }));
        try {
          await installerJava(target.major);
          successCount++;
        } catch (e) {
          console.error(`Échec pour Java ${target.major}:`, e);
        } finally {
          setInstallingJava((prev) => ({ ...prev, [target.major]: false }));
        }
      }
    }
    const updated = await demandeLesJava();
    setJavasTrouves(updated);
    setInstallingAll(false);
    setJavaNotice(
      successCount > 0
        ? `${successCount} version(s) de Java installée(s) avec succès !`
        : "Toutes les versions recommandées de Java sont déjà installées.",
    );
  }

  /**
   * Le thème s'applique au clic, pas à l'enregistrement.
   *
   * <p>Même choix que pour la langue, et pour la même raison: un réglage dont
   * on ne voit l'effet qu'après avoir trouvé le bouton « Enregistrer » se
   * choisit à l'aveugle. L'enregistrement, lui, le rend durable.
   *
   * <p>On écrit directement dans l'attribut du document plutôt que d'attendre
   * que les réglages fassent le tour par le sidecar: {@code useTheme} y écrira
   * la même valeur après la sauvegarde, et les deux ne peuvent pas diverger
   * puisque c'est la seule source de vérité du CSS.
   */
  function handleThemeChange(next: ThemePreference) {
    setTheme(next);
    document.documentElement.dataset.theme =
      next === "auto" ? resoudreTheme("auto") : next;
  }

  function handleLanguageChange(newLang: "fr" | "en") {
    setSelectedLang(newLang);
    void i18n.changeLanguage(newLang);
  }

  const hasChanges =
    initialSettings !== null &&
    (ramMin !== Math.round(initialSettings.ramMinMb / 1024) ||
      ramMax !== Math.round(initialSettings.ramMaxMb / 1024) ||
      javaPath !== initialSettings.javaPath ||
      jvmArgs !== initialSettings.jvmArgs ||
      resolution.width !== initialSettings.width ||
      resolution.height !== initialSettings.height ||
      fullscreen !== initialSettings.fullscreen ||
      keepOpen !== initialSettings.keepLauncherOpen ||
      autoConnect !== initialSettings.autoConnect ||
      selectedLang !== (initialSettings.language === "en" ? "en" : "fr") ||
      theme !== (initialSettings.theme ?? "auto"));

  function handleReset() {
    if (!initialSettings) return;
    setRamMin(Math.round(initialSettings.ramMinMb / 1024));
    setRamMax(Math.round(initialSettings.ramMaxMb / 1024));
    setJavaPath(initialSettings.javaPath);
    setJvmArgs(initialSettings.jvmArgs);
    setResolution({ width: initialSettings.width, height: initialSettings.height });
    setFullscreen(initialSettings.fullscreen);
    setKeepOpen(initialSettings.keepLauncherOpen);
    setAutoConnect(initialSettings.autoConnect);
    const initialLang = initialSettings.language === "en" ? "en" : "fr";
    setSelectedLang(initialLang);
    void i18n.changeLanguage(initialLang);
    handleThemeChange(initialSettings.theme ?? "auto");
  }

  async function handleSave() {
    setSaveState("saving");
    setSaveError(null);

    const payload: LauncherSettings = {
      ramMinMb: ramMin * 1024,
      ramMaxMb: ramMax * 1024,
      javaPath,
      jvmArgs,
      width: resolution.width,
      height: resolution.height,
      fullscreen,
      keepLauncherOpen: keepOpen,
      autoConnect,
      language: selectedLang,
      theme,
    };

    try {
      const saved = await saveSettings(payload);
      setInitialSettings(saved);
      setRamMin(Math.round(saved.ramMinMb / 1024));
      setRamMax(Math.round(saved.ramMaxMb / 1024));
      onSaved?.();
      setSaveState("saved");
      setTimeout(() => setSaveState("idle"), 2500);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Sauvegarde impossible");
      setSaveState("error");
    }
  }

  return (
    <div className="flex flex-col md:flex-row gap-6 min-h-0 pb-20 items-start">
      {/* 1. Sous-navigation latérale (style Launcher moderne) */}
      <nav
        aria-label="Catégories des paramètres"
        className="w-full md:w-56 shrink-0 bg-surface/70 border border-divider rounded-xl p-3 space-y-4"
      >
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 px-2 block mb-1.5">
            Affichage & Système
          </span>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => setActiveSection("appearance")}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                activeSection === "appearance"
                  ? "bg-accent/15 text-accent-200 border-l-2 border-accent font-semibold"
                  : "text-neutral-300 hover:text-ink hover:bg-well/60"
              }`}
            >
              <Palette className="w-4 h-4 shrink-0 text-accent" />
              <span>Apparence</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection("window")}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                activeSection === "window"
                  ? "bg-accent/15 text-accent-200 border-l-2 border-accent font-semibold"
                  : "text-neutral-300 hover:text-ink hover:bg-well/60"
              }`}
            >
              <Monitor className="w-4 h-4 shrink-0 text-accent" />
              <span>Fenêtre & Affichage</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection("behavior")}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                activeSection === "behavior"
                  ? "bg-accent/15 text-accent-200 border-l-2 border-accent font-semibold"
                  : "text-neutral-300 hover:text-ink hover:bg-well/60"
              }`}
            >
              <Sliders className="w-4 h-4 shrink-0 text-accent" />
              <span>Comportement</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection("language")}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                activeSection === "language"
                  ? "bg-accent/15 text-accent-200 border-l-2 border-accent font-semibold"
                  : "text-neutral-300 hover:text-ink hover:bg-well/60"
              }`}
            >
              <Globe className="w-4 h-4 shrink-0 text-accent" />
              <span>Langue d'affichage</span>
            </button>
          </div>
        </div>

        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 px-2 block mb-1.5">
            Instances & Jeu
          </span>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => setActiveSection("java")}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                activeSection === "java"
                  ? "bg-accent/15 text-accent-200 border-l-2 border-accent font-semibold"
                  : "text-neutral-300 hover:text-ink hover:bg-well/60"
              }`}
            >
              <div className="flex items-center gap-2.5 truncate">
                <Coffee className="w-4 h-4 shrink-0 text-accent" />
                <span className="truncate">Installations Java</span>
              </div>
              <span className="text-[10px] bg-well text-neutral-400 px-1.5 py-0.5 rounded border border-divider">
                8-25
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection("ram")}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                activeSection === "ram"
                  ? "bg-accent/15 text-accent-200 border-l-2 border-accent font-semibold"
                  : "text-neutral-300 hover:text-ink hover:bg-well/60"
              }`}
            >
              <Cpu className="w-4 h-4 shrink-0 text-accent" />
              <span>Mémoire vive (RAM)</span>
            </button>
          </div>
        </div>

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

        {/* SECTION : APPARENCE */}
        {(activeSection === "appearance" || activeSection === "all") && (
          <section className="bg-surface border border-divider rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-well flex items-center justify-center text-accent">
                <Palette className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-ink">Apparence</h2>
                <p className="text-xs text-neutral-400">
                  Les couleurs du launcher et les décorations de saison.
                </p>
              </div>
            </div>

            <div
              className="pt-3 border-t border-divider grid gap-2 sm:grid-cols-3"
              role="radiogroup"
              aria-label="Thème du launcher"
            >
              {THEME_CHOIX.map((choix) => {
                const actif = theme === choix.id;
                return (
                  <button
                    key={choix.id}
                    type="button"
                    role="radio"
                    aria-checked={actif}
                    /* Sans cela, le nom accessible est le libellé collé à sa
                       description — « Automatique » s'annonce alors comme
                       « AutomatiqueSuit le calendrier : Halloween pendant tout
                       octobre, Nocturne le reste de l'année. », et les trois
                       choix deviennent indiscernables au nom. */
                    aria-label={choix.label}
                    aria-describedby={`theme-detail-${choix.id}`}
                    onClick={() => handleThemeChange(choix.id)}
                    className={`flex flex-col gap-1.5 rounded-lg border p-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      actif
                        ? "border-accent bg-accent/15"
                        : "border-divider bg-well hover:border-accent-700"
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold ${actif ? "text-accent-100" : "text-ink"}`}
                      >
                        {choix.label}
                      </span>
                      {actif && <Check className="w-3.5 h-3.5 shrink-0 text-accent" />}
                    </span>
                    <span
                      id={`theme-detail-${choix.id}`}
                      className="text-[11px] leading-snug text-neutral-400"
                    >
                      {choix.detail}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* SECTION : LANGUE (SANS AUCUN BUG BLANC) */}
        {(activeSection === "language" || activeSection === "all") && (
          <section className="bg-surface border border-divider rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-well flex items-center justify-center text-accent">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-ink">{t("settings.language")}</h2>
                <p className="text-xs text-neutral-400">
                  Langue utilisée pour les menus, infobulles et libellés de l'application.
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-divider flex items-center justify-between gap-4">
              <span className="text-xs text-neutral-300 font-medium">
                Sélectionnez votre langue :
              </span>

              {/* Boutons sombres segmentés : aucun élément select natif avec fond blanc */}
              <div
                className="flex items-center rounded-lg border border-divider bg-well p-1"
                role="group"
                aria-label={t("settings.language")}
              >
                <button
                  type="button"
                  onClick={() => handleLanguageChange("fr")}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    selectedLang === "fr"
                      ? "bg-accent/20 text-accent-100 border border-accent/40 shadow-xs"
                      : "text-neutral-400 hover:text-ink border border-transparent"
                  }`}
                >
                  Français
                </button>
                <button
                  type="button"
                  onClick={() => handleLanguageChange("en")}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    selectedLang === "en"
                      ? "bg-accent/20 text-accent-100 border border-accent/40 shadow-xs"
                      : "text-neutral-400 hover:text-ink border border-transparent"
                  }`}
                >
                  English
                </button>
              </div>
            </div>
          </section>
        )}

        {/* SECTION : IMPORTATION DE PROFIL */}
        {(activeSection === "import" || activeSection === "all") && (
          <section className="bg-surface border border-divider rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-well flex items-center justify-center text-accent">
                <FileJson className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-ink">{t("settings.import_title")}</h2>
                <p className="text-xs text-neutral-400">{t("settings.import_desc")}</p>
              </div>
            </div>

            <div className="pt-3 border-t border-divider space-y-3">
              <label htmlFor="json-import-box" className="text-xs text-neutral-300 block">
                Configuration de profil exportée (JSON) :
              </label>
              <textarea
                id="json-import-box"
                rows={4}
                className="w-full bg-well border border-divider rounded-lg p-3 text-xs text-ink font-mono placeholder:text-neutral-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent transition-colors resize-none"
                value={importJson}
                onChange={(e) => setImportJson(e.target.value)}
                placeholder='{ "name": "Mon profil", "minecraftVersion": "1.21.1", "ramMb": 4096 }'
              />
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleImportProfile}
                  disabled={!importJson.trim()}
                  className="px-4 py-2 bg-well hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed text-ink text-xs font-semibold rounded-lg border border-divider transition-colors flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
          </section>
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
