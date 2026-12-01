package gg.paranoia.client.modules;

import gg.paranoia.client.module.KeySetting;
import gg.paranoia.client.module.Module;
import gg.paranoia.client.module.ModuleCategory;
import org.lwjgl.glfw.GLFW;

public final class MenuKeyModule extends Module {
    private static MenuKeyModule instance;

    private final KeySetting key = add(new KeySetting(
        "key", "Touche d'ouverture", GLFW.GLFW_KEY_RIGHT_SHIFT));

    public MenuKeyModule() {
        super("menuKey", "Ouverture au clavier", ModuleCategory.PARAMETRES, true);
        describe("Touche qui ouvre ce menu.");
        instance = this;
    }

    public static int code() {
        MenuKeyModule module = instance;
        if (module == null || !module.enabled()) {
            return KeySetting.NONE;
        }
        return module.key.get();
    }
}
