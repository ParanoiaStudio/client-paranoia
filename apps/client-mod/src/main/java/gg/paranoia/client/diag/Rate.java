package gg.paranoia.client.diag;

public final class Rate {
    private int accumulating;
    private int perSecond;
    private long windowStart = System.currentTimeMillis();

    public void hit() {
        accumulating++;
    }

    public void hit(int count) {
        accumulating += count;
    }

    public void tick() {
        long now = System.currentTimeMillis();
        if (now - windowStart < 1000) {
            return;
        }
        windowStart = now;
        perSecond = accumulating;
        accumulating = 0;
    }

    public int perSecond() {
        return perSecond;
    }
}
