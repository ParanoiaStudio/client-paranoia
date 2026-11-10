package gg.paranoia.client.net;

import net.minecraft.network.RegistryByteBuf;
import net.minecraft.network.codec.PacketCodec;
import net.minecraft.network.codec.PacketCodecs;
import net.minecraft.network.packet.CustomPayload;
import net.minecraft.util.Identifier;

public record PolicyPayload(String json) implements CustomPayload {
    public static final CustomPayload.Id<PolicyPayload> ID =
        new CustomPayload.Id<>(Identifier.of("paranoia", "policy"));

    public static final PacketCodec<RegistryByteBuf, PolicyPayload> CODEC =
        PacketCodecs.STRING.xmap(PolicyPayload::new, PolicyPayload::json).cast();

    @Override
    public CustomPayload.Id<? extends CustomPayload> getId() {
        return ID;
    }
}
