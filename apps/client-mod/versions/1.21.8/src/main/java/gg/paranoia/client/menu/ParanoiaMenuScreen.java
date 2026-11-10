package gg.paranoia.client.menu;

import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.text.Text;

public final class ParanoiaMenuScreen extends Screen implements ParanoiaMenu {
    private final MenuController controller;

    private boolean backgroundDrawn;

    public ParanoiaMenuScreen(MenuController controller) {
        super(Text.literal("Paranoia Client"));
        this.controller = controller;
    }

    @Override
    public MenuController controller() {
        return controller;
    }

    @Override
    public boolean shouldPause() {
        return false;
    }

    @Override
    protected void init() {
        controller.setViewport(width, height, textRenderer);
    }

    @Override
    public void renderBackground(DrawContext context, int mouseX, int mouseY, float delta) {
        if (backgroundDrawn) {
            return;
        }

        backgroundDrawn = true;
        super.renderBackground(context, mouseX, mouseY, delta);
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        renderBackground(context, mouseX, mouseY, delta);
        controller.setViewport(width, height, textRenderer);
        controller.render(context, mouseX, mouseY);
        super.render(context, mouseX, mouseY, delta);

        backgroundDrawn = false;
    }

    @Override
    public void removed() {
        controller.onClosed();
        super.removed();
    }

    @Override
    public boolean mouseClicked(double mouseX, double mouseY, int button) {
        return controller.mouseClicked(button) || super.mouseClicked(mouseX, mouseY, button);
    }

    @Override
    public boolean mouseReleased(double mouseX, double mouseY, int button) {
        return controller.mouseReleased() || super.mouseReleased(mouseX, mouseY, button);
    }
}
