package gg.paranoia.client.combat;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.ClientPlayerEntity;
import net.minecraft.util.hit.HitResult;

public final class CombatTracker {
    private static final long COMBO_TIMEOUT_MILLIS = 4000;

    private static final float SWING_THRESHOLD = 0.2f;

    private static float lastProgress = 1f;
    private static double lastReach;
    private static double bestReach;
    private static double totalReach;
    private static int reachSamples;
    private static int combo;
    private static int bestCombo;
    private static long lastHitAt;

    private CombatTracker() {
    }

    public static void tick() {
        MinecraftClient client = MinecraftClient.getInstance();
        ClientPlayerEntity player = client == null ? null : client.player;
        if (player == null) {
            reset();
            return;
        }

        long now = System.currentTimeMillis();
        if (combo > 0 && now - lastHitAt > COMBO_TIMEOUT_MILLIS) {
            combo = 0;
        }

        float progress = player.getAttackCooldownProgress(0f);
        boolean frappe = lastProgress > SWING_THRESHOLD && progress <= SWING_THRESHOLD;
        lastProgress = progress;

        if (!frappe || client.crosshairTarget == null
            || client.crosshairTarget.getType() != HitResult.Type.ENTITY) {
            return;
        }

        lastReach = player.getEyePos().distanceTo(client.crosshairTarget.getPos());
        bestReach = Math.max(bestReach, lastReach);
        totalReach += lastReach;
        reachSamples++;

        combo++;
        bestCombo = Math.max(bestCombo, combo);
        lastHitAt = now;
    }

    private static void reset() {
        lastProgress = 1f;
        combo = 0;
    }

    public static void clear() {
        lastReach = 0;
        bestReach = 0;
        totalReach = 0;
        reachSamples = 0;
        combo = 0;
        bestCombo = 0;
    }

    public static double lastReach() {
        return lastReach;
    }

    public static double averageReach() {
        return reachSamples == 0 ? 0 : totalReach / reachSamples;
    }

    public static double bestReach() {
        return bestReach;
    }

    public static int combo() {
        return combo;
    }

    public static int bestCombo() {
        return bestCombo;
    }
}
