package gg.paranoia.client.cosmetics;

import net.minecraft.util.Identifier;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.BiFunction;

public final class CosmeticCapes {
    private record Patched(Object source, Identifier cape, Object result) {
    }

    private static final Map<UUID, Patched> cache = new ConcurrentHashMap<>();

    private CosmeticCapes() {
    }

    public static Identifier capeFor(UUID uuid) {
        List<String> worn = CosmeticsRegistry.equippedBy(uuid);
        if (worn.isEmpty()) {
            return null;
        }

        for (String item : worn) {
            String texture = CosmeticsCatalog.capeTexture(item);
            if (texture != null) {
                return CosmeticTextures.get(texture);
            }
        }
        return null;
    }

    public static <T> T patched(UUID uuid, T vanilla, BiFunction<T, Identifier, T> withCape) {
        if (uuid == null || vanilla == null) {
            return vanilla;
        }

        Identifier cape = capeFor(uuid);
        if (cape == null) {
            cache.remove(uuid);
            return vanilla;
        }

        Patched known = cache.get(uuid);
        if (known != null && known.source() == vanilla && known.cape().equals(cape)) {
            @SuppressWarnings("unchecked")
            T reused = (T) known.result();
            return reused;
        }

        T built = withCape.apply(vanilla, cape);
        cache.put(uuid, new Patched(vanilla, cape, built));
        return built;
    }

    public static void clear() {
        cache.clear();
    }
}
