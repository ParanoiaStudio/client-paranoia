package gg.paranoia.client.mixin;

import gg.paranoia.client.modules.CrystalCleanupModule;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.ClientPlayerInteractionManager;
import net.minecraft.entity.Entity;
import net.minecraft.entity.decoration.EndCrystalEntity;
import net.minecraft.entity.player.PlayerEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ClientPlayerInteractionManager.class)
public abstract class ClientPlayerInteractionManagerMixin {
    @Inject(method = "attackEntity", at = @At("TAIL"))
    private void paranoia$removeStruckCrystal(
        PlayerEntity player, Entity target, CallbackInfo info) {
        CrystalCleanupModule module = CrystalCleanupModule.instance();
        if (module == null || !module.enabled()) {
            return;
        }

        if (!(target instanceof EndCrystalEntity)) {
            return;
        }

        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null || client.world == null) {
            return;
        }

        if (target.isRemoved()) {
            return;
        }

        client.world.removeEntity(target.getId(), Entity.RemovalReason.KILLED);
    }
}
