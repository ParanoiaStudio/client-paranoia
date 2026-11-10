package gg.paranoia.client.platform;

import gg.paranoia.client.menu.MenuController;
import gg.paranoia.client.title.TitleController;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.text.Style;
import net.minecraft.util.Identifier;

import java.util.UUID;

public interface ClientPlatform {
    String minecraftVersion();

    void registerHudRenderer(HudRenderer renderer);

    Screen createMenuScreen(MenuController controller);

    Screen createTitleScreen(TitleController controller);

    void drawTexture(
        DrawContext context, Identifier texture,
        int x, int y, int width, int height,
        int textureWidth, int textureHeight, int tint);

    void pushScale(DrawContext context, float scale, int pivotX, int pivotY);

    void popScale(DrawContext context);

    UUID profileId(PlayerListEntry entry);

    Identifier registerCosmeticTexture(String path, NativeImage image);

    void unregisterCosmeticTexture(Identifier id);

    Style fontStyle(Identifier font);
}
