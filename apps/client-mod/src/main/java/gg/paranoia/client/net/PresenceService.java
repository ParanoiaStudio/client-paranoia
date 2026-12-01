package gg.paranoia.client.net;

import gg.paranoia.client.cosmetics.CosmeticTextures;
import gg.paranoia.client.cosmetics.CosmeticsCatalog;
import gg.paranoia.client.cosmetics.CosmeticsRegistry;
import gg.paranoia.client.platform.Platforms;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.ClientPlayNetworkHandler;
import net.minecraft.client.network.PlayerListEntry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public final class PresenceService {
    private static final Logger LOGGER = LoggerFactory.getLogger("ParanoiaClient/Presence");

    private static final int SAMPLE_INTERVAL_TICKS = 10;

    private static final int INITIAL_DELAY_SECONDS = 5;

    private static final int MAX_BACKOFF_SECONDS = 600;

    private static final long LOOKUP_REFRESH_MILLIS = 120_000;

    private final ParanoiaApi api;
    private final ScheduledExecutorService worker;

    private volatile Set<UUID> visible = Set.of();
    private volatile SessionInfo session;
    private volatile boolean inGame;

    private volatile boolean lookupStale = true;

    private int ticks;

    /**
     * Ce que l'ecran d'accueil affiche a cote du pseudonyme.
     *
     * <p>Ecrit par le fil reseau a chaque cycle, lu par le fil du jeu a chaque
     * image: volatile, donc, comme tout ce qui traverse cette frontiere ici.
     */
    public enum Etat {
        /** Premier cycle pas encore passe: on ne sait pas encore. */
        EN_COURS,
        /** Le service repond et la session est valide. */
        CONNECTE,
        /** Le dernier cycle a echoue. */
        HORS_LIGNE,
    }

    private volatile Etat etat = Etat.EN_COURS;

    /** Etat du fil reseau, jamais touche par le fil du jeu. */
    private String token;
    private int interval = 30;
    private int consecutiveFailures;
    private Set<UUID> lastAsked = Set.of();
    private long lastLookup;

    public PresenceService() {
        this(new ParanoiaApi());
    }

    PresenceService(ParanoiaApi api) {
        this.api = api;
        this.worker = Executors.newSingleThreadScheduledExecutor(runnable -> {
            Thread thread = new Thread(runnable, "Paranoia/Presence");
            thread.setDaemon(true);
            return thread;
        });
    }

    /** L'etat du service, pour qui veut l'afficher. */
    public Etat etat() {
        return etat;
    }

    /**
     * Relance un cycle tout de suite, sans attendre le prochain battement.
     *
     * <p>Pour le joueur qui voit « injoignable » et qui sait, lui, que sa
     * connexion est revenue. Sans cela il attendrait le delai de repli, qui
     * grandit a chaque echec et atteint vite plusieurs minutes.
     *
     * <p>Appele depuis le fil du jeu: on ne touche a rien de l'etat du fil
     * reseau, on se contente de lui donner du travail. Un cycle de plus n'est
     * qu'un battement de plus.
     */
    public void reveille() {
        etat = Etat.EN_COURS;
        try {
            worker.schedule(this::cycle, 0, TimeUnit.SECONDS);
        } catch (java.util.concurrent.RejectedExecutionException ignored) {
            // Le jeu se ferme.
        }
    }

    public void start() {
        ClientTickEvents.END_CLIENT_TICK.register(this::sample);
        worker.schedule(this::cycle, INITIAL_DELAY_SECONDS, TimeUnit.SECONDS);
    }

    private void sample(MinecraftClient client) {
        if (client == null) {
            return;
        }

        if (session == null) {
            var current = client.getSession();
            if (current != null) {
                session = new SessionInfo(
                    current.getUsername(), current.getUuidOrNull(), current.getAccessToken());
            }
        }

        boolean nowInGame = client.world != null;
        if (inGame && !nowInGame) {
            lookupStale = true;
        }
        inGame = nowInGame;

        if (++ticks < SAMPLE_INTERVAL_TICKS) {
            return;
        }
        ticks = 0;

        ClientPlayNetworkHandler handler = client.getNetworkHandler();
        if (handler == null) {
            visible = Set.of();
            return;
        }

        Set<UUID> sampled = new HashSet<>();
        for (PlayerListEntry entry : handler.getPlayerList()) {
            UUID uuid = Platforms.get().profileId(entry);
            if (uuid != null) {
                sampled.add(uuid);
            }
        }
        visible = Set.copyOf(sampled);
    }

    private void cycle() {
        int nextDelay = interval;

        try {
            nextDelay = runOnce();
            consecutiveFailures = 0;
            etat = Etat.CONNECTE;
        } catch (InterruptedException err) {
            Thread.currentThread().interrupt();
            return;
        } catch (Exception err) {
            nextDelay = backoff(err);
            etat = Etat.HORS_LIGNE;
        }

        CosmeticTextures.sweep();

        try {
            worker.schedule(this::cycle, nextDelay, TimeUnit.SECONDS);
        } catch (java.util.concurrent.RejectedExecutionException ignored) {
        }
    }

    private void ensureCatalog() {
        if (!CosmeticsCatalog.isEmpty()) {
            return;
        }

        try {
            CosmeticsCatalog.apply(api.catalog());
        } catch (InterruptedException err) {
            Thread.currentThread().interrupt();
        } catch (Exception err) {
            LOGGER.debug("Catalogue des cosmetiques indisponible: {}", err.getMessage());
        }
    }

    private int runOnce() throws Exception {
        if (!inGame) {
            return interval;
        }

        ensureCatalog();

        SessionInfo current = session;
        if (current == null || !current.usable()) {
            return MAX_BACKOFF_SECONDS;
        }

        if (token == null) {
            token = authenticate(current);
        }

        try {
            interval = api.heartbeat(token);
            refreshUsers();
        } catch (ParanoiaApi.ApiException err) {
            if (!err.requiresReauthentication()) {
                throw err;
            }

            LOGGER.debug("Jeton refuse, nouvelle authentification");
            token = authenticate(current);
            interval = api.heartbeat(token);
            refreshUsers();
        }

        return interval;
    }

    private String authenticate(SessionInfo current) throws Exception {
        String serverId = api.beginChallenge();
        api.joinMojangSession(current.accessToken(), current.profileId(), serverId);

        ParanoiaApi.Token issued = api.completeChallenge(current.username(), serverId);
        LOGGER.info("Authentifie aupres de l'API Paranoia");
        return issued.value();
    }

    private void refreshUsers() throws Exception {
        Set<UUID> asked = visible;
        if (asked.isEmpty()) {
            return;
        }

        long now = System.currentTimeMillis();
        if (!lookupStale
            && asked.equals(lastAsked)
            && now - lastLookup < LOOKUP_REFRESH_MILLIS) {
            return;
        }

        ParanoiaApi.Lookup lookup = api.lookup(token, asked);
        ParanoiaUsers.applyFromApi(lookup.users());
        CosmeticsRegistry.apply(lookup.cosmetics());

        lastAsked = asked;
        lastLookup = now;
        lookupStale = false;
    }

    private int backoff(Exception err) {
        consecutiveFailures++;

        if (err instanceof ParanoiaApi.ApiException failure && failure.requiresReauthentication()) {
            token = null;
        }

        if (consecutiveFailures == 1) {
            LOGGER.warn("API Paranoia injoignable ({}), nouvelles tentatives espacees",
                err.getMessage());
        } else {
            LOGGER.debug("Echec {} aupres de l'API Paranoia", consecutiveFailures, err);
        }

        int delay = interval * (1 << Math.min(consecutiveFailures, 5));
        return Math.min(delay, MAX_BACKOFF_SECONDS);
    }
}
