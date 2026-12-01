package gg.paranoia.client.title;

import gg.paranoia.client.menu.MenuTheme;

public enum Teinte {
    AMETHYSTE("Amethyste", MenuTheme.ACCENT),
    CYAN("Cyan", 0xFF5FB8D9),
    EMERAUDE("Emeraude", 0xFF57C08A),
    AMBRE("Ambre", 0xFFD9A441),
    ROSE("Rose", 0xFFD97BA8);

    private final String label;
    private final int argb;

    Teinte(String label, int argb) {
        this.label = label;
        this.argb = argb;
    }

    public String label() {
        return label;
    }

    public int argb() {
        return argb;
    }

    public int voile() {
        return (argb & 0x00FFFFFF) | 0x55000000;
    }
}
