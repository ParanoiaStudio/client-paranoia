/** Section « Comportement du launcher » : deux interrupteurs de session. */
import { SlidersHorizontalIcon as Sliders } from "@phosphor-icons/react";
import { ToggleSwitch } from "../ToggleSwitch";
import { SectionCard } from "./ui";

type Props = {
  keepOpen: boolean;
  autoConnect: boolean;
  onKeepOpen: (v: boolean) => void;
  onAutoConnect: (v: boolean) => void;
};

export function BehaviorSection({ keepOpen, autoConnect, onKeepOpen, onAutoConnect }: Props) {
  return (
    <SectionCard
      icon={Sliders}
      title="Comportement du launcher"
      description="Préférences d'exécution et de session de Paranoia Launcher."
    >
      <div className="pt-2 border-t border-divider divide-y divide-divider">
        <ToggleSwitch
          id="keep-open-setting"
          checked={keepOpen}
          onChange={onKeepOpen}
          label="Garder le launcher ouvert pendant le jeu"
          description="L'application reste active en tâche de fond pour consulter les journaux ou relancer rapidement."
        />
        <ToggleSwitch
          id="auto-connect-setting"
          checked={autoConnect}
          onChange={onAutoConnect}
          label="Connexion automatique au démarrage"
          description="Restaure automatiquement votre session de jeu à l'ouverture de l'application."
        />
      </div>
    </SectionCard>
  );
}
