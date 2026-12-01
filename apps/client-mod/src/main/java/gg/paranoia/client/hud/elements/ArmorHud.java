package gg.paranoia.client.hud.elements;

import gg.paranoia.client.hud.HudElement;
import gg.paranoia.client.module.BooleanSetting;
import gg.paranoia.client.module.EnumSetting;
import gg.paranoia.client.render.Shapes;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.network.ClientPlayerEntity;
import net.minecraft.entity.EquipmentSlot;
import net.minecraft.item.ItemStack;

import java.util.ArrayList;
import java.util.List;

public final class ArmorHud extends HudElement {
    public enum Orientation {
        HORIZONTAL("Horizontal"),
        VERTICAL("Vertical");

        private final String label;

        Orientation(String label) {
            this.label = label;
        }

        public String label() {
            return label;
        }
    }

    public enum Durability {
        POINTS("Points restants"),
        POURCENTAGE("Pourcentage");

        private final String label;

        Durability(String label) {
            this.label = label;
        }

        public String label() {
            return label;
        }
    }

    private static final int ICON = 16;
    private static final int SPACING = 4;

    private final EnumSetting<Orientation> orientation = add(new EnumSetting<>(
        "orientation", "Disposition", Orientation.HORIZONTAL, Orientation.values(), Orientation::label));
    private final BooleanSetting showHand =
        add(new BooleanSetting("hand", "Inclure la main", true));
    private final BooleanSetting showDurability =
        add(new BooleanSetting("durability", "Durabilite restante", true));
    private final EnumSetting<Durability> durabilityFormat = add(new EnumSetting<>(
        "durabilityFormat", "Affichage", Durability.POINTS, Durability.values(), Durability::label));
    private final BooleanSetting hideEmpty =
        add(new BooleanSetting("hideEmpty", "Masquer les emplacements vides", true));

    public ArmorHud() {
        super("armor", "Armure", true);
        describe("Durabilite des quatre pieces portees et de l'objet en main.");
        placeAt(0.5, 0.88);
    }

    @Override
    public boolean visibleInGame() {
        return client() != null && client().player != null && count > 0;
    }

    private static final EquipmentSlot[] ARMOR_SLOTS = {
        EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET,
    };

    private static final class Cell {
        ItemStack stack = ItemStack.EMPTY;
        String durability = "";
        int percent = 100;
        boolean damageable;

        int builtFrom = Integer.MIN_VALUE;
        int builtPercent = Integer.MIN_VALUE;
        Durability builtAs;
    }

    private final List<Cell> pool = new ArrayList<>();
    private int count;

    @Override
    protected void refresh() {
        count = 0;

        ClientPlayerEntity player = client() == null ? null : client().player;
        if (player == null) {
            return;
        }

        boolean keepEmpty = !hideEmpty.get();

        for (EquipmentSlot slot : ARMOR_SLOTS) {
            ItemStack stack = player.getEquippedStack(slot);
            if (!stack.isEmpty() || keepEmpty) {
                take(stack);
            }
        }

        if (showHand.get()) {
            ItemStack held = player.getMainHandStack();
            if (!held.isEmpty() || keepEmpty) {
                take(held);
            }
        }
    }

    private void take(ItemStack stack) {
        while (pool.size() <= count) {
            pool.add(new Cell());
        }
        Cell cell = pool.get(count++);
        cell.stack = stack;
        cell.damageable = !stack.isEmpty() && stack.isDamageable();

        if (!cell.damageable) {
            cell.durability = "";
            cell.builtFrom = Integer.MIN_VALUE;
            return;
        }

        int max = stack.getMaxDamage();
        int remaining = max - stack.getDamage();
        cell.percent = max > 0 ? remaining * 100 / max : 100;

        Durability format = durabilityFormat.get();
        if (remaining == cell.builtFrom && cell.percent == cell.builtPercent && format == cell.builtAs) {
            return;
        }

        cell.builtFrom = remaining;
        cell.builtPercent = cell.percent;
        cell.builtAs = format;
        cell.durability =
            format == Durability.POINTS ? String.valueOf(remaining) : cell.percent + "%";
    }

    private int durabilityWidth(TextRenderer textRenderer) {
        int widest = 0;
        for (int index = 0; index < count; index++) {
            Cell cell = pool.get(index);
            if (cell.damageable) {
                widest = Math.max(widest, measure(textRenderer, cell.durability));
            }
        }
        return widest;
    }

    private static final int GAUGE = 3;
    private static final int GAUGE_GAP = 2;

    private int cellHeight(TextRenderer textRenderer) {
        if (!showDurability.get()) {
            return ICON;
        }
        return ICON + GAUGE_GAP + GAUGE + 1 + textRenderer.fontHeight;
    }

    @Override
    public int width(TextRenderer textRenderer) {
        int cells = Math.max(1, count);
        if (orientation.get() == Orientation.HORIZONTAL) {
            return cells * ICON + (cells - 1) * SPACING + PADDING * 2;
        }
        return ICON + PADDING * 2 + (showDurability.get() ? 6 + durabilityWidth(textRenderer) : 0);
    }

    @Override
    public int height(TextRenderer textRenderer) {
        int cells = Math.max(1, count);
        if (orientation.get() == Orientation.HORIZONTAL) {
            return cellHeight(textRenderer) + PADDING * 2;
        }
        return cells * (ICON + SPACING) - SPACING + PADDING * 2;
    }

    @Override
    public void renderContent(DrawContext context, TextRenderer textRenderer, int x, int y) {
        boolean horizontal = orientation.get() == Orientation.HORIZONTAL;
        boolean durability = showDurability.get();

        for (int i = 0; i < count; i++) {
            Cell cell = pool.get(i);
            int slotX = horizontal ? x + i * (ICON + SPACING) : x;
            int slotY = horizontal ? y : y + i * (ICON + SPACING);

            if (cell.stack.isEmpty()) {
                drawSlotOutline(context, slotX, slotY);
                continue;
            }

            context.drawItem(cell.stack, slotX, slotY);

            if (!durability || !cell.damageable) {
                continue;
            }

            int color = durabilityColor(cell.percent);
            if (horizontal) {
                drawGauge(context, slotX, slotY + ICON + GAUGE_GAP, ICON,
                    cell.percent / 100f, color);
                int textX = slotX + (ICON - measure(textRenderer, cell.durability)) / 2;
                drawLine(context, textRenderer, cell.durability, textX,
                    slotY + ICON + GAUGE_GAP + GAUGE + 1, color);
            } else {
                int textX = slotX + ICON + 4;
                drawLine(context, textRenderer, cell.durability, textX,
                    slotY + (ICON - textRenderer.fontHeight) / 2 - 2, color);
                drawGauge(context, textX, slotY + (ICON - textRenderer.fontHeight) / 2 + 8,
                    durabilityWidth(textRenderer), cell.percent / 100f, color);
            }
        }
    }

    private void drawSlotOutline(DrawContext context, int x, int y) {
        Shapes.roundedOutline(
            context, x, y, ICON, ICON, 3, textColor(0x3F424D));
    }

    private static int durabilityColor(int percent) {
        if (percent > 50) {
            return 0xB5ABFC;
        }
        return percent > 20 ? 0x9690C9 : 0xFF7C7C;
    }
}
