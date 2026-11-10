package gg.paranoia.client.config;

import net.minecraft.util.Identifier;

public enum HudFont {

    VANILLA("Minecraft", null),

    SILKSCREEN("Silkscreen", Identifier.of("paranoia_client", "silkscreen"));

    private final String label;
    private final Identifier id;

    HudFont(String label, Identifier id) {
        this.label = label;
        this.id = id;
    }

    public String label() {
        return label;
    }

    public Identifier id() {
        return id;
    }
}
