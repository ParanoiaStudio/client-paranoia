package gg.paranoia.client.mixin;

import gg.paranoia.client.modules.ParticleBudgetModule;
import net.minecraft.client.particle.Particle;
import net.minecraft.client.particle.ParticleManager;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ParticleManager.class)
public abstract class ParticleManagerMixin {
    @Inject(method = "addParticle(Lnet/minecraft/client/particle/Particle;)V",
        at = @At("HEAD"), cancellable = true)
    private void paranoia$budget(Particle particle, CallbackInfo info) {
        if (ParticleBudgetModule.shouldDrop()) {
            info.cancel();
        }
    }
}
