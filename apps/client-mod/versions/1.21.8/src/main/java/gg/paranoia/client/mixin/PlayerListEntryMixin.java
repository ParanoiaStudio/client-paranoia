package gg.paranoia.client.mixin;

import com.mojang.authlib.GameProfile;
import gg.paranoia.client.cosmetics.CosmeticCapes;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.client.util.SkinTextures;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(PlayerListEntry.class)
public abstract class PlayerListEntryMixin {
    @org.spongepowered.asm.mixin.Shadow
    public abstract GameProfile getProfile();

    @Inject(method = "getSkinTextures", at = @At("RETURN"), cancellable = true)
    private void paranoia$wearCape(CallbackInfoReturnable<SkinTextures> info) {
        GameProfile profile = getProfile();
        if (profile == null) {
            return;
        }

        SkinTextures vanilla = info.getReturnValue();
        SkinTextures worn = CosmeticCapes.patched(
            profile.getId(),
            vanilla,
            (textures, cape) -> new SkinTextures(
                textures.texture(),
                textures.textureUrl(),
                cape,
                textures.elytraTexture(),
                textures.model(),
                textures.secure()));

        if (worn != vanilla) {
            info.setReturnValue(worn);
        }
    }
}
