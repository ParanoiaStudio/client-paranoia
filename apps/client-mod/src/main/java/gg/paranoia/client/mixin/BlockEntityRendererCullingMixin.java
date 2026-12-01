package gg.paranoia.client.mixin;

import gg.paranoia.client.modules.BlockEntityCullingModule;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.client.render.block.entity.BlockEntityRenderer;
import net.minecraft.util.math.Vec3d;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(BlockEntityRenderer.class)
public interface BlockEntityRendererCullingMixin {
    @Inject(method = "isInRenderDistance", at = @At("HEAD"), cancellable = true, require = 0)
    private void paranoia$cullDistantBlockEntities(
        BlockEntity blockEntity, Vec3d cameraPos, CallbackInfoReturnable<Boolean> info) {

        if (!BlockEntityCullingModule.active()) {
            return;
        }

        @SuppressWarnings("rawtypes")
        BlockEntityRenderer self = (BlockEntityRenderer) this;

        if (BlockEntityCullingModule.shouldSkip(blockEntity, cameraPos, self.getRenderDistance())) {
            info.setReturnValue(false);
        }
    }
}
