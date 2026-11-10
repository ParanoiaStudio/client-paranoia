package gg.paranoia.client.cosmetics;

import gg.paranoia.client.platform.Platforms;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.util.Identifier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.atomic.AtomicBoolean;

public final class CosmeticTextures {
    private static final Logger LOGGER = LoggerFactory.getLogger("ParanoiaClient/Textures");

    private static final int MAX_BYTES = 4 * 1024 * 1024;

    private static final int MAX_PIXELS = 2048 * 1024;

    private static final long UNUSED_TTL_MILLIS = 60_000;

    private static final long RETRY_DELAY_MILLIS = 120_000;

    private static final Map<String, Entry> entries = new ConcurrentHashMap<>();

    private static final HttpClient HTTP = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(10))
        .followRedirects(HttpClient.Redirect.NEVER)
        .build();

    private static final ExecutorService WORKER = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "Paranoia/Textures");
        thread.setDaemon(true);
        return thread;
    });

    private CosmeticTextures() {
    }

    private static final class Entry {
        volatile Identifier id;

        volatile long lastUsed = System.currentTimeMillis();

        volatile long retryAfter;

        final AtomicBoolean loading = new AtomicBoolean();
    }

    public static Identifier get(String url) {
        if (url == null || url.isEmpty()) {
            return null;
        }

        Entry entry = entries.computeIfAbsent(url, key -> new Entry());
        long now = System.currentTimeMillis();
        entry.lastUsed = now;

        if (entry.id == null && now >= entry.retryAfter && entry.loading.compareAndSet(false, true)) {
            submit(url, entry);
        }

        return entry.id;
    }

    private static void submit(String url, Entry entry) {
        try {
            WORKER.execute(() -> load(url, entry));
        } catch (RejectedExecutionException ignored) {
            entry.loading.set(false);
        }
    }

    public static void sweep() {
        long now = System.currentTimeMillis();

        for (Iterator<Map.Entry<String, Entry>> it = entries.entrySet().iterator(); it.hasNext(); ) {
            Entry entry = it.next().getValue();

            if (entry.loading.get() || now - entry.lastUsed < UNUSED_TTL_MILLIS) {
                continue;
            }

            Identifier id = entry.id;
            it.remove();
            if (id != null) {
                onRenderThread(() -> Platforms.get().unregisterCosmeticTexture(id));
            }
        }
    }

    public static int liveCount() {
        int live = 0;
        for (Entry entry : entries.values()) {
            if (entry.id != null) {
                live++;
            }
        }
        return live;
    }

    public static void clear() {
        for (Iterator<Map.Entry<String, Entry>> it = entries.entrySet().iterator(); it.hasNext(); ) {
            Identifier id = it.next().getValue().id;
            it.remove();
            if (id != null) {
                onRenderThread(() -> Platforms.get().unregisterCosmeticTexture(id));
            }
        }
    }


    private static void load(String url, Entry entry) {
        try {
            NativeImage image = decode(url, download(url));
            onRenderThread(() -> publish(url, entry, image));
        } catch (InterruptedException err) {
            Thread.currentThread().interrupt();
            fail(entry, url, err);
        } catch (Exception err) {
            fail(entry, url, err);
        }
    }

    private static byte[] download(String url) throws IOException, InterruptedException {
        URI uri = URI.create(url);
        if (!"https".equalsIgnoreCase(uri.getScheme())) {
            throw new IOException("Adresse non securisee: " + url);
        }

        HttpResponse<byte[]> response = HTTP.send(
            HttpRequest.newBuilder(uri)
                .timeout(Duration.ofSeconds(20))
                .header("accept", "image/png,image/*")
                .header("user-agent", "ParanoiaClient")
                .GET()
                .build(),
            HttpResponse.BodyHandlers.ofByteArray());

        if (response.statusCode() != 200) {
            throw new IOException("Reponse " + response.statusCode());
        }

        byte[] body = response.body();
        if (body.length > MAX_BYTES) {
            throw new IOException("Image trop lourde: " + body.length + " octets");
        }
        return body;
    }

    private static NativeImage decode(String url, byte[] body) throws IOException {
        NativeImage image = NativeImage.read(body);

        long pixels = (long) image.getWidth() * image.getHeight();
        if (pixels > MAX_PIXELS) {
            image.close();
            throw new IOException(
                "Image trop grande: " + image.getWidth() + "x" + image.getHeight());
        }

        LOGGER.debug("Texture chargee: {} ({}x{})", url, image.getWidth(), image.getHeight());
        return image;
    }

    private static void publish(String url, Entry entry, NativeImage image) {
        if (entries.get(url) != entry || entry.id != null) {
            image.close();
            entry.loading.set(false);
            return;
        }

        try {
            entry.id = Platforms.get().registerCosmeticTexture(pathFor(url), image);
        } catch (RuntimeException err) {
            image.close();
            LOGGER.warn("Texture refusee par le jeu ({}): {}", url, err.getMessage());
            entry.retryAfter = System.currentTimeMillis() + RETRY_DELAY_MILLIS;
        } finally {
            entry.loading.set(false);
        }
    }

    private static void fail(Entry entry, String url, Exception err) {
        LOGGER.debug("Texture indisponible ({}): {}", url, err.getMessage());
        entry.retryAfter = System.currentTimeMillis() + RETRY_DELAY_MILLIS;
        entry.loading.set(false);
    }


    private static void onRenderThread(Runnable action) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null) {
            return;
        }
        client.execute(action);
    }

    private static String pathFor(String url) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(url.getBytes(java.nio.charset.StandardCharsets.UTF_8));

            StringBuilder path = new StringBuilder("cosmetics/");
            for (int i = 0; i < 16; i++) {
                path.append(Character.forDigit((hash[i] >> 4) & 0xF, 16));
                path.append(Character.forDigit(hash[i] & 0xF, 16));
            }
            return path.toString();
        } catch (NoSuchAlgorithmException err) {
            throw new IllegalStateException(err);
        }
    }
}
