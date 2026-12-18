/**
 * Section « Installations Java » : runtimes recommandés (installation en un
 * clic), choix automatique ou manuel du binaire, chemin et arguments JVM.
 */
import { CheckIcon as Check, CaretDownIcon as ChevronDown, CoffeeIcon as Coffee, WarningIcon as AlertTriangle, DownloadSimpleIcon as Download, CircleNotchIcon as Loader2, ArrowCounterClockwiseIcon as RotateCcw, MagnifyingGlassIcon as Search, TerminalWindowIcon as Terminal } from "@phosphor-icons/react";
import { MANAGED_JAVA_TARGETS } from "../parametres.constants";
import type { useJavaInstaller } from "./useJavaInstaller";
import { FIELD, FOCUS, SectionCard } from "./ui";

type Props = {
  java: ReturnType<typeof useJavaInstaller>;
  javaPath: string;
  jvmArgs: string;
  showAdvanced: boolean;
  onJavaPath: (path: string) => void;
  onJvmArgs: (args: string) => void;
  onToggleAdvanced: () => void;
};

export function JavaSection({ java, javaPath, jvmArgs, showAdvanced, onJavaPath, onJvmArgs, onToggleAdvanced }: Props) {
  const { found, detecting, installing, installingAll, notice } = java;

  const actions = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={java.installAll}
        disabled={installingAll || found === null || Object.values(installing).some(Boolean)}
        className="px-3 py-1.5 rounded-lg bg-accent/20 hover:bg-accent/30 text-accent-200 border border-accent/40 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
        title="Télécharger automatiquement toutes les versions recommandées non encore installées"
      >
        {installingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
        <span>{installingAll ? "Installation groupée..." : "Tout installer (8, 17, 21, 25)"}</span>
      </button>
      <button
        type="button"
        onClick={java.refresh}
        disabled={detecting}
        className="px-2.5 py-1.5 rounded-lg bg-well hover:bg-neutral-800 border border-divider text-xs text-neutral-300 hover:text-ink flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
        title="Analyser le système pour détecter les nouvelles versions"
      >
        <Search className={`w-3.5 h-3.5 ${detecting ? "animate-spin text-accent" : ""}`} />
        <span className="hidden sm:inline">Actualiser</span>
      </button>
    </div>
  );

  return (
    <SectionCard
      icon={Coffee}
      title="Installations Java (Runtimes)"
      description="Installez et gérez les versions de Java requises selon vos versions de Minecraft."
      actions={actions}
    >
      {notice && (
        <div role={notice.ok ? "status" : "alert"} className="p-3 rounded-lg border border-divider bg-well/40 text-xs text-ink flex items-center gap-2">
          {notice.ok ? <Check className="w-4 h-4 text-success shrink-0" /> : <AlertTriangle className="w-4 h-4 text-danger shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      <div>
        <span className="text-xs font-semibold text-neutral-300 block mb-2.5">
          Versions officielles recommandées pour Minecraft :
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {MANAGED_JAVA_TARGETS.map((target) => {
            const matching = found?.filter((j) => j.major === target.major) ?? [];
            const isInstalled = matching.length > 0;
            const isActive = matching.some((j) => j.chemin === javaPath);
            const isBusy = installing[target.major];

            return (
              <div
                key={target.major}
                className={`p-3.5 rounded-lg border transition-all flex flex-col justify-between gap-3 ${
                  isActive ? "border-accent bg-accent/10" : isInstalled ? "border-divider bg-well/30" : "border-divider bg-well/15"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-ink">{target.title}</span>
                      <span className="text-[10px] text-neutral-400 font-mono">({target.versionName})</span>
                    </div>
                    {isInstalled ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                        <Check className="w-3 h-3" />
                        Installé
                      </span>
                    ) : (
                      <span className="text-[10px] text-neutral-400 bg-well px-2 py-0.5 rounded-full border border-divider">
                        {found === null ? "Détection…" : "Non installé"}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-400 leading-relaxed">{target.description}</p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-divider/60">
                  <span className="text-[11px] text-accent-300 font-medium">{target.tag}</span>
                  {isInstalled ? (
                    <button
                      type="button"
                      onClick={() => onJavaPath(matching[0]?.chemin ?? "")}
                      className={`text-xs px-2.5 py-1 rounded-md transition-colors cursor-pointer font-medium ${
                        isActive
                          ? "bg-accent text-on-accent"
                          : "bg-well hover:bg-neutral-800 text-neutral-300 hover:text-ink border border-divider"
                      }`}
                    >
                      {isActive ? "Actif pour le lancement" : "Utiliser cette version"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => java.install(target.major)}
                      disabled={isBusy || installingAll || found === null}
                      className="text-xs px-3 py-1.5 rounded-md bg-accent hover:bg-accent-600 disabled:opacity-50 text-on-accent font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                    >
                      {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                      <span>{isBusy ? "Installation..." : "Télécharger & Installer"}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="pt-3 border-t border-divider">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-neutral-300">Mode de sélection :</span>
          {javaPath && (
            <button
              type="button"
              onClick={() => onJavaPath("")}
              className="text-xs text-accent-300 hover:text-ink flex items-center gap-1 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Rétablir la détection automatique
            </button>
          )}
        </div>
        <div className="p-3 rounded-lg border border-divider bg-well/40 flex items-center justify-between gap-3">
          <div className="truncate">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-ink">
                {javaPath ? "Binaire personnalisé sélectionné" : "Sélection automatique (Recommandé)"}
              </span>
              <span className="text-[10px] bg-accent/20 text-accent-200 px-2 py-0.5 rounded-full border border-accent/30 font-medium">
                {javaPath ? "Manuel" : "Automatique"}
              </span>
            </div>
            <span className="block text-[11px] text-neutral-400 font-mono truncate mt-0.5">
              {javaPath || "Le launcher choisit automatiquement la version exacte adaptée au profil lancé."}
            </span>
          </div>
        </div>
      </div>

      <div className="pt-2 border-t border-divider">
        <button
          type="button"
          onClick={onToggleAdvanced}
          aria-expanded={showAdvanced}
          className="text-xs font-medium text-neutral-300 hover:text-ink flex items-center justify-between w-full py-1 cursor-pointer transition-colors rounded"
        >
          <span className="flex items-center gap-2">
            <Terminal className="w-3.5 h-3.5 text-accent" />
            Chemin manuel & Arguments JVM avancés
          </span>
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-200 ${showAdvanced ? "rotate-180 text-ink" : "text-neutral-400"}`}
          />
        </button>

        {showAdvanced && (
          <div className="mt-3 space-y-3 pt-2">
            <div>
              <label htmlFor="custom-java-path" className="text-xs text-neutral-400 block mb-1">
                Chemin absolu vers un exécutable Java externe :
              </label>
              <input
                id="custom-java-path"
                type="text"
                value={javaPath}
                onChange={(e) => onJavaPath(e.target.value)}
                placeholder="Ex : /usr/lib/jvm/java-21 ou C:\Program Files\Java\jdk-21\bin\javaw.exe"
                className={FIELD}
              />
            </div>
            <div>
              <label htmlFor="custom-jvm-args" className="text-xs text-neutral-400 block mb-1">
                Arguments JVM supplémentaires :
              </label>
              <input
                id="custom-jvm-args"
                type="text"
                value={jvmArgs}
                onChange={(e) => onJvmArgs(e.target.value)}
                placeholder="-XX:+UseG1GC -XX:+ParallelRefProcEnabled"
                className={FIELD}
              />
              <p className="text-[11px] text-neutral-400 mt-1">
                Les arguments de base sont déjà gérés par le launcher. Ce champ s'ajoute en complément.
              </p>
            </div>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
