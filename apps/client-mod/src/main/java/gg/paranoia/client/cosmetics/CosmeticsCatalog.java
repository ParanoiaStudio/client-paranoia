package gg.paranoia.client.cosmetics;

import gg.paranoia.client.net.ParanoiaApi;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

public final class CosmeticsCatalog {
    private static volatile Map<String, String> capes = Map.of();

    private CosmeticsCatalog() {
    }

    public static void apply(List<ParanoiaApi.CatalogItem> items) {
        Map<String, String> parsed = new HashMap<>();
        for (ParanoiaApi.CatalogItem item : items) {
            if ("cape".equals(item.type())) {
                parsed.put(item.id(), item.textureUrl());
            }
        }
        capes = Map.copyOf(parsed);
    }

    public static String capeTexture(String itemId) {
        return itemId == null ? null : capes.get(itemId);
    }

    public static boolean isEmpty() {
        return capes.isEmpty();
    }
}
