package gg.paranoia.client.hud;

import gg.paranoia.client.config.BackgroundStyle;
import gg.paranoia.client.config.HudFont;
import gg.paranoia.client.config.HudLayout;
import gg.paranoia.client.config.HudStyle;
import gg.paranoia.client.module.Module;
import gg.paranoia.client.module.ModuleCategory;
import gg.paranoia.client.modules.HudAppearanceModule;
import gg.paranoia.client.platform.Platforms;
import gg.paranoia.client.render.Shapes;

import java.util.Locale;
import net.minecraft.text.Style;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;

public abstract class HudElement extends Module {
    protected static final int PADDING = 3;

    private static int frame;

    private int preparedFor = -1;

    private static HudFont styledFont;

    private static Style fontStyle = Style.EMPTY;

    private final HudLayout layout = new HudLayout();

    protected HudElement(String id, String name, boolean enabledByDefault) {
        this(id, name, ModuleCategory.HUD, enabledByDefault);
    }

    protected HudElement(String id, String name, ModuleCategory category, boolean enabledByDefault) {
        super(id, name, category, enabledByDefault);
    }

    public HudLayout layout() {
        return layout;
    }

    public static void beginFrame() {
        frame++;
    }

    public final void prepare() {
        if (preparedFor == frame) {
            return;
        }
        preparedFor = frame;
        refresh();
    }

    protected void refresh() {
    }

    public void placeAt(double xFraction, double yFraction) {
        layout.setFractions(xFraction, yFraction);
    }

    public abstract int width(TextRenderer textRenderer);

    public abstract int height(TextRenderer textRenderer);

    public abstract void renderContent(DrawContext context, TextRenderer textRenderer, int x, int y);

    public boolean visibleInGame() {
        return true;
    }

    public void render(DrawContext context, TextRenderer textRenderer, int x, int y) {
        drawBackground(context, x, y, width(textRenderer), height(textRenderer));
        renderContent(context, textRenderer, x + PADDING, y + PADDING);
    }

    protected void drawBackground(DrawContext context, int x, int y, int width, int height) {
        HudStyle style = HudAppearanceModule.style();
        BackgroundStyle shape = resolvedShape();
        if (shape == BackgroundStyle.NONE) {
            return;
        }

        float opacity = layout.opacity();
        int panel = style.panelArgb(opacity);
        int radius = shape == BackgroundStyle.ROUNDED ? style.radius() : 0;

        switch (shape) {
            case SOLID -> context.fill(x, y, x + width, y + height, panel);
            case ROUNDED -> Shapes.rounded(context, x, y, width, height, radius, panel);
            case OUTLINE -> {
                int only = style.hasBorder()
                    ? style.borderArgb(opacity)
                    : (((int) (0xC0 * opacity)) << 24) | 0x00FFFFFF;
                Shapes.roundedOutline(context, x, y, width, height, style.radius(), only);
            }
            default -> {
            }
        }

        if (shape != BackgroundStyle.OUTLINE && style.hasBorder()) {
            Shapes.roundedOutline(
                context, x, y, width, height, radius, style.borderArgb(opacity));
        }

        if (style.hasEdge()) {
            int inset = Shapes.topInset(radius, width, height);
            context.fill(x + inset, y, x + width - inset, y + 1, style.edgeArgb(opacity));
        }
    }

    public BackgroundStyle resolvedShape() {
        BackgroundStyle chosen = layout.background();
        return chosen == BackgroundStyle.AUTO ? HudAppearanceModule.style().shape() : chosen;
    }

    protected int textColor(int rgb) {
        int alpha = (int) (0xFF * layout.opacity());
        return (alpha << 24) | (rgb & 0x00FFFFFF);
    }

    public boolean textShadow() {
        return resolvedShape() == BackgroundStyle.NONE || layout.textShadow();
    }

    private static Style fontStyle() {
        HudFont chosen = HudAppearanceModule.font();
        if (chosen != styledFont) {
            styledFont = chosen;
            Identifier id = chosen.id();
            fontStyle = id == null ? Style.EMPTY : Platforms.get().fontStyle(id);
        }
        return fontStyle;
    }

    protected Text label(String text) {
        Style style = fontStyle();
        return style == Style.EMPTY
            ? Text.literal(text)
            : Text.literal(text).setStyle(style);
    }

    protected int measure(TextRenderer textRenderer, String text) {
        return textRenderer.getWidth(label(text));
    }

    protected void drawLine(
        DrawContext context, TextRenderer textRenderer, String text, int x, int y, int rgb) {
        context.drawText(textRenderer, label(text), x, y, textColor(rgb), textShadow());
    }


    protected static final float HERO_SCALE = 2.0f;

    private static final int KICKER_SPACING = 1;

    protected void drawHero(
        DrawContext context, TextRenderer textRenderer, String text, int x, int y, int rgb) {
        Platforms.get().pushScale(context, HERO_SCALE, x, y);
        try {
            context.drawText(textRenderer, label(text), 0, 0, textColor(rgb), textShadow());
        } finally {
            Platforms.get().popScale(context);
        }
    }

    protected int heroWidth(TextRenderer textRenderer, String text) {
        return Math.round(measure(textRenderer, text) * HERO_SCALE);
    }

    protected static int heroHeight(TextRenderer textRenderer) {
        return Math.round(textRenderer.fontHeight * HERO_SCALE);
    }

    protected void drawKicker(
        DrawContext context, TextRenderer textRenderer, String text, int x, int y, int rgb) {
        String majuscules = text.toUpperCase(Locale.ROOT);
        int cursor = x;
        for (int index = 0; index < majuscules.length(); index++) {
            String lettre = String.valueOf(majuscules.charAt(index));
            context.drawText(
                textRenderer, label(lettre), cursor, y, textColor(rgb), textShadow());
            cursor += measure(textRenderer, lettre) + KICKER_SPACING;
        }
    }

    protected int kickerWidth(TextRenderer textRenderer, String text) {
        String majuscules = text.toUpperCase(Locale.ROOT);
        int total = 0;
        for (int index = 0; index < majuscules.length(); index++) {
            total += measure(textRenderer, String.valueOf(majuscules.charAt(index))) + KICKER_SPACING;
        }
        return Math.max(0, total - KICKER_SPACING);
    }

    protected void drawGauge(
        DrawContext context, int x, int y, int width, float fraction, int rgb) {
        Shapes.rounded(context, x, y, width, 3, 1, textColor(0x3F424D));
        int filled = Math.round(width * Math.min(Math.max(fraction, 0f), 1f));
        if (filled > 0) {
            Shapes.rounded(context, x, y, filled, 3, 1, textColor(rgb));
        }
    }

    protected static MinecraftClient client() {
        return MinecraftClient.getInstance();
    }
}
