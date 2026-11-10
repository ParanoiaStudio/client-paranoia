package gg.paranoia.client.modules;

import gg.paranoia.client.module.ColorSetting;
import gg.paranoia.client.module.BooleanSetting;
import gg.paranoia.client.module.EnumSetting;
import gg.paranoia.client.module.Module;
import gg.paranoia.client.module.ModuleCategory;
import gg.paranoia.client.net.ParanoiaUsers;
import net.minecraft.text.MutableText;
import net.minecraft.text.Style;
import net.minecraft.text.Text;
import net.minecraft.text.TextColor;

import java.util.UUID;

public final class BadgeModule extends Module {
    private static BadgeModule instance;

    public enum Symbol {
        LOSANGE("Losange", "◆"),
        ETOILE("Etoile", "★"),
        POINT("Point", "●"),
        LETTRE("Lettre P", "P");

        private final String label;
        private final String glyph;

        Symbol(String label, String glyph) {
            this.label = label;
            this.glyph = glyph;
        }

        public String label() {
            return label;
        }

        public String glyph() {
            return glyph;
        }
    }

    private final BooleanSetting inTab =
        add(new BooleanSetting("tab", "Dans la liste des joueurs", true));
    private final BooleanSetting onNameTag =
        add(new BooleanSetting("nametag", "Au-dessus de la tete", true));
    private final EnumSetting<Symbol> symbol = add(new EnumSetting<>(
        "symbol", "Signe", Symbol.LOSANGE, Symbol.values(), Symbol::label));
    private final ColorSetting color =
        add(new ColorSetting("color", "Couleur", 0xFFB07CFF));

    private String prefix = "";
    private Style prefixStyle = Style.EMPTY;
    private Symbol builtFrom;
    private int builtColor;

    public BadgeModule() {
        super("badge", "Badge Paranoia", ModuleCategory.VISUEL, true);
        describe("Badge des joueurs Paranoia dans la liste et au-dessus des tetes.");
        instance = this;
    }

    public static BadgeModule instance() {
        return instance;
    }

    public boolean inTab() {
        return inTab.get();
    }

    public boolean onNameTag() {
        return onNameTag.get();
    }

    private void ensurePrefix() {
        Symbol current = symbol.get();
        int argb = color.argb();
        if (current == builtFrom && argb == builtColor) {
            return;
        }

        builtFrom = current;
        builtColor = argb;
        prefix = current.glyph() + " ";
        prefixStyle = Style.EMPTY.withColor(TextColor.fromRgb(argb & 0x00FFFFFF));
    }

    public static Text decorate(Text name, UUID uuid, boolean tab) {
        BadgeModule module = instance();
        if (module == null || !module.enabled() || name == null) {
            return name;
        }
        if (!(tab ? module.inTab() : module.onNameTag())) {
            return name;
        }
        if (!ParanoiaUsers.isUser(uuid)) {
            return name;
        }

        module.ensurePrefix();
        MutableText badge = Text.literal(module.prefix);
        badge.setStyle(module.prefixStyle);
        return badge.append(name);
    }
}
