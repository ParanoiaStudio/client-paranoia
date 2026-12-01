package gg.paranoia.client;

import gg.paranoia.client.cosmetics.CosmeticCapes;
import gg.paranoia.client.cosmetics.CosmeticTextures;
import gg.paranoia.client.cosmetics.CosmeticsRegistry;
import gg.paranoia.client.hud.HudRegistry;
import gg.paranoia.client.hud.elements.ArmorHud;
import gg.paranoia.client.hud.elements.AttackChargeHud;
import gg.paranoia.client.hud.elements.CoordinatesHud;
import gg.paranoia.client.hud.elements.CpsHud;
import gg.paranoia.client.hud.elements.DirectionHud;
import gg.paranoia.client.combat.CombatTracker;
import gg.paranoia.client.hud.elements.ComboHud;
import gg.paranoia.client.hud.elements.DiagnosticsHud;
import gg.paranoia.client.hud.elements.KeystrokesHud;
import gg.paranoia.client.hud.elements.PingHud;
import gg.paranoia.client.hud.elements.ReachHud;
import gg.paranoia.client.hud.elements.EffectsHud;
import gg.paranoia.client.hud.elements.FpsHud;
import gg.paranoia.client.hud.elements.InfoHud;
import gg.paranoia.client.hud.elements.ShieldHud;
import gg.paranoia.client.hud.elements.TotemHud;
import gg.paranoia.client.menu.MenuController;
import gg.paranoia.client.title.TitleController;
import gg.paranoia.client.module.KeySetting;
import gg.paranoia.client.modules.BadgeModule;
import gg.paranoia.client.modules.BlockEntityCullingModule;
import gg.paranoia.client.modules.BrightnessModule;
import gg.paranoia.client.modules.HudAppearanceModule;
import gg.paranoia.client.modules.ColorHitModule;
import gg.paranoia.client.modules.CrosshairModule;
import gg.paranoia.client.modules.CrystalCleanupModule;
import gg.paranoia.client.modules.EntityCullingModule;
import gg.paranoia.client.modules.FocusFpsModule;
import gg.paranoia.client.modules.HitIndicatorModule;
import gg.paranoia.client.modules.MenuAccueilModule;
import gg.paranoia.client.modules.MenuKeyModule;
import gg.paranoia.client.modules.ParticleBudgetModule;
import gg.paranoia.client.menu.ParanoiaMenu;
import gg.paranoia.client.net.ModulePolicy;
import gg.paranoia.client.net.ParanoiaUsers;
import gg.paranoia.client.net.PolicyPayload;
import gg.paranoia.client.net.PresenceService;
import gg.paranoia.client.net.UsersPayload;
import gg.paranoia.client.net.ServerTpsTracker;
import gg.paranoia.client.platform.ClientPlatform;
import gg.paranoia.client.platform.Platforms;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayConnectionEvents;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayNetworking;
import net.fabricmc.fabric.api.networking.v1.PayloadTypeRegistry;
import net.minecraft.client.MinecraftClient;
import org.lwjgl.glfw.GLFW;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class ParanoiaClient {
    public static final String MOD_ID = "paranoia_client";

    private static final Logger LOGGER = LoggerFactory.getLogger("ParanoiaClient");
    private static final HudRegistry REGISTRY = new HudRegistry();
    private static final MenuController CONTROLLER = new MenuController(REGISTRY);
    private static final TitleController TITLE = new TitleController();
    private static final PresenceService PRESENCE = new PresenceService();

    private static boolean menuKeyDown;

    private ParanoiaClient() {
    }

    public static void start(ClientPlatform platform) {
        Platforms.install(platform);

        REGISTRY.register(new CoordinatesHud());
        REGISTRY.register(new DirectionHud());
        REGISTRY.register(new ArmorHud());
        REGISTRY.register(new InfoHud());
        REGISTRY.register(new FpsHud());
        REGISTRY.register(new CpsHud());
        REGISTRY.register(new PingHud());
        REGISTRY.register(new AttackChargeHud());
        REGISTRY.register(new TotemHud());
        REGISTRY.register(new ShieldHud());
        REGISTRY.register(new EffectsHud());
        REGISTRY.register(new DiagnosticsHud());
        REGISTRY.register(new ReachHud());
        REGISTRY.register(new ComboHud());
        REGISTRY.register(new KeystrokesHud());
        REGISTRY.register(new HudAppearanceModule());
        REGISTRY.register(new BrightnessModule());
        REGISTRY.register(new ColorHitModule());
        REGISTRY.register(new CrosshairModule());
        REGISTRY.register(new HitIndicatorModule());
        REGISTRY.register(new CrystalCleanupModule());
        REGISTRY.register(new BadgeModule());
        REGISTRY.register(new ParticleBudgetModule());
        REGISTRY.register(new FocusFpsModule());
        REGISTRY.register(new EntityCullingModule());
        REGISTRY.register(new BlockEntityCullingModule());
        REGISTRY.register(new MenuKeyModule());
        REGISTRY.register(new MenuAccueilModule());

        REGISTRY.load();

        // Le seul endroit d'ou l'ATH est dessine. Sans cette ligne, les
        // elements s'enregistrent, s'affichent en mode edition dans le menu, se
        // sauvegardent -- et ne paraissent jamais en jeu.
        platform.registerHudRenderer(REGISTRY::renderInGame);

        ClientTickEvents.END_CLIENT_TICK.register(ParanoiaClient::pollMenuKey);
        ClientTickEvents.START_CLIENT_TICK.register(client -> {
            CombatTracker.tick();
            ParticleBudgetModule.beginTick();
            EntityCullingModule.beginTick();
            BlockEntityCullingModule.beginTick();
        });
        registerPolicyChannel();

        PRESENCE.start();

        LOGGER.info(
            "Paranoia Client demarre pour Minecraft {} ({} modules)",
            platform.minecraftVersion(), REGISTRY.all().size());
    }

    private static void pollMenuKey(MinecraftClient client) {
        if (client == null || client.getWindow() == null) {
            return;
        }

        long window = client.getWindow().getHandle();

        KeySetting.tick(window);
        if (KeySetting.isCapturing()) {
            menuKeyDown = true;
            return;
        }

        int code = MenuKeyModule.code();
        if (code == KeySetting.NONE) {
            menuKeyDown = false;
            return;
        }

        boolean down = GLFW.glfwGetKey(window, code) == GLFW.GLFW_PRESS;

        if (down && !menuKeyDown) {
            toggleMenu(client);
        }
        menuKeyDown = down;
    }

    private static void toggleMenu(MinecraftClient client) {
        if (client.currentScreen instanceof ParanoiaMenu) {
            client.setScreen(null);
            return;
        }

        if (client.currentScreen == null) {
            client.setScreen(Platforms.get().createMenuScreen(CONTROLLER));
        }
    }

    private static void registerPolicyChannel() {
        PayloadTypeRegistry.playS2C().register(PolicyPayload.ID, PolicyPayload.CODEC);

        ClientPlayNetworking.registerGlobalReceiver(
            PolicyPayload.ID,
            (payload, context) -> context.client().execute(
                () -> ModulePolicy.apply(REGISTRY, payload.json())));

        PayloadTypeRegistry.playS2C().register(UsersPayload.ID, UsersPayload.CODEC);
        ClientPlayNetworking.registerGlobalReceiver(
            UsersPayload.ID,
            (payload, context) -> context.client().execute(
                () -> ParanoiaUsers.apply(payload.json())));

        ClientPlayConnectionEvents.DISCONNECT.register((handler, client) -> {
            ModulePolicy.clear(REGISTRY);
            ServerTpsTracker.reset();
            ParanoiaUsers.clear();
            CosmeticsRegistry.clear();
            CosmeticCapes.clear();
            CosmeticTextures.clear();
        });
    }

    public static HudRegistry registry() {
        return REGISTRY;
    }

    public static MenuController controller() {
        return CONTROLLER;
    }

    public static TitleController titleController() {
        return TITLE;
    }

    /** Le service de presence, pour l'ecran d'accueil qui en montre l'etat. */
    public static PresenceService presence() {
        return PRESENCE;
    }
}
