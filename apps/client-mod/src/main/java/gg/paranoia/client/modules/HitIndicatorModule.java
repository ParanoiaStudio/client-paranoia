package gg.paranoia.client.modules;

import gg.paranoia.client.module.BooleanSetting;
import gg.paranoia.client.module.ColorSetting;
import gg.paranoia.client.module.Module;
import gg.paranoia.client.module.ModuleCategory;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.hit.HitResult;

public final class HitIndicatorModule extends Module {
    private static HitIndicatorModule instance;

    private final ColorSetting reachColor =
        add(new ColorSetting("reach", "Cible a portee", 0xFF7CFF9E));
    private final ColorSetting readyColor =
        add(new ColorSetting("ready", "Cible et arme chargee", 0xFFFFE07C));
    private final BooleanSetting onlyLiving =
        add(new BooleanSetting("onlyLiving", "Entites uniquement", true));

    public HitIndicatorModule() {
        super("hitindicator", "Indicateur de portee", ModuleCategory.COMBAT, false);
        describe("Colore le viseur selon la cible et la charge de l'arme.");
        instance = this;
    }

    public static HitIndicatorModule instance() {
        return instance;
    }

    public int colorFor(float cooldownProgress) {
        if (!enabled()) {
            return 0;
        }

        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null || client.crosshairTarget == null) {
            return 0;
        }

        HitResult.Type type = client.crosshairTarget.getType();
        boolean onEntity = type == HitResult.Type.ENTITY;
        if (!onEntity && (onlyLiving.get() || type != HitResult.Type.BLOCK)) {
            return 0;
        }

        return cooldownProgress >= 1.0f ? readyColor.argb() : reachColor.argb();
    }
}
