package gg.paranoia.client.net;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import gg.paranoia.client.hud.HudRegistry;
import gg.paranoia.client.module.Module;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.HashSet;
import java.util.Set;

public final class ModulePolicy {
    private static final Logger LOGGER = LoggerFactory.getLogger("ParanoiaClient/Policy");

    private ModulePolicy() {
    }

    public static void apply(HudRegistry registry, String json) {
        Set<String> blocked = parseBlocked(json);
        if (blocked == null) {
            LOGGER.warn("Politique serveur illisible, ignoree");
            return;
        }

        for (Module module : registry.all()) {
            module.setLockedByServer(blocked.contains(module.id()));
        }

        LOGGER.info("Politique serveur appliquee: {} module(s) interdit(s)", blocked.size());
    }

    public static void clear(HudRegistry registry) {
        for (Module module : registry.all()) {
            module.setLockedByServer(false);
        }
    }

    private static Set<String> parseBlocked(String json) {
        try {
            JsonElement root = JsonParser.parseString(json);
            if (!root.isJsonObject()) {
                return null;
            }

            JsonObject object = root.getAsJsonObject();
            JsonElement blocked = object.get("blocked");
            if (blocked == null) {
                return Set.of();
            }
            if (!blocked.isJsonArray()) {
                return null;
            }

            Set<String> ids = new HashSet<>();
            JsonArray array = blocked.getAsJsonArray();
            for (JsonElement element : array) {
                if (element.isJsonPrimitive()) {
                    ids.add(element.getAsString());
                }
            }
            return ids;
        } catch (RuntimeException err) {
            return null;
        }
    }
}
