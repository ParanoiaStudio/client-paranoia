package gg.paranoia.client.modules;

import gg.paranoia.client.module.Module;
import gg.paranoia.client.module.ModuleCategory;
import gg.paranoia.client.module.SliderSetting;

public final class BrightnessModule extends Module {
    private static BrightnessModule instance;

    private final SliderSetting level =
        add(new SliderSetting("level", "Niveau", 100, 0, 100, 5, "%"));

    public BrightnessModule() {
        super("brightness", "Luminosite", ModuleCategory.VISUEL, false);
        describe("Eclaircit la scene sans toucher aux reglages du jeu.");
        instance = this;
    }

    public static BrightnessModule instance() {
        return instance;
    }

    public float floor() {
        return (float) (level.get() / 100.0);
    }
}
