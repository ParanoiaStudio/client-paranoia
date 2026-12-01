package gg.paranoia.client.module;

public enum ModuleCategory {
    HUD("HUD"),
    VISUEL("Visuel"),
    COMBAT("Combat"),
    OPTIMISATION("Optimisation"),
    PARAMETRES("Parametres");

    private final String label;

    ModuleCategory(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
