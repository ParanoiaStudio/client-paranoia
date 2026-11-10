package gg.paranoia.client.platform.impl;

import gg.paranoia.client.ParanoiaClient;
import net.fabricmc.api.ClientModInitializer;

public final class VersionEntrypoint implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        ParanoiaClient.start(new PlatformImpl());
    }
}
