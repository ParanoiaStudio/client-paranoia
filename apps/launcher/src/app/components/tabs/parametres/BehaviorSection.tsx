/** Section « Comportement du launcher » : connexion automatique. */
import { SlidersHorizontalIcon as Sliders } from "@phosphor-icons/react";
import { ToggleSwitch } from "../ToggleSwitch";
import { SectionCard } from "./ui";

type Props = {
  autoConnect: boolean;
  onAutoConnect: (v: boolean) => void;
};

export function BehaviorSection({ autoConnect, onAutoConnect }: Props) {
  return (
    <SectionCard
      icon={Sliders}
      title="Comportement du launcher"
      description="Préférences de session de Paranoia Launcher."
    >
      <div className="pt-2 border-t border-divider divide-y divide-divider">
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
