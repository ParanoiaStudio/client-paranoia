package gg.paranoia.client.title;

import net.minecraft.util.Identifier;

public enum Panorama {
    SPAWN("Spawn", Identifier.of("paranoia_client", "textures/gui/title/spawn/panorama")),
    NOCTURNE("Nocturne", Identifier.of("paranoia_client", "textures/gui/title/nocturne/panorama")),
    VANILLA("Minecraft", Identifier.of("minecraft", "textures/gui/title/background/panorama"));

    private final String label;
    private final Identifier cubeMap;

    Panorama(String label, Identifier cubeMap) {
        this.label = label;
        this.cubeMap = cubeMap;
    }

    public String label() {
        return label;
    }

    public Identifier cubeMap() {
        return cubeMap;
    }
}
