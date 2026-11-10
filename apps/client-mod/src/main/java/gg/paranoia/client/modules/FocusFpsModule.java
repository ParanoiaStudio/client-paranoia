package gg.paranoia.client.modules;

import gg.paranoia.client.module.Module;
import gg.paranoia.client.module.ModuleCategory;
import gg.paranoia.client.module.SliderSetting;
import net.minecraft.client.MinecraftClient;

public final class FocusFpsModule extends Module {
    private static FocusFpsModule instance;

    private final SliderSetting limit = add(new SliderSetting(
        "limit", "Images par seconde hors focus", 30, 5, 120, 5, " FPS"));

    public FocusFpsModule() {
        super("focusFps", "Ralentir hors focus", ModuleCategory.OPTIMISATION, false);
        describe("Baisse les images par seconde quand la fenetre perd le focus.");
        instance = this;
    }

    public static int clamp(int vanillaLimit) {
        FocusFpsModule module = instance;
        if (module == null || !module.enabled()) {
            return vanillaLimit;
        }

        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null || client.isWindowFocused()) {
            return vanillaLimit;
        }

        return Math.min(vanillaLimit, module.limit.getInt());
    }
}
