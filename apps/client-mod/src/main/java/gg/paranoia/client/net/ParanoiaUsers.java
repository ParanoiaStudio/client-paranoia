package gg.paranoia.client.net;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

public final class ParanoiaUsers {
    private static final Logger LOGGER = LoggerFactory.getLogger("ParanoiaClient/Users");

    private static volatile Set<UUID> serverUsers = Set.of();
    private static volatile Set<UUID> apiUsers = Set.of();

    private ParanoiaUsers() {
    }

    public static boolean isUser(UUID uuid) {
        return uuid != null && (apiUsers.contains(uuid) || serverUsers.contains(uuid));
    }

    public static int count() {
        if (serverUsers.isEmpty()) {
            return apiUsers.size();
        }

        Set<UUID> union = new HashSet<>(apiUsers);
        union.addAll(serverUsers);
        return union.size();
    }

    public static void applyFromApi(Set<UUID> users) {
        apiUsers = Set.copyOf(users);
    }

    public static void apply(String json) {
        Set<UUID> parsed = parse(json);
        if (parsed == null) {
            LOGGER.warn("Liste des utilisateurs illisible, ignoree");
            return;
        }

        serverUsers = parsed;
    }

    public static void clear() {
        serverUsers = Set.of();
    }

    private static Set<UUID> parse(String json) {
        try {
            JsonElement root = JsonParser.parseString(json);
            if (!root.isJsonObject()) {
                return null;
            }

            JsonObject object = root.getAsJsonObject();
            if (!object.has("users") || !object.get("users").isJsonArray()) {
                return null;
            }

            JsonArray array = object.getAsJsonArray("users");
            Set<UUID> parsed = new HashSet<>();
            for (JsonElement element : array) {
                if (!element.isJsonPrimitive()) {
                    continue;
                }
                try {
                    parsed.add(UUID.fromString(element.getAsString()));
                } catch (IllegalArgumentException ignored) {
                }
            }
            return Set.copyOf(parsed);
        } catch (RuntimeException err) {
            return null;
        }
    }
}
