package gg.paranoia.client.hud.elements;

import gg.paranoia.client.cosmetics.CosmeticTextures;
import gg.paranoia.client.hud.HudElement;
import gg.paranoia.client.module.BooleanSetting;
import gg.paranoia.client.module.ColorSetting;
import gg.paranoia.client.module.ModuleCategory;
import gg.paranoia.client.modules.BlockEntityCullingModule;
import gg.paranoia.client.modules.EntityCullingModule;
import gg.paranoia.client.modules.ParticleBudgetModule;
import gg.paranoia.client.net.ParanoiaApi;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;

import java.util.ArrayList;
import java.util.List;

public final class DiagnosticsHud extends HudElement {
    private final BooleanSetting showCosmetics =
        add(new BooleanSetting("cosmetics", "Textures et requetes", true));
    private final BooleanSetting showCulling =
        add(new BooleanSetting("culling", "Particules et entites ecartees", true));
    private final BooleanSetting showMemory =
        add(new BooleanSetting("memory", "Memoire du tas", true));
    private final ColorSetting labelColor =
        add(new ColorSetting("labelColor", "Couleur des libelles", 0xFF9090A0));
    private final ColorSetting valueColor =
        add(new ColorSetting("valueColor", "Couleur des valeurs", 0xFF7CFF9E));

    public DiagnosticsHud() {
        super("diagnostics", "Diagnostic Paranoia", ModuleCategory.OPTIMISATION, false);
        describe("Ce que les optimisations ont reellement escamote, compte par compte.");
        placeAt(0.99, 0.35);
    }

    private static final class Line {
        String label = "";
        String value = "";
    }

    private final List<Line> pool = new ArrayList<>();
    private int count;

    private String texturesText = "0";
    private String requestsText = "0";
    private String particlesText = "0/s";
    private String entitiesText = "0/s";
    private String blocksText = "0/s";
    private String memoryText = "0 Mo";

    private int lastTextures = Integer.MIN_VALUE;
    private int lastRequests = Integer.MIN_VALUE;
    private int lastParticles = Integer.MIN_VALUE;
    private int lastEntities = Integer.MIN_VALUE;
    private int lastBlocks = Integer.MIN_VALUE;
    private int lastMemory = Integer.MIN_VALUE;

    @Override
    public boolean visibleInGame() {
        return count > 0;
    }

    @Override
    protected void refresh() {
        count = 0;

        if (showCosmetics.get()) {
            int textures = CosmeticTextures.liveCount();
            if (textures != lastTextures) {
                lastTextures = textures;
                texturesText = String.valueOf(textures);
            }
            add("Textures", texturesText);

            int requests = ParanoiaApi.requestCount();
            if (requests != lastRequests) {
                lastRequests = requests;
                requestsText = String.valueOf(requests);
            }
            add("Requetes", requestsText);
        }

        if (showCulling.get()) {
            int particles = ParticleBudgetModule.droppedPerSecond();
            if (particles != lastParticles) {
                lastParticles = particles;
                particlesText = particles + "/s";
            }
            add("Particules ecartees", particlesText);

            int entities = EntityCullingModule.skippedPerSecond();
            if (entities != lastEntities) {
                lastEntities = entities;
                entitiesText = entities + "/s";
            }
            add("Entites ecartees", entitiesText);

            int blocks = BlockEntityCullingModule.skippedPerSecond();
            if (blocks != lastBlocks) {
                lastBlocks = blocks;
                blocksText = blocks + "/s";
            }
            add("Blocs animes ecartes", blocksText);
        }

        if (showMemory.get()) {
            Runtime runtime = Runtime.getRuntime();
            int used = (int) ((runtime.totalMemory() - runtime.freeMemory()) >> 20);
            if (used != lastMemory) {
                lastMemory = used;
                memoryText = used + " Mo";
            }
            add("Memoire", memoryText);
        }
    }

    private void add(String label, String value) {
        while (pool.size() <= count) {
            pool.add(new Line());
        }
        Line line = pool.get(count++);
        line.label = label;
        line.value = value;
    }

    private int labelWidth(TextRenderer textRenderer) {
        int widest = 0;
        for (int index = 0; index < count; index++) {
            widest = Math.max(widest, measure(textRenderer, pool.get(index).label));
        }
        return widest;
    }

    @Override
    public int width(TextRenderer textRenderer) {
        int widest = 0;
        int labels = labelWidth(textRenderer);
        for (int index = 0; index < count; index++) {
            widest = Math.max(widest, labels + 6 + measure(textRenderer, pool.get(index).value));
        }
        return widest + PADDING * 2;
    }

    @Override
    public int height(TextRenderer textRenderer) {
        return Math.max(1, count) * textRenderer.fontHeight + PADDING * 2;
    }

    @Override
    public void renderContent(DrawContext context, TextRenderer textRenderer, int x, int y) {
        int labels = labelWidth(textRenderer);

        for (int index = 0; index < count; index++) {
            Line line = pool.get(index);
            int lineY = y + index * textRenderer.fontHeight;
            drawLine(context, textRenderer, line.label, x, lineY, labelColor.argb());
            drawLine(context, textRenderer, line.value, x + labels + 6, lineY, valueColor.argb());
        }
    }
}
