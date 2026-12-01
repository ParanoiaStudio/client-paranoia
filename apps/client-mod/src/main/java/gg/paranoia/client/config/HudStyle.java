package gg.paranoia.client.config;

public enum HudStyle {

    EPURE("Épuré", BackgroundStyle.NONE, 0, 0x000000, 0f, 0x000000, 0f, 0x000000, 0f, 1.00f, true),

    FEATHER("Feather", BackgroundStyle.ROUNDED, 5, 0x000000, 0.40f, 0x000000, 0f, 0x000000, 0f, 1.00f, false),

    NOCTURNE("Nocturne", BackgroundStyle.ROUNDED, 5, 0x232532, 0.85f, 0x3F424D, 1.00f, 0x000000, 0f, 1.00f, false),

    VERRE("Verre", BackgroundStyle.ROUNDED, 5, 0x161826, 0.45f, 0xFFFFFF, 0.14f, 0xFFFFFF, 0.22f, 1.00f, false);

    private final String label;
    private final BackgroundStyle shape;
    private final int radius;
    private final int panelRgb;
    private final float panelAlpha;
    private final int borderRgb;
    private final float borderAlpha;
    private final int edgeRgb;
    private final float edgeAlpha;
    private final float opacity;
    private final boolean textShadow;

    HudStyle(
        String label,
        BackgroundStyle shape,
        int radius,
        int panelRgb,
        float panelAlpha,
        int borderRgb,
        float borderAlpha,
        int edgeRgb,
        float edgeAlpha,
        float opacity,
        boolean textShadow) {
        this.label = label;
        this.shape = shape;
        this.radius = radius;
        this.panelRgb = panelRgb;
        this.panelAlpha = panelAlpha;
        this.borderRgb = borderRgb;
        this.borderAlpha = borderAlpha;
        this.edgeRgb = edgeRgb;
        this.edgeAlpha = edgeAlpha;
        this.opacity = opacity;
        this.textShadow = textShadow;
    }

    public String label() {
        return label;
    }

    public BackgroundStyle shape() {
        return shape;
    }

    public int radius() {
        return radius;
    }

    public boolean hasBorder() {
        return borderAlpha > 0f;
    }

    public boolean hasEdge() {
        return edgeAlpha > 0f;
    }

    public int panelArgb(float moduleOpacity) {
        return argb(panelRgb, panelAlpha * opacity * moduleOpacity);
    }

    public int borderArgb(float moduleOpacity) {
        return argb(borderRgb, borderAlpha * opacity * moduleOpacity);
    }

    public int edgeArgb(float moduleOpacity) {
        return argb(edgeRgb, edgeAlpha * opacity * moduleOpacity);
    }

    private static int argb(int rgb, float alpha) {
        int a = Math.round(Math.max(0f, Math.min(1f, alpha)) * 255f);
        return (a << 24) | (rgb & 0x00FFFFFF);
    }

    public float opacity() {
        return opacity;
    }

    public boolean textShadow() {
        return textShadow;
    }
}
