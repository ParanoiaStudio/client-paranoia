package gg.paranoia.client.title;

import gg.paranoia.client.ParanoiaClient;
import gg.paranoia.client.menu.MenuTheme;
import gg.paranoia.client.modules.MenuAccueilModule;
import gg.paranoia.client.platform.Platforms;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.CubeMapRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.RotatingCubeMapRenderer;
import net.minecraft.client.gui.screen.ConfirmLinkScreen;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.screen.multiplayer.MultiplayerScreen;
import net.minecraft.client.gui.screen.option.OptionsScreen;
import net.minecraft.client.gui.screen.world.SelectWorldScreen;
import net.minecraft.util.Identifier;
import org.slf4j.LoggerFactory;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

public final class TitleController {
    private static final String BOUTIQUE =
        System.getProperty("paranoia.boutique", "https://paranoiastudio.fr/boutique").trim();

    public enum Action {
        SOLO,
        MULTI,
        PARANOIA,
        BOUTIQUE,
        OPTIONS,
        TEINTE,
        PANORAMA,
        QUITTER,
    }

    private record Bouton(
        Action action, String label, String icone,
        int x, int y, int w, int h, boolean boutique) {
    }


    private static final int BARRE_L = 200;
    private static final int BARRE_H = 20;
    private static final int ECART = 4;
    private static final int DEMI_L = (BARRE_L - ECART) / 2;
    private static final int CARRE = 20;
    private static final int PAS_CARRE = 23;

    private static final int BARRE = 0xFF13151B;
    private static final int BARRE_SURVOL = 0xFF1E2129;
    private static final int BARRE_BORD = 0x1FE9E9ED;
    private static final int VERT_FOND = 0xFF101E12;
    private static final int VERT_FOND_SURVOL = 0xFF17301C;
    private static final int VERT_BORD = 0xFF2A4A38;
    private static final int VERT = 0xFF5BD98A;

    private static final Identifier LOGO =
        Identifier.of("paranoia_client", "textures/gui/title/logo.png");

    private static final int LOGO_TEXTURE_L = 176;
    private static final int LOGO_TEXTURE_H = 122;
    private static final int LOGO_L = LOGO_TEXTURE_L / 2;
    private static final int LOGO_H = LOGO_TEXTURE_H / 2;

    private static final int ICONE_TEXTURE = 32;
    private static final int ICONE = ICONE_TEXTURE / 2;
    private static final int BLANC = 0xFFFFFFFF;

    private static Identifier icone(String nom) {
        return Identifier.of("paranoia_client", "textures/gui/title/icone/" + nom + ".png");
    }


    private final List<Bouton> boutons = new ArrayList<>();

    private Screen ecran;
    private int width;
    private int height;
    private TextRenderer font;
    private int mouseX;
    private int mouseY;

    private final Set<String> signale = new HashSet<>();

    private Panorama monte;
    private CubeMapRenderer cube;
    private RotatingCubeMapRenderer panorama;

    public void attache(Screen ecran) {
        this.ecran = ecran;
    }

    public void setViewport(int width, int height, TextRenderer font) {
        this.width = width;
        this.height = height;
        this.font = font;
    }

    public void onClosed() {
        rendLeCube();
    }


    public void render(DrawContext context, int mouseX, int mouseY) {
        this.mouseX = mouseX;
        this.mouseY = mouseY;

        MinecraftClient client = MinecraftClient.getInstance();
        Teinte teinte = teinte();

        fond(context, client);
        dispose();
        logo(context);

        for (Bouton bouton : boutons) {
            dessine(context, bouton, teinte);
        }

        pastilleCompte(context, client, teinte);
        pied(context);
    }

    private void fond(DrawContext context, MinecraftClient client) {
        if (!panoramaDessine(context, client)) {
            context.fill(0, 0, width, height, MenuTheme.WINDOW);
            return;
        }
        context.fill(0, 0, width, height, MenuTheme.BACKDROP);
    }

    private boolean panoramaDessine(DrawContext context, MinecraftClient client) {
        try {
            RotatingCubeMapRenderer rendu = panorama(client);
            if (rendu == null) {
                return false;
            }
            rendu.render(context, width, height, true);
            return true;
        } catch (RuntimeException echec) {
            signale("panorama pas encore pret", echec);
            return false;
        }
    }

    private void rendLeCube() {
        if (cube != null) {
            cube.close();
            cube = null;
            panorama = null;
            monte = null;
        }
    }

    private RotatingCubeMapRenderer panorama(MinecraftClient client) {
        Panorama choisi = panoramaChoisi();
        if (panorama != null && choisi == monte) {
            return panorama;
        }

        for (int face = 0; face < 6; face++) {
            client.getTextureManager().getTexture(Identifier.of(
                choisi.cubeMap().getNamespace(),
                choisi.cubeMap().getPath() + "_" + face + ".png"));
        }

        CubeMapRenderer neuf = new CubeMapRenderer(choisi.cubeMap());
        neuf.registerTextures(client.getTextureManager());
        RotatingCubeMapRenderer tournant = new RotatingCubeMapRenderer(neuf);
        tournant.registerTextures(client.getTextureManager());

        if (cube != null) {
            cube.close();
        }
        cube = neuf;
        panorama = tournant;
        monte = choisi;
        return panorama;
    }

    private void logo(DrawContext context) {
        int haut = Math.max(4, height / 2 - 76 - LOGO_H / 2);

        try {
            Platforms.get().drawTexture(context, LOGO,
                (width - LOGO_L) / 2, haut, LOGO_L, LOGO_H,
                LOGO_TEXTURE_L, LOGO_TEXTURE_H, BLANC);
        } catch (RuntimeException echec) {
            signale("logo pas encore pret", echec);
            MenuTheme.centered(context, font, "PARANOIA", 0, width,
                haut + LOGO_H / 2, MenuTheme.TEXT);
        }
    }

    private void dessine(DrawContext context, Bouton bouton, Teinte teinte) {
        boolean survole = MenuTheme.inside(
            mouseX, mouseY, bouton.x(), bouton.y(), bouton.w(), bouton.h());

        if (bouton.label() == null) {
            if (survole) {
                MenuTheme.panel(context, bouton.x(), bouton.y(), bouton.w(), bouton.h(),
                    MenuTheme.ROW_HOVER);
            }
            dessineIcone(context, bouton.icone(),
                bouton.x() + (bouton.w() - ICONE) / 2,
                bouton.y() + (bouton.h() - ICONE) / 2,
                survole ? teinte.argb() : MenuTheme.TEXT);
            return;
        }

        int fond = bouton.boutique()
            ? (survole ? VERT_FOND_SURVOL : VERT_FOND)
            : (survole ? BARRE_SURVOL : BARRE);
        int bord = bouton.boutique()
            ? VERT_BORD
            : (survole ? teinte.argb() : BARRE_BORD);
        int encre = bouton.boutique() ? VERT : MenuTheme.TEXT;

        MenuTheme.panel(context, bouton.x(), bouton.y(), bouton.w(), bouton.h(), fond);
        MenuTheme.outline(context, bouton.x(), bouton.y(), bouton.w(), bouton.h(), bord);

        int bloc = ICONE + 4 + font.getWidth(bouton.label());
        int x = bouton.x() + (bouton.w() - bloc) / 2;

        dessineIcone(context, bouton.icone(), x, bouton.y() + (bouton.h() - ICONE) / 2, encre);
        MenuTheme.text(context, font, bouton.label(), x + ICONE + 4,
            bouton.y() + (bouton.h() - font.fontHeight) / 2 + 1, encre);
    }

    private void dessineIcone(DrawContext context, String nom, int x, int y, int couleur) {
        try {
            Platforms.get().drawTexture(context, icone(nom), x, y, ICONE, ICONE,
                ICONE_TEXTURE, ICONE_TEXTURE, couleur);
        } catch (RuntimeException echec) {
            signale("icones pas encore pretes", echec);
        }
    }

    private void pastilleCompte(DrawContext context, MinecraftClient client, Teinte teinte) {
        String pseudo = client.getSession().getUsername();
        int largeur = Math.min(140, font.getWidth(pseudo) + 16);
        MenuTheme.panel(context, 8, 8, largeur, 18, MenuTheme.CARD);
        MenuTheme.outline(context, 8, 8, largeur, 18, MenuTheme.CARD_BORDER);
        context.fill(13, 15, 17, 19, teinte.argb());
        MenuTheme.text(context, font, MenuTheme.fit(font, pseudo, largeur - 16),
            21, 13, MenuTheme.TEXT);
    }

    private void pied(DrawContext context) {
        MenuTheme.text(context, font,
            "Paranoia Client - Minecraft " + Platforms.get().minecraftVersion(),
            8, height - 10, MenuTheme.TEXT_DIM);
        MenuTheme.right(context, font, "Non affilie a Mojang",
            0, width - 8, height - 10, MenuTheme.TEXT_DIM);
    }


    private void dispose() {
        boutons.clear();

        int gauche = (width - BARRE_L) / 2;
        int y = height / 2 - 31;

        boutons.add(new Bouton(Action.SOLO, "Solo", "titre-solo",
            gauche, y, BARRE_L, BARRE_H, false));
        y += BARRE_H + ECART;
        boutons.add(new Bouton(Action.MULTI, "Multijoueur", "titre-multi",
            gauche, y, BARRE_L, BARRE_H, false));
        y += BARRE_H + ECART;

        boutons.add(new Bouton(Action.PARANOIA, "Paranoia", "titre-paranoia",
            gauche, y, DEMI_L, BARRE_H, false));
        boutons.add(new Bouton(Action.BOUTIQUE, "Boutique", "titre-boutique",
            gauche + DEMI_L + ECART, y, BARRE_L - DEMI_L - ECART, BARRE_H, true));

        Action[] carres = {
            Action.OPTIONS, Action.PARANOIA, Action.TEINTE, Action.PANORAMA, Action.QUITTER,
        };
        String[] icones = {
            "titre-options", "titre-paranoia", "titre-teinte", "titre-panorama", "titre-quitter",
        };

        int total = (carres.length - 1) * PAS_CARRE + CARRE;
        int x = (width - total) / 2;
        int bas = height - 17 - (CARRE - ICONE) / 2;
        for (int i = 0; i < carres.length; i++) {
            boutons.add(new Bouton(carres[i], null, icones[i], x, bas, CARRE, CARRE, false));
            x += PAS_CARRE;
        }
    }


    public boolean mouseClicked(int button) {
        if (button != 0) {
            return false;
        }

        for (Bouton bouton : boutons) {
            if (MenuTheme.inside(mouseX, mouseY, bouton.x(), bouton.y(), bouton.w(), bouton.h())) {
                execute(bouton.action());
                return true;
            }
        }
        return false;
    }

    private void execute(Action action) {
        MinecraftClient client = MinecraftClient.getInstance();

        switch (action) {
            case SOLO -> client.setScreen(new SelectWorldScreen(ecran));
            case MULTI -> client.setScreen(new MultiplayerScreen(ecran));
            case PARANOIA -> client.setScreen(
                Platforms.get().createMenuScreen(ParanoiaClient.controller()));
            case BOUTIQUE -> ConfirmLinkScreen.open(ecran, BOUTIQUE, true);
            case OPTIONS -> client.setScreen(new OptionsScreen(ecran, client.options));
            case TEINTE -> {
                MenuAccueilModule reglages = MenuAccueilModule.instance();
                if (reglages != null) {
                    reglages.teinteSuivante();
                }
            }
            case PANORAMA -> {
                MenuAccueilModule reglages = MenuAccueilModule.instance();
                if (reglages != null) {
                    reglages.panoramaSuivant();
                }
            }
            case QUITTER -> client.scheduleStop();
        }
    }


    private void signale(String quoi, RuntimeException echec) {
        if (!signale.add(quoi)) {
            return;
        }
        LoggerFactory.getLogger("ParanoiaClient")
            .info("[ACCUEIL] {}: {}", quoi, echec.getMessage());
    }

    private Teinte teinte() {
        MenuAccueilModule reglages = MenuAccueilModule.instance();
        return reglages == null ? Teinte.AMETHYSTE : reglages.teinte();
    }

    private Panorama panoramaChoisi() {
        MenuAccueilModule reglages = MenuAccueilModule.instance();
        return reglages == null ? Panorama.SPAWN : reglages.panorama();
    }
}
