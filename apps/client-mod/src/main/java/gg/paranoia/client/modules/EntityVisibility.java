package gg.paranoia.client.modules;

import net.minecraft.client.MinecraftClient;
import net.minecraft.entity.Entity;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.BlockView;
import net.minecraft.world.World;

import java.util.function.BiFunction;
import java.util.function.Function;

final class EntityVisibility {
    static final long DECOR_HIDDEN_MILLIS = 250;

    static final long DECOR_VISIBLE_MILLIS = 750;

    static final long LIVING_HIDDEN_MILLIS = 50;

    static final long LIVING_VISIBLE_MILLIS = 200;

    private static final int BUDGET_PER_TICK = 24;

    private static final int SLOTS = 2048;

    private static final int[] slotEntity = new int[SLOTS];
    private static final long[] slotCheckedAt = new long[SLOTS];
    private static final boolean[] slotVisible = new boolean[SLOTS];

    private static final int LIVING_BUDGET_PER_TICK = 32;

    private static int budget = BUDGET_PER_TICK;
    private static int livingBudget = LIVING_BUDGET_PER_TICK;

    private static Vec3d camera = Vec3d.ZERO;
    private static double cameraAtX = Double.NaN;
    private static double cameraAtY = Double.NaN;
    private static double cameraAtZ = Double.NaN;

    private EntityVisibility() {
    }

    static void beginTick() {
        budget = BUDGET_PER_TICK;
        livingBudget = LIVING_BUDGET_PER_TICK;
    }

    static boolean visible(
        Entity entity, boolean living, double cameraX, double cameraY, double cameraZ) {
        MinecraftClient client = MinecraftClient.getInstance();
        World world = client == null ? null : client.world;
        if (world == null) {
            return true;
        }

        int id = entity.getId();
        int slot = slotOf(id);
        boolean mine = slotCheckedAt[slot] != 0 && slotEntity[slot] == id;
        long now = System.currentTimeMillis();

        if (mine && now - slotCheckedAt[slot] < ttl(living, slotVisible[slot])) {
            return slotVisible[slot];
        }

        if (living) {
            if (livingBudget <= 0) {
                return !mine || slotVisible[slot];
            }
            livingBudget--;
        } else {
            if (budget <= 0) {
                return !mine || slotVisible[slot];
            }
            budget--;
        }

        boolean answer = reachable(world, entity, camera(cameraX, cameraY, cameraZ));

        slotEntity[slot] = id;
        slotCheckedAt[slot] = now;
        slotVisible[slot] = answer;
        return answer;
    }

    private static long ttl(boolean living, boolean wasVisible) {
        if (living) {
            return wasVisible ? LIVING_VISIBLE_MILLIS : LIVING_HIDDEN_MILLIS;
        }
        return wasVisible ? DECOR_VISIBLE_MILLIS : DECOR_HIDDEN_MILLIS;
    }

    private static int slotOf(int id) {
        return (id ^ (id >>> 16)) & (SLOTS - 1);
    }

    private static Vec3d camera(double x, double y, double z) {
        if (x != cameraAtX || y != cameraAtY || z != cameraAtZ) {
            cameraAtX = x;
            cameraAtY = y;
            cameraAtZ = z;
            camera = new Vec3d(x, y, z);
        }
        return camera;
    }

    private static boolean reachable(World world, Entity entity, Vec3d from) {
        Box box = entity.getBoundingBox();

        if (clear(world, from, box.getCenter())) {
            return true;
        }

        double minX = box.minX + 0.01;
        double minY = box.minY + 0.01;
        double minZ = box.minZ + 0.01;
        double maxX = box.maxX - 0.01;
        double maxY = box.maxY - 0.01;
        double maxZ = box.maxZ - 0.01;

        for (int corner = 0; corner < 8; corner++) {
            boolean high = corner < 4;
            Vec3d point = new Vec3d(
                (corner & 1) == 0 ? minX : maxX,
                high ? maxY : minY,
                (corner & 2) == 0 ? minZ : maxZ);
            if (clear(world, from, point)) {
                return true;
            }
        }
        return false;
    }

    private static boolean clear(World world, Vec3d from, Vec3d to) {
        Boolean blocked = BlockView.raycast(from, to, world, OPAQUE_STOP, MISS);
        return blocked == null || !blocked;
    }

    private static final BiFunction<World, BlockPos, Boolean> OPAQUE_STOP =
        (world, pos) -> world.getBlockState(pos).isOpaqueFullCube() ? Boolean.TRUE : null;

    private static final Function<World, Boolean> MISS = world -> Boolean.FALSE;
}
