package gg.paranoia.client.mixin;

import gg.paranoia.client.modules.EntityCullingModule;
import net.minecraft.client.render.Frustum;
import net.minecraft.client.render.entity.EntityRenderer;
import net.minecraft.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(EntityRenderer.class)
public abstract class EntityRendererCullingMixin {
    @Inject(method = "shouldRender", at = @At("HEAD"), cancellable = true)
    private void paranoia$cullDistantClutter(
        Entity entity, Frustum frustum, double cameraX, double cameraY, double cameraZ,
        CallbackInfoReturnable<Boolean> info) {

        if (!EntityCullingModule.active()) {
            return;
        }

        double squared = entity.squaredDistanceTo(cameraX, cameraY, cameraZ);
        if (EntityCullingModule.shouldSkip(entity, squared, cameraX, cameraY, cameraZ)) {
            info.setReturnValue(false);
        }
    }
}
