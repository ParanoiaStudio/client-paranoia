package gg.paranoia.client.net;

import net.minecraft.network.RegistryByteBuf;
import net.minecraft.network.codec.PacketCodec;
import net.minecraft.network.codec.PacketCodecs;
import net.minecraft.network.packet.CustomPayload;
import net.minecraft.util.Identifier;

public record UsersPayload(String json) implements CustomPayload {
    public static final CustomPayload.Id<UsersPayload> ID =
        new CustomPayload.Id<>(Identifier.of("paranoia", "users"));

    public static final PacketCodec<RegistryByteBuf, UsersPayload> CODEC =
        PacketCodecs.STRING.xmap(UsersPayload::new, UsersPayload::json).cast();

    @Override
    public CustomPayload.Id<? extends CustomPayload> getId() {
        return ID;
    }
}
