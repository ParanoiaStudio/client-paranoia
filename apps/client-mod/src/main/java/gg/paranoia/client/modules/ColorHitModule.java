package gg.paranoia.client.modules;

import gg.paranoia.client.module.ColorSetting;
import gg.paranoia.client.module.Module;
import gg.paranoia.client.module.ModuleCategory;

public final class ColorHitModule extends Module {
    private static ColorHitModule instance;

    private final ColorSetting color =
        add(new ColorSetting("color", "Couleur du coup", 0xB0FF3C3C));

    public ColorHitModule() {
        super("colorhit", "Color hit", ModuleCategory.COMBAT, false);
        describe("Teinte l'adversaire touche plutot que de le blanchir.");
        instance = this;
    }

    public static ColorHitModule instance() {
        return instance;
    }

    public int color() {
        return color.argb();
    }
}
