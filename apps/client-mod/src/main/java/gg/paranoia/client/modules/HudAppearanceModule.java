package gg.paranoia.client.modules;

import gg.paranoia.client.config.HudFont;
import gg.paranoia.client.config.HudStyle;
import gg.paranoia.client.module.EnumSetting;
import gg.paranoia.client.module.Module;
import gg.paranoia.client.module.ModuleCategory;

public final class HudAppearanceModule extends Module {
    private static HudAppearanceModule instance;

    private final EnumSetting<HudStyle> style = add(new EnumSetting<>(
        "style", "Style du HUD", HudStyle.NOCTURNE, HudStyle.values(), HudStyle::label));

    private final EnumSetting<HudFont> font = add(new EnumSetting<>(
        "font", "Police du HUD", HudFont.VANILLA, HudFont.values(), HudFont::label));

    public HudAppearanceModule() {
        super("hudAppearance", "Apparence du HUD", ModuleCategory.PARAMETRES, true);
        describe("Style et police de tous les elements du HUD, d'un seul reglage.");
        instance = this;
    }

    public static HudStyle style() {
        HudAppearanceModule module = instance;
        return module == null ? HudStyle.NOCTURNE : module.style.get();
    }

    public static HudFont font() {
        HudAppearanceModule module = instance;
        return module == null ? HudFont.VANILLA : module.font.get();
    }
}
