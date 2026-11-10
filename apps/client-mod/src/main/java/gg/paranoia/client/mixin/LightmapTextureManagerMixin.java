package gg.paranoia.client.mixin;

import gg.paranoia.client.modules.BrightnessModule;
import net.minecraft.client.render.LightmapTextureManager;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(LightmapTextureManager.class)
public abstract class LightmapTextureManagerMixin {
    @Inject(method = "getBrightness(FI)F", at = @At("RETURN"), cancellable = true)
    private static void paranoia$applyBrightnessFloor(
        float dimensionBrightness, int lightLevel, CallbackInfoReturnable<Float> info) {
        BrightnessModule module = BrightnessModule.instance();
        if (module == null || !module.enabled()) {
            return;
        }

        float floor = module.floor();
        if (floor <= 0f) {
            return;
        }

        float original = info.getReturnValue();
        if (floor > original) {
            info.setReturnValue(floor);
        }
    }
}
