package gg.paranoia.client.mixin;

import gg.paranoia.client.modules.FocusFpsModule;
import net.minecraft.client.option.InactivityFpsLimiter;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(InactivityFpsLimiter.class)
public abstract class InactivityFpsLimiterMixin {
    @Inject(method = "update", at = @At("RETURN"), cancellable = true)
    private void paranoia$limitWhenUnfocused(CallbackInfoReturnable<Integer> info) {
        int vanilla = info.getReturnValueI();
        int limited = FocusFpsModule.clamp(vanilla);
        if (limited != vanilla) {
            info.setReturnValue(limited);
        }
    }
}
