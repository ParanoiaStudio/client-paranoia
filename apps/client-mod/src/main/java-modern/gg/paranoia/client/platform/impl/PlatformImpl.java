package gg.paranoia.client.platform.impl;

import gg.paranoia.client.menu.MenuController;
import gg.paranoia.client.title.ParanoiaTitleScreen;
import gg.paranoia.client.title.TitleController;
import gg.paranoia.client.menu.ParanoiaMenuScreen;
import gg.paranoia.client.platform.ClientPlatform;
import gg.paranoia.client.platform.HudRenderer;
import net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gl.RenderPipelines;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.client.texture.NativeImageBackedTexture;
import net.minecraft.text.Style;
import net.minecraft.text.StyleSpriteSource;
import net.minecraft.util.Identifier;

import java.util.UUID;

public final class PlatformImpl implements ClientPlatform {
    @Override
    public String minecraftVersion() {
        return FabricLoader.getInstance()
            .getModContainer("minecraft")
            .map(container -> container.getMetadata().getVersion().getFriendlyString())
            .orElse("inconnue");
    }

    @Override
    public void registerHudRenderer(HudRenderer renderer) {
        HudRenderCallback.EVENT.register((context, tickCounter) -> renderer.render(context));
    }

    @Override
    public Screen createMenuScreen(MenuController controller) {
        return new ParanoiaMenuScreen(controller);
    }

    @Override
    public Screen createTitleScreen(TitleController controller) {
        return new ParanoiaTitleScreen(controller);
    }

    @Override
    public void drawTexture(
        DrawContext context, Identifier texture,
        int x, int y, int width, int height,
        int textureWidth, int textureHeight, int tint) {
        context.drawTexture(
            RenderPipelines.GUI_TEXTURED, texture, x, y, 0.0F, 0.0F,
            width, height, textureWidth, textureHeight, textureWidth, textureHeight, tint);
    }

    @Override
    public void pushScale(DrawContext context, float scale, int pivotX, int pivotY) {
        context.getMatrices().pushMatrix();
        context.getMatrices().translate(pivotX, pivotY);
        context.getMatrices().scale(scale, scale);
    }

    @Override
    public void popScale(DrawContext context) {
        context.getMatrices().popMatrix();
    }

    @Override
    public UUID profileId(PlayerListEntry entry) {
        return entry.getProfile().id();
    }

    @Override
    public Identifier registerCosmeticTexture(String path, NativeImage image) {
        Identifier id = Identifier.of("paranoia", path);
        MinecraftClient.getInstance().getTextureManager()
            .registerTexture(id, new NativeImageBackedTexture(id::toString, image));
        return id;
    }

    @Override
    public void unregisterCosmeticTexture(Identifier id) {
        MinecraftClient.getInstance().getTextureManager().destroyTexture(id);
    }

    @Override
    public Style fontStyle(Identifier font) {
        return Style.EMPTY.withFont(new StyleSpriteSource.Font(font));
    }
}
