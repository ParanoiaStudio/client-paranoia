package gg.paranoia.client.net;

public final class ServerTpsTracker {
    private static final long MIN_INTERVAL_MS = 500;

    private static final long STALE_AFTER_MS = 15_000;

    private static long lastTimestampMs;
    private static long lastWorldTime;
    private static double tps;
    private static long lastUpdateMs;

    private ServerTpsTracker() {
    }

    public static void onWorldTime(long worldTime) {
        long now = System.currentTimeMillis();

        if (lastTimestampMs == 0) {
            lastTimestampMs = now;
            lastWorldTime = worldTime;
            return;
        }

        long elapsedMs = now - lastTimestampMs;
        long ticks = worldTime - lastWorldTime;
        lastTimestampMs = now;
        lastWorldTime = worldTime;

        if (elapsedMs < MIN_INTERVAL_MS) {
            return;
        }

        if (ticks <= 0) {
            reset();
            return;
        }

        double measured = ticks * 1000.0 / elapsedMs;
        measured = Math.min(measured, 20.0);

        tps = tps == 0 ? measured : tps * 0.7 + measured * 0.3;
        lastUpdateMs = now;
    }

    public static void reset() {
        lastTimestampMs = 0;
        lastWorldTime = 0;
        tps = 0;
        lastUpdateMs = 0;
    }

    public static double tps() {
        if (tps <= 0 || System.currentTimeMillis() - lastUpdateMs > STALE_AFTER_MS) {
            return -1;
        }
        return tps;
    }
}
