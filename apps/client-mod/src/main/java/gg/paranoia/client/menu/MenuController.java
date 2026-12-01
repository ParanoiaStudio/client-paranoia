package gg.paranoia.client.menu;

import gg.paranoia.client.hud.HudElement;
import gg.paranoia.client.hud.HudRegistry;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;

public final class MenuController {
    private enum Mode {
        FENETRE,
        EDITION,
    }

    private final HudRegistry registry;
    private final ModuleWindow window;
    private final HudEditor editor;

    private Mode mode = Mode.EDITION;

    private int width;
    private int height;
    private TextRenderer font;

    private int mouseX;
    private int mouseY;

    public MenuController(HudRegistry registry) {
        this.registry = registry;
        this.window = new ModuleWindow(registry);
        this.editor = new HudEditor(registry);
    }

    public void setViewport(int width, int height, TextRenderer font) {
        this.width = width;
        this.height = height;
        this.font = font;
    }

    public void onClosed() {
        registry.save();
        mode = Mode.EDITION;
        window.reset();
        editor.reset();
    }


    public void render(DrawContext context, int mouseX, int mouseY) {
        this.mouseX = mouseX;
        this.mouseY = mouseY;

        HudElement.beginFrame();

        if (mode == Mode.EDITION) {
            editor.render(context, font, width, height, mouseX, mouseY);
            return;
        }

        for (HudElement element : registry.hudElements()) {
            if (element.enabled()) {
                HudRegistry.draw(context, font, element, width, height);
            }
        }

        window.render(context, font, width, height, mouseX, mouseY);
    }


    public boolean mouseClicked(int button) {
        if (mode == Mode.EDITION) {
            if (editor.mouseClicked(font, width, height, mouseX, mouseY, button)) {
                mode = Mode.FENETRE;
            } else if (button == 1 && editor.selected() != null) {
                mode = Mode.FENETRE;
                window.openOptions(editor.selected());
            }
            return true;
        }

        if (window.mouseClicked(font, mouseX, mouseY, button)) {
            mode = Mode.EDITION;
            editor.reset();
            return true;
        }

        if (window.pollCloseRequest()) {
            close();
        }
        return true;
    }

    public boolean mouseReleased() {
        return mode == Mode.EDITION && editor.mouseReleased();
    }

    private void close() {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client != null) {
            client.setScreen(null);
        }
    }
}
