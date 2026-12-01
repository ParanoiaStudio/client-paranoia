package gg.paranoia.client.modules;

import gg.paranoia.client.module.Module;
import gg.paranoia.client.module.ModuleCategory;

public final class CrystalCleanupModule extends Module {
    private static CrystalCleanupModule instance;

    public CrystalCleanupModule() {
        super("crystalcleanup", "Crystal instantane", ModuleCategory.COMBAT, true);
        describe("Efface le crystal frappe sans attendre le serveur.");
        instance = this;
    }

    public static CrystalCleanupModule instance() {
        return instance;
    }
}
