package gg.paranoia.client.modules;

import gg.paranoia.client.diag.Rate;
import gg.paranoia.client.module.Module;
import gg.paranoia.client.module.ModuleCategory;
import gg.paranoia.client.module.SliderSetting;

public final class ParticleBudgetModule extends Module {
    private static ParticleBudgetModule instance;

    private final SliderSetting perTick = add(new SliderSetting(
        "perTick", "Particules par tick", 256, 32, 2048, 32));

    private int spawned;

    private final Rate dropped = new Rate();

    public static int droppedPerSecond() {
        ParticleBudgetModule module = instance;
        return module == null ? 0 : module.dropped.perSecond();
    }

    public ParticleBudgetModule() {
        super("particles", "Budget de particules", ModuleCategory.OPTIMISATION, false);
        describe("Plafonne le nombre de particules affichees par tick.");
        instance = this;
    }

    public static void beginTick() {
        ParticleBudgetModule module = instance;
        if (module != null) {
            module.spawned = 0;
            module.dropped.tick();
        }
    }

    public static boolean shouldDrop() {
        ParticleBudgetModule module = instance;
        if (module == null || !module.enabled()) {
            return false;
        }
        boolean refuse = ++module.spawned > module.perTick.getInt();
        if (refuse) {
            module.dropped.hit();
        }
        return refuse;
    }
}
