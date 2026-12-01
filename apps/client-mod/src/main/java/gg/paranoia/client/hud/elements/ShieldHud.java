package gg.paranoia.client.hud.elements;

import gg.paranoia.client.hud.HudElement;
import gg.paranoia.client.module.BooleanSetting;
import gg.paranoia.client.module.ColorSetting;
import gg.paranoia.client.module.ModuleCategory;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.network.ClientPlayerEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;

public final class ShieldHud extends HudElement {
    private static final float AXE_DISABLE_SECONDS = 5f;

    private final BooleanSetting hideWhenReady = add(new BooleanSetting(
        "hideWhenReady", "Masquer quand le bouclier est pret", true));

    private final BooleanSetting showSeconds = add(new BooleanSetting(
        "seconds", "Afficher les secondes restantes", true));

    private final ColorSetting disabled = add(new ColorSetting(
        "disabled", "Couleur hors service", 0xFFE5564B));

    private final ColorSetting available = add(new ColorSetting(
        "available", "Couleur quand pret", 0xFF57D98A));

    private final ColorSetting track = add(new ColorSetting(
        "track", "Couleur du fond de jauge", 0x60000000));

    private static final int BAR_WIDTH = 60;
    private static final int BAR_HEIGHT = 4;
    private static final int GAP = 4;

    public ShieldHud() {
        super("shield", "Etat du bouclier", ModuleCategory.COMBAT, false);
        describe("Disponibilite du bouclier apres un coup de hache.");
        placeAt(0.5, 0.72);
    }

    private float remaining;
    private boolean carrying;

    private String text = "";
    private int lastTenths = Integer.MIN_VALUE;

    @Override
    protected void refresh() {
        MinecraftClient client = client();
        ClientPlayerEntity player = client == null ? null : client.player;

        if (player == null) {
            carrying = false;
            remaining = 0f;
            return;
        }

        ItemStack shield = shieldOf(player);
        carrying = !shield.isEmpty();

        if (!carrying) {
            remaining = 0f;
            return;
        }

        remaining = player.getItemCooldownManager().getCooldownProgress(shield, 0f);
        remaining = Math.max(0f, Math.min(1f, remaining));

        int tenths = Math.round(remaining * AXE_DISABLE_SECONDS * 10f);
        if (tenths != lastTenths) {
            lastTenths = tenths;
            text = tenths == 0 ? "Pret" : String.format("%.1fs", tenths / 10f);
        }
    }

    private static ItemStack shieldOf(ClientPlayerEntity player) {
        ItemStack offHand = player.getOffHandStack();
        if (offHand.isOf(Items.SHIELD)) {
            return offHand;
        }

        ItemStack mainHand = player.getMainHandStack();
        return mainHand.isOf(Items.SHIELD) ? mainHand : ItemStack.EMPTY;
    }

    @Override
    public boolean visibleInGame() {
        if (!carrying) {
            return false;
        }
        return remaining > 0f || !hideWhenReady.get();
    }

    @Override
    public int width(TextRenderer textRenderer) {
        int content = BAR_WIDTH;
        if (showSeconds.get()) {
            content += GAP + Math.max(
                measure(textRenderer, "5.0s"),
                measure(textRenderer, "Pret"));
        }
        return content + PADDING * 2;
    }

    @Override
    public int height(TextRenderer textRenderer) {
        return textRenderer.fontHeight + PADDING * 2;
    }

    @Override
    public void renderContent(DrawContext context, TextRenderer textRenderer, int x, int y) {
        boolean blocked = remaining > 0f;
        int color = blocked ? disabled.argb() : available.argb();

        int barY = y + (textRenderer.fontHeight - BAR_HEIGHT) / 2;
        context.fill(x, barY, x + BAR_WIDTH, barY + BAR_HEIGHT, track.argb());

        int filled = Math.round(BAR_WIDTH * remaining);
        if (filled > 0) {
            context.fill(x, barY, x + filled, barY + BAR_HEIGHT, color);
        }

        if (showSeconds.get()) {
            drawLine(context, textRenderer, text, x + BAR_WIDTH + GAP, y, color);
        }
    }
}
