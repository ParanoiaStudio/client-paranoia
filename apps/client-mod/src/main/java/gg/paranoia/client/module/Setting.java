package gg.paranoia.client.module;

import com.google.gson.JsonElement;

public abstract class Setting<T> {
    private final String id;
    private final String label;
    protected T value;

    protected Setting(String id, String label, T defaultValue) {
        this.id = id;
        this.label = label;
        this.value = defaultValue;
    }

    public String id() {
        return id;
    }

    public String label() {
        return label;
    }

    public T value() {
        return value;
    }

    public void set(T value) {
        this.value = value;
    }

    public abstract JsonElement toJson();

    public abstract void fromJson(JsonElement json);
}
