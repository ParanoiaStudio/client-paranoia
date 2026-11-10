package gg.paranoia.client.net;

import java.util.UUID;

public record SessionInfo(String username, UUID profileId, String accessToken) {
    public boolean usable() {
        return username != null
            && !username.isBlank()
            && profileId != null
            && accessToken != null
            && !accessToken.isBlank();
    }
}
