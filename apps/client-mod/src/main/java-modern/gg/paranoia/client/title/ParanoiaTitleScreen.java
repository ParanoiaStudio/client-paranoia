package gg.paranoia.client.title;

import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.text.Text;

public final class ParanoiaTitleScreen extends Screen {
    private final TitleController controller;

    public ParanoiaTitleScreen(TitleController controller) {
        super(Text.literal("Paranoia Client"));
        this.controller = controller;
    }

    @Override
    public boolean shouldCloseOnEsc() {
        return false;
    }

    @Override
    protected void init() {
        controller.attache(this);
        controller.setViewport(width, height, textRenderer);
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        controller.setViewport(width, height, textRenderer);
        controller.render(context, mouseX, mouseY);
        super.render(context, mouseX, mouseY, delta);
    }

    @Override
    public void renderBackground(DrawContext context, int mouseX, int mouseY, float delta) {
    }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        return controller.mouseClicked(click.button()) || super.mouseClicked(click, doubled);
    }

    @Override
    public void removed() {
        controller.onClosed();
        super.removed();
    }
}
