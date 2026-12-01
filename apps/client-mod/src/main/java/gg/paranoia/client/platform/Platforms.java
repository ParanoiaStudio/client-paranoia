package gg.paranoia.client.platform;

public final class Platforms {
    private static ClientPlatform current;

    private Platforms() {
    }

    public static void install(ClientPlatform platform) {
        if (current != null) {
            throw new IllegalStateException("plateforme deja installee");
        }
        current = platform;
    }

    public static boolean installed() {
        return current != null;
    }

    public static ClientPlatform get() {
        if (current == null) {
            throw new IllegalStateException(
                "aucune plateforme installee: le point d'entree de version n'a pas ete appele");
        }
        return current;
    }
}
