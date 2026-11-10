package gg.paranoia.client.net;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

public final class ParanoiaApi {
    private static final String DEFAULT_BASE_URL = "https://api.paranoiastudio.fr";

    private static final String MOJANG_JOIN_URL =
        "https://sessionserver.mojang.com/session/minecraft/join";

    private static final AtomicInteger REQUESTS = new AtomicInteger();

    public static int requestCount() {
        return REQUESTS.get();
    }

    private final String baseUrl;
    private final HttpClient http;

    public ParanoiaApi() {
        String configured = System.getProperty("paranoia.api", DEFAULT_BASE_URL).trim();
        this.baseUrl = configured.endsWith("/")
            ? configured.substring(0, configured.length() - 1)
            : configured;

        this.http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();
    }

    public record Token(String value, int expiresInSeconds) {
    }

    public record Lookup(Set<UUID> users, Map<UUID, List<String>> cosmetics) {
    }

    public record CatalogItem(String id, String type, String textureUrl) {
    }

    public static final class ApiException extends IOException {
        private final int status;

        ApiException(int status, String message) {
            super(message);
            this.status = status;
        }

        public int status() {
            return status;
        }

        public boolean requiresReauthentication() {
            return status == 401;
        }
    }

    public String beginChallenge() throws IOException, InterruptedException {
        JsonObject body = post("/v1/auth/begin", "{}", null);
        return string(body, "serverId");
    }

    public void joinMojangSession(String accessToken, UUID profileId, String serverId)
        throws IOException, InterruptedException {
        JsonObject payload = new JsonObject();
        payload.addProperty("accessToken", accessToken);
        payload.addProperty("selectedProfile", profileId.toString().replace("-", ""));
        payload.addProperty("serverId", serverId);

        HttpResponse<String> response = send(
            request(URI.create(MOJANG_JOIN_URL))
                .header("content-type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(payload.toString()))
                .build());

        if (response.statusCode() != 204 && response.statusCode() != 200) {
            throw new ApiException(response.statusCode(), "Jointure Mojang refusee");
        }
    }

    public Token completeChallenge(String username, String serverId)
        throws IOException, InterruptedException {
        JsonObject payload = new JsonObject();
        payload.addProperty("username", username);
        payload.addProperty("serverId", serverId);

        JsonObject body = post("/v1/auth/complete", payload.toString(), null);
        return new Token(string(body, "token"), integer(body, "expiresIn", 43200));
    }

    public int heartbeat(String token) throws IOException, InterruptedException {
        JsonObject body = post("/v1/presence/heartbeat", "{}", token);
        return integer(body, "intervalSeconds", 30);
    }

    public Lookup lookup(String token, Collection<UUID> uuids)
        throws IOException, InterruptedException {
        JsonArray array = new JsonArray();
        for (UUID uuid : uuids) {
            array.add(uuid.toString());
        }

        JsonObject payload = new JsonObject();
        payload.add("uuids", array);

        JsonObject body = post("/v1/users/lookup", payload.toString(), token);
        return new Lookup(parseUsers(body), parseCosmetics(body));
    }

    public List<CatalogItem> catalog() throws IOException, InterruptedException {
        HttpResponse<String> response =
            send(request(URI.create(baseUrl + "/v1/cosmetics/catalog")).GET().build());

        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new ApiException(response.statusCode(), "Catalogue indisponible");
        }

        JsonElement parsed = JsonParser.parseString(response.body());
        if (!parsed.isJsonArray()) {
            throw new ApiException(response.statusCode(), "Catalogue illisible");
        }

        List<CatalogItem> items = new ArrayList<>();
        for (JsonElement element : parsed.getAsJsonArray()) {
            if (!element.isJsonObject()) {
                continue;
            }
            JsonObject item = element.getAsJsonObject();

            String id = optional(item, "id");
            String type = optional(item, "type");
            String texture = optional(item, "textureUrl");
            if (texture == null) {
                texture = optional(item, "previewUrl");
            }

            if (id != null && type != null && texture != null) {
                items.add(new CatalogItem(id, type, texture));
            }
        }
        return List.copyOf(items);
    }

    private static String optional(JsonObject body, String key) {
        JsonElement element = body.get(key);
        return element != null && element.isJsonPrimitive() ? element.getAsString() : null;
    }

    private static Set<UUID> parseUsers(JsonObject body) {
        if (!body.has("users") || !body.get("users").isJsonArray()) {
            return Set.of();
        }

        List<UUID> parsed = new ArrayList<>();
        for (JsonElement element : body.getAsJsonArray("users")) {
            UUID uuid = uuid(element);
            if (uuid != null) {
                parsed.add(uuid);
            }
        }
        return Set.copyOf(parsed);
    }

    private static Map<UUID, List<String>> parseCosmetics(JsonObject body) {
        if (!body.has("cosmetics") || !body.get("cosmetics").isJsonObject()) {
            return Map.of();
        }

        Map<UUID, List<String>> parsed = new HashMap<>();
        for (Map.Entry<String, JsonElement> entry : body.getAsJsonObject("cosmetics").entrySet()) {
            UUID uuid;
            try {
                uuid = UUID.fromString(entry.getKey());
            } catch (IllegalArgumentException ignored) {
                continue;
            }

            if (!entry.getValue().isJsonArray()) {
                continue;
            }

            List<String> worn = new ArrayList<>();
            for (JsonElement item : entry.getValue().getAsJsonArray()) {
                if (item.isJsonPrimitive()) {
                    worn.add(item.getAsString());
                }
            }

            if (!worn.isEmpty()) {
                parsed.put(uuid, List.copyOf(worn));
            }
        }
        return Map.copyOf(parsed);
    }

    private static UUID uuid(JsonElement element) {
        if (!element.isJsonPrimitive()) {
            return null;
        }
        try {
            return UUID.fromString(element.getAsString());
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    private JsonObject post(String path, String body, String token)
        throws IOException, InterruptedException {
        HttpRequest.Builder builder = request(URI.create(baseUrl + path))
            .header("content-type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body));

        if (token != null) {
            builder.header("authorization", "Bearer " + token);
        }

        HttpResponse<String> response = send(builder.build());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new ApiException(
                response.statusCode(), "Reponse " + response.statusCode() + " sur " + path);
        }

        JsonElement parsed = JsonParser.parseString(response.body());
        if (!parsed.isJsonObject()) {
            throw new ApiException(response.statusCode(), "Reponse illisible sur " + path);
        }
        return parsed.getAsJsonObject();
    }

    private HttpRequest.Builder request(URI uri) {
        return HttpRequest.newBuilder(uri)
            .timeout(Duration.ofSeconds(15))
            .header("accept", "application/json")
            .header("user-agent", "ParanoiaClient");
    }

    private HttpResponse<String> send(HttpRequest request)
        throws IOException, InterruptedException {
        REQUESTS.incrementAndGet();
        return http.send(request, HttpResponse.BodyHandlers.ofString());
    }

    private static String string(JsonObject body, String key) throws ApiException {
        JsonElement element = body.get(key);
        if (element == null || !element.isJsonPrimitive()) {
            throw new ApiException(200, "Champ " + key + " absent de la reponse");
        }
        return element.getAsString();
    }

    private static int integer(JsonObject body, String key, int fallback) {
        JsonElement element = body.get(key);
        if (element == null || !element.isJsonPrimitive()) {
            return fallback;
        }
        try {
            return element.getAsInt();
        } catch (NumberFormatException ignored) {
            return fallback;
        }
    }
}
