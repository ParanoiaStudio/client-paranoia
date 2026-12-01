package gg.paranoia.client.render;

import net.minecraft.client.gui.DrawContext;

public final class Shapes {
    private static final int MAX_RADIUS = 12;

    private static final int[][] INSETS = new int[MAX_RADIUS + 1][];

    static {
        for (int r = 0; r <= MAX_RADIUS; r++) {
            int[] rows = new int[r];
            for (int j = 0; j < r; j++) {
                double dy = r - j - 0.5;
                rows[j] = (int) Math.round(r - Math.sqrt((double) r * r - dy * dy));
            }
            INSETS[r] = rows;
        }
    }

    private Shapes() {
    }

    public static int fitRadius(int radius, int width, int height) {
        int limit = Math.min(width, height) / 2;
        return Math.max(0, Math.min(Math.min(radius, MAX_RADIUS), limit));
    }

    public static int topInset(int radius, int width, int height) {
        int r = fitRadius(radius, width, height);
        return r == 0 ? 0 : INSETS[r][0];
    }

    public static void rounded(
        DrawContext context, int x, int y, int width, int height, int radius, int color) {
        rounded(context, x, y, width, height, radius, radius, color);
    }

    public static void rounded(
        DrawContext context, int x, int y, int width, int height,
        int radiusTop, int radiusBottom, int color) {
        if (width <= 0 || height <= 0) {
            return;
        }

        int top = fitRadius(radiusTop, width, height);
        int bottom = fitRadius(radiusBottom, width, height);
        if (top == 0 && bottom == 0) {
            context.fill(x, y, x + width, y + height, color);
            return;
        }

        int debut = 0;
        int retrait = insetAt(0, height, top, bottom);
        for (int j = 1; j <= height; j++) {
            int suivant = j == height ? -1 : insetAt(j, height, top, bottom);
            if (suivant != retrait) {
                context.fill(x + retrait, y + debut, x + width - retrait, y + j, color);
                debut = j;
                retrait = suivant;
            }
        }
    }

    private static int insetAt(int row, int height, int top, int bottom) {
        if (row < top) {
            return INSETS[top][row];
        }
        if (row >= height - bottom) {
            return INSETS[bottom][height - 1 - row];
        }
        return 0;
    }

    public static void roundedOutline(
        DrawContext context, int x, int y, int width, int height, int radius, int color) {
        if (width <= 0 || height <= 0) {
            return;
        }

        int r = fitRadius(radius, width, height);

        int debut = 0;
        int retrait = 0;
        int epaisseur = 0;
        boolean plein = false;

        for (int j = 0; j <= height; j++) {
            int suivantRetrait = -1;
            int suivantEpaisseur = -1;
            boolean suivantPlein = false;

            if (j < height) {
                int[] rows = INSETS[r];
                int above;
                if (j < r) {
                    suivantRetrait = rows[j];
                    above = j == 0 ? width : rows[j - 1];
                } else if (j >= height - r) {
                    int k = height - 1 - j;
                    suivantRetrait = rows[k];
                    above = k == 0 ? width : rows[k - 1];
                } else {
                    suivantRetrait = 0;
                    above = 0;
                }

                suivantEpaisseur = Math.max(above - suivantRetrait, 1);
                suivantPlein = 2 * suivantEpaisseur >= width - 2 * suivantRetrait;
            }

            boolean rupture = j > 0
                && (suivantRetrait != retrait
                    || suivantEpaisseur != epaisseur
                    || suivantPlein != plein);
            if (rupture) {
                bande(context, x, y + debut, y + j, width, retrait, epaisseur, plein, color);
                debut = j;
            }

            retrait = suivantRetrait;
            epaisseur = suivantEpaisseur;
            plein = suivantPlein;
        }
    }

    private static void bande(
        DrawContext context, int x, int yDebut, int yFin, int width,
        int retrait, int epaisseur, boolean plein, int color) {
        if (plein) {
            context.fill(x + retrait, yDebut, x + width - retrait, yFin, color);
            return;
        }
        context.fill(x + retrait, yDebut, x + retrait + epaisseur, yFin, color);
        context.fill(x + width - retrait - epaisseur, yDebut, x + width - retrait, yFin, color);
    }
}
