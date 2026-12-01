package gg.paranoia.client.menu;

import net.minecraft.client.gui.DrawContext;

import java.util.Map;

public final class ModuleIcons {
    private static final String[] FALLBACK = {
        "..#####..",
        ".#.....#.",
        "#.....#.#",
        "#....#..#",
        "#...#...#",
        "#.......#",
        "#...#...#",
        ".#.....#.",
        "..#####..",
    };

    private static final Map<String, String[]> ICONS = Map.ofEntries(
        Map.entry("coordinates", new String[] {
            ".........",
            "######...",
            ".........",
            "########.",
            ".........",
            "####.....",
            ".........",
            "#######..",
            ".........",
        }),
        Map.entry("direction", new String[] {
            "....#....",
            "...###...",
            "..#####..",
            ".#######.",
            "....#....",
            "....#....",
            "....#....",
            "....#....",
            "....#....",
        }),
        Map.entry("armor", new String[] {
            ".#######.",
            ".#######.",
            ".#######.",
            ".#######.",
            "..#####..",
            "..#####..",
            "...###...",
            "....#....",
            ".........",
        }),
        Map.entry("info", new String[] {
            "..#####..",
            ".#.....#.",
            "#...#...#",
            "#.......#",
            "#...#...#",
            "#...#...#",
            "#...#...#",
            ".#.....#.",
            "..#####..",
        }),
        Map.entry("brightness", new String[] {
            "....#....",
            ".#.....#.",
            "..#####..",
            ".#######.",
            "#.#####.#",
            ".#######.",
            "..#####..",
            ".#.....#.",
            "....#....",
        }),
        Map.entry("colorhit", new String[] {
            "....#....",
            "....#....",
            "...###...",
            "..#####..",
            ".#######.",
            ".#######.",
            "..#####..",
            "...###...",
            ".........",
        }),
        Map.entry("crosshair", new String[] {
            "....#....",
            "....#....",
            "....#....",
            ".........",
            "###...###",
            ".........",
            "....#....",
            "....#....",
            "....#....",
        }),
        Map.entry("hitindicator", new String[] {
            "##.....##",
            "#.......#",
            ".........",
            ".........",
            "....#....",
            ".........",
            ".........",
            "#.......#",
            "##.....##",
        }),
        Map.entry("cps", new String[] {
            "..#####..",
            ".##...##.",
            ".##...##.",
            ".#######.",
            ".#######.",
            ".#######.",
            ".#######.",
            "..#####..",
            ".........",
        }),
        Map.entry("fps", new String[] {
            ".........",
            ".......##",
            ".......##",
            "....##.##",
            "....##.##",
            ".##.##.##",
            ".##.##.##",
            ".##.##.##",
            "#########",
        }),
        Map.entry("effects", new String[] {
            "...###...",
            "...#.#...",
            "...#.#...",
            "..#####..",
            ".#######.",
            ".#######.",
            ".#######.",
            "..#####..",
            ".........",
        }));

    private ModuleIcons() {
    }

    public static void draw(DrawContext context, String moduleId, int x, int y, int pixel, int color) {
        String[] rows = ICONS.getOrDefault(moduleId, FALLBACK);

        for (int row = 0; row < rows.length; row++) {
            String line = rows[row];
            for (int column = 0; column < line.length(); column++) {
                if (line.charAt(column) != '#') {
                    continue;
                }
                int left = x + column * pixel;
                int top = y + row * pixel;
                context.fill(left, top, left + pixel, top + pixel, color);
            }
        }
    }

    public static int size(int pixel) {
        return 9 * pixel;
    }
}
