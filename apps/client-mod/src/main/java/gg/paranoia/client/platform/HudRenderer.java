package gg.paranoia.client.platform;

import net.minecraft.client.gui.DrawContext;

@FunctionalInterface
public interface HudRenderer {
    void render(DrawContext context);
}
