package gg.paranoia.client.config;

public enum BackgroundStyle {
    AUTO("Automatique"),
    NONE("Aucun"),
    SOLID("Plein"),
    ROUNDED("Arrondi"),
    OUTLINE("Contour");

    private final String label;

    BackgroundStyle(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
