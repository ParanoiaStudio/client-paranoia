package gg.paranoia.client.modules;

import gg.paranoia.client.diag.Rate;
import gg.paranoia.client.module.Module;
import gg.paranoia.client.module.ModuleCategory;
import gg.paranoia.client.module.SliderSetting;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

public final class BlockEntityCullingModule extends Module {
    private static final int ORDINARY_DISTANCE = 64;

    private static BlockEntityCullingModule instance;

    private final SliderSetting distance = add(new SliderSetting(
        "distance", "Blocs animes au-dela de", 32, 8, 64, 4, " blocs"));

    private final Rate skipped = new Rate();

    public static int skippedPerSecond() {
        BlockEntityCullingModule module = instance;
        return module == null ? 0 : module.skipped.perSecond();
    }

    public static void beginTick() {
        BlockEntityCullingModule module = instance;
        if (module != null) {
            module.skipped.tick();
        }
    }

    public BlockEntityCullingModule() {
        super("blockEntityCulling", "Alleger les blocs animes", ModuleCategory.OPTIMISATION, false);
        describe("Cesse de dessiner coffres et bannieres au-dela d'une distance.");
        instance = this;
    }

    public static boolean active() {
        BlockEntityCullingModule module = instance;
        return module != null && module.enabled();
    }

    public static boolean shouldSkip(BlockEntity blockEntity, Vec3d camera, int vanillaDistance) {
        BlockEntityCullingModule module = instance;
        if (module == null || !module.enabled() || blockEntity == null || camera == null) {
            return false;
        }

        if (vanillaDistance > ORDINARY_DISTANCE) {
            return false;
        }

        int limit = module.distance.getInt();
        BlockPos pos = blockEntity.getPos();

        double dx = pos.getX() + 0.5 - camera.x;
        double dy = pos.getY() + 0.5 - camera.y;
        double dz = pos.getZ() + 0.5 - camera.z;

        boolean skip = dx * dx + dy * dy + dz * dz > (double) limit * limit;
        if (skip) {
            module.skipped.hit();
        }
        return skip;
    }
}
