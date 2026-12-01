package gg.paranoia.client.hud.elements;

import gg.paranoia.client.hud.HudElement;
import gg.paranoia.client.module.BooleanSetting;
import gg.paranoia.client.module.ColorSetting;
import gg.paranoia.client.render.Shapes;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.network.ClientPlayerEntity;
import net.minecraft.entity.effect.StatusEffectInstance;

import java.util.ArrayList;
import java.util.List;

public final class EffectsHud extends HudElement {
    private static final String[] LEVELS = {"", "II", "III", "IV", "V", "VI", "VII", "VIII"};

    private static final int CHIP = 9;

    private final BooleanSetting showDuration =
        add(new BooleanSetting("duration", "Temps restant", true));
    private final BooleanSetting hideAmbient =
        add(new BooleanSetting("hideAmbient", "Masquer les effets de balise", false));
    private final ColorSetting nameColor = add(new ColorSetting("nameColor", "Couleur du nom", 0xFFFFFFFF));
    private final ColorSetting timeColor =
        add(new ColorSetting("timeColor", "Couleur du temps", 0xFF9090A0));

    public EffectsHud() {
        super("effects", "Effets", false);
        describe("Effets de potion actifs et temps restant.");
        placeAt(0.01, 0.5);
    }

    private static final class Entry {
        String name = "";
        String time = "";
        int tint = 0xFF9184D9;

        Object effect;
        int amplifier = Integer.MIN_VALUE;
        int seconds = Integer.MIN_VALUE;
        boolean withDuration;
    }

    private final List<Entry> pool = new ArrayList<>();
    private int count;

    @Override
    public boolean visibleInGame() {
        return count > 0;
    }

    @Override
    protected void refresh() {
        count = 0;

        ClientPlayerEntity player = client() == null ? null : client().player;
        if (player == null) {
            return;
        }

        boolean durationNow = showDuration.get();

        for (StatusEffectInstance instance : player.getStatusEffects()) {
            if (hideAmbient.get() && instance.isAmbient()) {
                continue;
            }

            Entry entry = entryAt(count++);
            var effect = instance.getEffectType().value();
            int amplifier = instance.getAmplifier();

            if (effect != entry.effect || amplifier != entry.amplifier) {
                entry.effect = effect;
                entry.amplifier = amplifier;

                String name = effect.getName().getString();
                entry.name = amplifier > 0 && amplifier < LEVELS.length
                    ? name + " " + LEVELS[amplifier]
                    : name;

                entry.tint = 0xFF000000 | effect.getColor();
            }

            int ticks = instance.getDuration();
            int seconds = ticks < 0 ? -1 : ticks / 20;

            if (seconds != entry.seconds || durationNow != entry.withDuration) {
                entry.seconds = seconds;
                entry.withDuration = durationNow;
                entry.time = durationNow ? formatDuration(seconds) : "";
            }
        }
    }

    private Entry entryAt(int index) {
        while (pool.size() <= index) {
            pool.add(new Entry());
        }
        return pool.get(index);
    }

    private static String formatDuration(int seconds) {
        if (seconds < 0) {
            return "--";
        }

        int rest = seconds % 60;
        return (seconds / 60) + (rest < 10 ? ":0" : ":") + rest;
    }

    private int nameWidth(TextRenderer textRenderer) {
        int widest = 0;
        for (int index = 0; index < count; index++) {
            widest = Math.max(widest, measure(textRenderer, pool.get(index).name));
        }
        return widest;
    }

    private static int lineHeight(TextRenderer textRenderer) {
        return Math.max(CHIP, textRenderer.fontHeight) + 2;
    }

    @Override
    public int width(TextRenderer textRenderer) {
        int widest = 0;
        int names = nameWidth(textRenderer);
        for (int index = 0; index < count; index++) {
            String time = pool.get(index).time;
            widest = Math.max(widest, names + (time.isEmpty() ? 0 : measure(textRenderer, time) + 6));
        }
        return CHIP + 5 + widest + PADDING * 2;
    }

    @Override
    public int height(TextRenderer textRenderer) {
        return Math.max(1, count) * lineHeight(textRenderer) - 2 + PADDING * 2;
    }

    @Override
    public void renderContent(DrawContext context, TextRenderer textRenderer, int x, int y) {
        int names = nameWidth(textRenderer);
        int ligne = lineHeight(textRenderer);
        int textX = x + CHIP + 5;

        for (int index = 0; index < count; index++) {
            Entry entry = pool.get(index);
            int lineY = y + index * ligne;

            Shapes.rounded(context, x, lineY, CHIP, CHIP, 2, textColor(entry.tint));
            Shapes.roundedOutline(context, x, lineY, CHIP, CHIP, 2, textColor(0x3F424D));

            int baseline = lineY + (CHIP - textRenderer.fontHeight) / 2;
            drawLine(context, textRenderer, entry.name, textX, baseline, nameColor.argb());

            if (!entry.time.isEmpty()) {
                drawLine(context, textRenderer, entry.time, textX + names + 6, baseline,
                    timeColor.argb());
            }
        }
    }
}
