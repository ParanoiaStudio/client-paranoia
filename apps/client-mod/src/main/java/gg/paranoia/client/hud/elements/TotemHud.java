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

public final class TotemHud extends HudElement {
    private final BooleanSetting warnWhenEmpty = add(new BooleanSetting(
        "warn", "Alerter quand la main est vide", true));

    private final BooleanSetting showCount = add(new BooleanSetting(
        "count", "Afficher le nombre", true));

    private final ColorSetting held = add(new ColorSetting(
        "held", "Couleur avec totem", 0xFF57D98A));

    private final ColorSetting empty = add(new ColorSetting(
        "empty", "Couleur sans totem", 0xFFE5564B));

    public TotemHud() {
        super("totem", "Totem en main", ModuleCategory.COMBAT, false);
        describe("Rappelle si un totem est tenu, et dans quelle main.");
        placeAt(0.5, 0.68);
    }

    private String text = "Aucun totem";
    private boolean hasTotem;
    private int lastCount = Integer.MIN_VALUE;

    @Override
    protected void refresh() {
        MinecraftClient client = client();
        ClientPlayerEntity player = client == null ? null : client.player;

        if (player == null) {
            hasTotem = false;
            lastCount = 0;
            text = "Aucun totem";
            return;
        }

        ItemStack offHand = player.getOffHandStack();
        int count = offHand.isOf(Items.TOTEM_OF_UNDYING) ? offHand.getCount() : 0;

        hasTotem = count > 0;

        if (count == lastCount) {
            return;
        }
        lastCount = count;

        if (count == 0) {
            text = "Aucun totem";
        } else if (showCount.get()) {
            text = "Totem x" + count;
        } else {
            text = "Totem";
        }
    }

    @Override
    public boolean visibleInGame() {
        return hasTotem || warnWhenEmpty.get();
    }

    @Override
    public int width(TextRenderer textRenderer) {
        int widest = Math.max(
            measure(textRenderer, "Aucun totem"),
            measure(textRenderer, "Totem x64"));
        return widest + PADDING * 2;
    }

    @Override
    public int height(TextRenderer textRenderer) {
        return textRenderer.fontHeight + PADDING * 2;
    }

    @Override
    public void renderContent(DrawContext context, TextRenderer textRenderer, int x, int y) {
        drawLine(context, textRenderer, text, x, y, hasTotem ? held.argb() : empty.argb());
    }
}
