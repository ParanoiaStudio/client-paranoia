package gg.paranoia.client.cosmetics;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class CosmeticsRegistry {
    private static volatile Map<UUID, List<String>> worn = Map.of();

    private CosmeticsRegistry() {
    }

    public static void apply(Map<UUID, List<String>> equipped) {
        worn = Map.copyOf(equipped);
    }

    public static List<String> equippedBy(UUID uuid) {
        if (uuid == null) {
            return List.of();
        }
        return worn.getOrDefault(uuid, List.of());
    }

    public static void clear() {
        worn = Map.of();
    }
}
