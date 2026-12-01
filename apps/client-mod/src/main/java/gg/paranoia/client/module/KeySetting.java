package gg.paranoia.client.module;

import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;
import org.lwjgl.glfw.GLFW;

public final class KeySetting extends Setting<Integer> {
    private static KeySetting capturing;

    public static final int NONE = -1;

    public KeySetting(String id, String label, int defaultKey) {
        super(id, label, defaultKey);
    }

    public int get() {
        return value;
    }

    public static boolean isCapturing() {
        return capturing != null;
    }

    public boolean waiting() {
        return capturing == this;
    }

    public void beginCapture() {
        capturing = this;
    }

    public static void cancelCapture() {
        capturing = null;
    }

    public static void tick(long window) {
        KeySetting target = capturing;
        if (target == null) {
            return;
        }

        if (GLFW.glfwGetKey(window, GLFW.GLFW_KEY_ESCAPE) == GLFW.GLFW_PRESS) {
            capturing = null;
            return;
        }

        if (GLFW.glfwGetKey(window, GLFW.GLFW_KEY_BACKSPACE) == GLFW.GLFW_PRESS) {
            target.value = NONE;
            capturing = null;
            return;
        }

        for (int code = GLFW.GLFW_KEY_SPACE; code <= GLFW.GLFW_KEY_LAST; code++) {
            if (GLFW.glfwGetKey(window, code) == GLFW.GLFW_PRESS) {
                target.value = code;
                capturing = null;
                return;
            }
        }
    }

    public String display() {
        if (waiting()) {
            return "Appuyez...";
        }
        return nameOf(value);
    }

    public static String nameOf(int code) {
        if (code == NONE) {
            return "Aucune";
        }

        String named = special(code);
        if (named != null) {
            return named;
        }

        String printable = GLFW.glfwGetKeyName(code, 0);
        if (printable != null && !printable.isBlank()) {
            return printable.toUpperCase();
        }
        return "Touche " + code;
    }

    private static String special(int code) {
        return switch (code) {
            case GLFW.GLFW_KEY_SPACE -> "Espace";
            case GLFW.GLFW_KEY_ENTER -> "Entree";
            case GLFW.GLFW_KEY_TAB -> "Tab";
            case GLFW.GLFW_KEY_BACKSPACE -> "Retour";
            case GLFW.GLFW_KEY_INSERT -> "Inser";
            case GLFW.GLFW_KEY_DELETE -> "Suppr";
            case GLFW.GLFW_KEY_RIGHT -> "Droite";
            case GLFW.GLFW_KEY_LEFT -> "Gauche";
            case GLFW.GLFW_KEY_DOWN -> "Bas";
            case GLFW.GLFW_KEY_UP -> "Haut";
            case GLFW.GLFW_KEY_PAGE_UP -> "Page haut";
            case GLFW.GLFW_KEY_PAGE_DOWN -> "Page bas";
            case GLFW.GLFW_KEY_HOME -> "Origine";
            case GLFW.GLFW_KEY_END -> "Fin";
            case GLFW.GLFW_KEY_CAPS_LOCK -> "Verr Maj";
            case GLFW.GLFW_KEY_LEFT_SHIFT -> "Maj gauche";
            case GLFW.GLFW_KEY_RIGHT_SHIFT -> "Maj droite";
            case GLFW.GLFW_KEY_LEFT_CONTROL -> "Ctrl gauche";
            case GLFW.GLFW_KEY_RIGHT_CONTROL -> "Ctrl droit";
            case GLFW.GLFW_KEY_LEFT_ALT -> "Alt gauche";
            case GLFW.GLFW_KEY_RIGHT_ALT -> "Alt droit";
            default -> code >= GLFW.GLFW_KEY_F1 && code <= GLFW.GLFW_KEY_F25
                ? "F" + (code - GLFW.GLFW_KEY_F1 + 1)
                : null;
        };
    }

    @Override
    public JsonElement toJson() {
        return new JsonPrimitive(value);
    }

    @Override
    public void fromJson(JsonElement json) {
        if (json == null || !json.isJsonPrimitive()) {
            return;
        }
        try {
            value = json.getAsInt();
        } catch (NumberFormatException ignored) {
        }
    }
}
