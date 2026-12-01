package gg.paranoia.client.module;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public abstract class Module {
    private final String id;
    private final String name;
    private final ModuleCategory category;
    private final List<Setting<?>> settings = new ArrayList<>();

    private String description = "";

    private boolean enabled;

    private boolean lockedByServer;

    protected Module(String id, String name, ModuleCategory category, boolean enabledByDefault) {
        this.id = id;
        this.name = name;
        this.category = category;
        this.enabled = enabledByDefault;
    }

    protected <S extends Setting<?>> S add(S setting) {
        settings.add(setting);
        return setting;
    }

    public String id() {
        return id;
    }

    public String name() {
        return name;
    }

    protected void describe(String text) {
        this.description = text;
    }

    public String description() {
        return description;
    }

    public ModuleCategory category() {
        return category;
    }

    public List<Setting<?>> settings() {
        return Collections.unmodifiableList(settings);
    }

    public boolean enabled() {
        return enabled && !lockedByServer;
    }

    public boolean enabledByPlayer() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public boolean lockedByServer() {
        return lockedByServer;
    }

    public void setLockedByServer(boolean locked) {
        this.lockedByServer = locked;
    }
}
