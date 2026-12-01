package gg.paranoia.client.mixin;

import com.mojang.authlib.GameProfile;
import gg.paranoia.client.cosmetics.CosmeticCapes;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.entity.player.SkinTextures;
import net.minecraft.util.AssetInfo;
import net.minecraft.util.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(PlayerListEntry.class)
public abstract class PlayerListEntryMixin {
    @Shadow
    public abstract GameProfile getProfile();

    private record ParanoiaCapeAsset(Identifier id) implements AssetInfo.TextureAsset {
        @Override
        public Identifier texturePath() {
            return id;
        }
    }

    @Inject(method = "getSkinTextures", at = @At("RETURN"), cancellable = true)
    private void paranoia$wearCape(CallbackInfoReturnable<SkinTextures> info) {
        GameProfile profile = getProfile();
        if (profile == null) {
            return;
        }

        SkinTextures vanilla = info.getReturnValue();
        SkinTextures worn = CosmeticCapes.patched(
            profile.id(),
            vanilla,
            (textures, cape) -> new SkinTextures(
                textures.body(),
                new ParanoiaCapeAsset(cape),
                textures.elytra(),
                textures.model(),
                textures.secure()));

        if (worn != vanilla) {
            info.setReturnValue(worn);
        }
    }
}
