package gg.paranoia.client.mixin;

import gg.paranoia.client.modules.ColorHitModule;
import net.minecraft.client.render.entity.LivingEntityRenderer;
import net.minecraft.client.render.entity.state.LivingEntityRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(LivingEntityRenderer.class)
public abstract class LivingEntityRendererMixin {
    @Inject(method = "getMixColor", at = @At("RETURN"), cancellable = true)
    private void paranoia$recolorHit(
        LivingEntityRenderState state, CallbackInfoReturnable<Integer> info) {
        ColorHitModule module = ColorHitModule.instance();
        if (module == null || !module.enabled()) {
            return;
        }

        int original = info.getReturnValue();
        if ((original >>> 24) == 0) {
            return;
        }

        info.setReturnValue(module.color());
    }
}
