package gg.paranoia.client.hud.elements;

import gg.paranoia.client.hud.HudElement;
import gg.paranoia.client.module.BooleanSetting;
import gg.paranoia.client.module.ColorSetting;
import gg.paranoia.client.module.ModuleCategory;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.network.ClientPlayerEntity;

public final class AttackChargeHud extends HudElement {
    private static final float WEAK = 0.9f;

    private final BooleanSetting hideWhenReady = add(new BooleanSetting(
        "hideWhenReady", "Masquer a pleine charge", true));

    private final BooleanSetting showPercent = add(new BooleanSetting(
        "percent", "Afficher le pourcentage", true));

    private final ColorSetting charging = add(new ColorSetting(
        "charging", "Couleur en recharge", 0xFFE0A23A));

    private final ColorSetting ready = add(new ColorSetting(
        "ready", "Couleur a pleine charge", 0xFF57D98A));

    private final ColorSetting track = add(new ColorSetting(
        "track", "Couleur du fond de jauge", 0x60000000));

    private static final int BAR_WIDTH = 60;
    private static final int BAR_HEIGHT = 4;
    private static final int GAP = 4;

    public AttackChargeHud() {
        super("attackCharge", "Charge d'attaque", ModuleCategory.COMBAT, false);
        describe("Barre de rechargement du coup, pour frapper a pleine puissance.");
        placeAt(0.5, 0.62);
    }

    private float progress = 1f;
    private boolean visible;

    private String text = "100%";
    private int lastPercent = Integer.MIN_VALUE;

    @Override
    protected void refresh() {
        MinecraftClient client = client();
        ClientPlayerEntity player = client == null ? null : client.player;

        if (player == null) {
            visible = false;
            return;
        }

        progress = player.getAttackCooldownProgress(0f);

        progress = Math.max(0f, Math.min(1f, progress));

        visible = !hideWhenReady.get() || progress < 1f;

        int percent = Math.round(progress * 100f);
        if (percent != lastPercent) {
            lastPercent = percent;
            text = percent + "%";
        }
    }

    @Override
    public boolean visibleInGame() {
        return visible;
    }

    @Override
    public int width(TextRenderer textRenderer) {
        int content = BAR_WIDTH;
        if (showPercent.get()) {
            content += GAP + measure(textRenderer, "100%");
        }
        return content + PADDING * 2;
    }

    @Override
    public int height(TextRenderer textRenderer) {
        return textRenderer.fontHeight + PADDING * 2;
    }

    @Override
    public void renderContent(DrawContext context, TextRenderer textRenderer, int x, int y) {
        boolean full = progress >= 1f;
        int fill = full ? ready.argb() : charging.argb();

        int barY = y + (textRenderer.fontHeight - BAR_HEIGHT) / 2;

        context.fill(x, barY, x + BAR_WIDTH, barY + BAR_HEIGHT, track.argb());

        int filled = Math.round(BAR_WIDTH * progress);
        if (filled > 0) {
            context.fill(x, barY, x + filled, barY + BAR_HEIGHT, fill);
        }

        if (showPercent.get()) {
            int color = progress >= WEAK ? fill : charging.argb();
            drawLine(context, textRenderer, text, x + BAR_WIDTH + GAP, y, color);
        }
    }
}
