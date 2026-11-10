package gg.paranoia.client.modules;

import gg.paranoia.client.module.EnumSetting;
import gg.paranoia.client.module.Module;
import gg.paranoia.client.module.ModuleCategory;
import gg.paranoia.client.title.Panorama;
import gg.paranoia.client.title.Teinte;

public final class MenuAccueilModule extends Module {
    private static MenuAccueilModule instance;

    private final EnumSetting<Panorama> panorama = add(new EnumSetting<>(
        "panorama", "Panorama", Panorama.SPAWN, Panorama.values(), Panorama::label));
    private final EnumSetting<Teinte> teinte = add(new EnumSetting<>(
        "teinte", "Teinte", Teinte.AMETHYSTE, Teinte.values(), Teinte::label));

    public MenuAccueilModule() {
        super("menu-accueil", "Ecran d'accueil", ModuleCategory.VISUEL, true);
        describe("Remplace l'ecran-titre de Minecraft par celui de Paranoia.");
        instance = this;
    }

    public static MenuAccueilModule instance() {
        return instance;
    }

    public Panorama panorama() {
        return panorama.get();
    }

    public Teinte teinte() {
        return teinte.get();
    }

    public void panoramaSuivant() {
        panorama.cycle(1);
    }

    public void teinteSuivante() {
        teinte.cycle(1);
    }
}
