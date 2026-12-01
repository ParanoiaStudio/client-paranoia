package gg.paranoia.client.mixin;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.screen.TitleScreen;
import gg.paranoia.client.ParanoiaClient;
import gg.paranoia.client.modules.MenuAccueilModule;
import gg.paranoia.client.platform.Platforms;
import org.slf4j.LoggerFactory;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(MinecraftClient.class)
public abstract class MinecraftClientMixin {
    @Inject(method = "getWindowTitle", at = @At("RETURN"), cancellable = true)
    private void paranoia$overrideWindowTitle(CallbackInfoReturnable<String> cir) {
        cir.setReturnValue("Minecraft " + Platforms.get().minecraftVersion() + " - Paranoia Client");
    }

    @ModifyVariable(method = "setScreen", at = @At("HEAD"), argsOnly = true, require = 0)
    private Screen paranoia$remplaceEcranTitre(Screen screen) {
        if (!(screen instanceof TitleScreen)) {
            return screen;
        }

        MenuAccueilModule reglages = MenuAccueilModule.instance();
        if (reglages == null || !reglages.enabled() || !Platforms.installed()) {
            paranoia$annonce("ecran-titre d'origine garde"
                + (reglages == null ? " (modules pas encore charges)"
                    : !reglages.enabled() ? " (module desactive)"
                    : " (plateforme pas encore installee)"));
            return screen;
        }

        paranoia$annonce("ecran d'accueil Paranoia pose a la place de l'ecran-titre");
        return Platforms.get().createTitleScreen(ParanoiaClient.titleController());
    }

    @Unique
    private static boolean paranoia$annonceFaite;

    @Unique
    private static void paranoia$annonce(String message) {
        if (paranoia$annonceFaite) {
            return;
        }
        paranoia$annonceFaite = true;
        LoggerFactory.getLogger("ParanoiaClient").info("[ACCUEIL] {}", message);
    }
}
