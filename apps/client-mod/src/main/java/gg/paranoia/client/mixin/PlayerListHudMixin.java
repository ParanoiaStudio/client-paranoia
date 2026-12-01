package gg.paranoia.client.mixin;

import gg.paranoia.client.modules.BadgeModule;
import gg.paranoia.client.platform.Platforms;
import net.minecraft.client.gui.hud.PlayerListHud;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.text.Text;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(PlayerListHud.class)
public abstract class PlayerListHudMixin {
    @Inject(method = "getPlayerName", at = @At("RETURN"), cancellable = true)
    private void paranoia$addBadge(PlayerListEntry entry, CallbackInfoReturnable<Text> info) {
        if (entry == null || entry.getProfile() == null) {
            return;
        }

        Text decorated =
            BadgeModule.decorate(info.getReturnValue(), Platforms.get().profileId(entry), true);
        if (decorated != info.getReturnValue()) {
            info.setReturnValue(decorated);
        }
    }
}
