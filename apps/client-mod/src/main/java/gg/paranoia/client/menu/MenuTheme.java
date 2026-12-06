package gg.paranoia.client.menu;

import gg.paranoia.client.render.Shapes;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;

public final class MenuTheme {

    public static final int BACKDROP = 0x99161826;

    public static final int WINDOW = 0xF2FFFFFF;
    public static final int WINDOW_BORDER = 0x29141216;
    public static final int HEADER = 0xFFF5F4F6;
    public static final int SIDEBAR = 0xFFF5F4F6;

    public static final int CARD = 0xFFF5F4F6;
    public static final int CARD_HOVER = 0xFFEEEDF0;
    public static final int CARD_BORDER = 0x1F141216;

    public static final int ACCENT = 0xFF7824DC;
    public static final int ACCENT_DIM = 0x557824DC;
    public static final int TEXT = 0xFF141216;
    public static final int TEXT_DIM = 0xFF696472;

    public static final int TRACK_ON = 0xE6796CBF;
    public static final int TRACK_OFF = 0xE63F424D;
    public static final int KNOB_ON = 0xFFF5F4FF;
    public static final int KNOB_OFF = 0xFF9397AB;
    public static final int STATE_OFF = 0xFFC2404C;
    public static final int STATE_LOCKED = 0xFFD3CED8;

    public static final int ROW_HOVER = 0x1A141216;
    public static final int GUIDE = 0xFF7824DC;

    private MenuTheme() {
    }

    public static boolean inside(double mouseX, double mouseY, int x, int y, int w, int h) {
        return mouseX >= x && mouseX < x + w && mouseY >= y && mouseY < y + h;
    }

    public static final int RADIUS = 4;

    public static void outline(DrawContext context, int x, int y, int w, int h, int color) {
        outline(context, x, y, w, h, RADIUS, color);
    }

    public static void outline(
        DrawContext context, int x, int y, int w, int h, int radius, int color) {
        Shapes.roundedOutline(context, x, y, w, h, radius, color);
    }

    public static void panel(DrawContext context, int x, int y, int w, int h, int color) {
        panel(context, x, y, w, h, RADIUS, color);
    }

    public static void panel(
        DrawContext context, int x, int y, int w, int h, int radius, int color) {
        Shapes.rounded(context, x, y, w, h, radius, color);
    }

    public static void panelTop(
        DrawContext context, int x, int y, int w, int h, int radius, int color) {
        Shapes.rounded(context, x, y, w, h, radius, 0, color);
    }

    public static void panelBottom(
        DrawContext context, int x, int y, int w, int h, int radius, int color) {
        Shapes.rounded(context, x, y, w, h, 0, radius, color);
    }

    public static void text(
        DrawContext context, TextRenderer font, String value, int x, int y, int color) {
        context.drawText(font, value, x, y, color, false);
    }

    public static void centered(
        DrawContext context, TextRenderer font, String value, int x, int width, int y, int color) {
        context.drawText(font, value, x + (width - font.getWidth(value)) / 2, y, color, false);
    }

    public static void right(
        DrawContext context, TextRenderer font, String value, int x, int width, int y, int color) {
        context.drawText(font, value, x + width - font.getWidth(value), y, color, false);
    }

    public static String fit(TextRenderer font, String value, int maxWidth) {
        if (font.getWidth(value) <= maxWidth) {
            return value;
        }

        String truncated = value;
        while (!truncated.isEmpty() && font.getWidth(truncated + "...") > maxWidth) {
            truncated = truncated.substring(0, truncated.length() - 1);
        }
        return truncated + "...";
    }

    public static java.util.List<String> wrap(
        TextRenderer font, String value, int maxWidth, int maxLines) {
        java.util.List<String> lines = new java.util.ArrayList<>();
        StringBuilder current = new StringBuilder();

        for (String word : value.split(" ")) {
            String candidate = current.isEmpty() ? word : current + " " + word;
            if (font.getWidth(candidate) <= maxWidth || current.isEmpty()) {
                current.setLength(0);
                current.append(candidate);
                continue;
            }
            lines.add(current.toString());
            current.setLength(0);
            current.append(word);
            if (lines.size() == maxLines) {
                break;
            }
        }

        if (lines.size() < maxLines && !current.isEmpty()) {
            lines.add(current.toString());
        }
        if (lines.size() == maxLines) {
            int used = 0;
            for (String line : lines) {
                used += line.length() + 1;
            }
            if (used <= value.length()) {
                lines.set(maxLines - 1, fit(font, lines.get(maxLines - 1) + " ...", maxWidth));
            }
        }
        return lines;
    }

    public static void toggle(
        DrawContext context, int x, int y, boolean on, boolean locked) {
        int trackWidth = 18;
        int trackHeight = 9;
        int knob = 7;

        int track = locked ? STATE_LOCKED : (on ? TRACK_ON : TRACK_OFF);
        Shapes.rounded(context, x, y, trackWidth, trackHeight, trackHeight / 2, track);
        if (on && !locked) {
            Shapes.roundedOutline(context, x, y, trackWidth, trackHeight, trackHeight / 2, ACCENT);
        }

        int knobX = on ? x + trackWidth - knob - 1 : x + 1;
        Shapes.rounded(context, knobX, y + 1, knob, knob, knob / 2,
            locked ? TEXT_DIM : (on ? KNOB_ON : KNOB_OFF));
    }

    public static int toggleWidth() {
        return 18;
    }

    public static void chip(
        DrawContext context, TextRenderer font, String label,
        int x, int y, int w, int h, boolean active, boolean hovered) {
        int background = active ? ACCENT_DIM : (hovered ? CARD_HOVER : CARD);
        panel(context, x, y, w, h, background);
        if (active) {
            outline(context, x, y, w, h, ACCENT);
        }
        centered(context, font, label, x, w, y + (h - font.fontHeight) / 2 + 1,
            active ? ACCENT : TEXT_DIM);
    }
}
