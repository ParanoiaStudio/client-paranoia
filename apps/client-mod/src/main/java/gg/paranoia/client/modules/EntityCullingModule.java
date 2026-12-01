package gg.paranoia.client.modules;

import gg.paranoia.client.diag.Rate;
import gg.paranoia.client.module.BooleanSetting;
import gg.paranoia.client.module.Module;
import gg.paranoia.client.module.ModuleCategory;
import gg.paranoia.client.module.SliderSetting;
import net.minecraft.entity.Entity;
import net.minecraft.entity.ExperienceOrbEntity;
import net.minecraft.entity.ItemEntity;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.decoration.ArmorStandEntity;
import net.minecraft.entity.player.PlayerEntity;

public final class EntityCullingModule extends Module {
    private static EntityCullingModule instance;

    private final SliderSetting itemDistance = add(new SliderSetting(
        "items", "Objets au sol au-dela de", 32, 8, 128, 4, " blocs"));

    private final SliderSetting orbDistance = add(new SliderSetting(
        "orbs", "Orbes d'experience au-dela de", 24, 8, 128, 4, " blocs"));

    private final BooleanSetting cullArmorStands = add(new BooleanSetting(
        "armorStands", "Inclure les porte-armures", false));

    private final SliderSetting armorStandDistance = add(new SliderSetting(
        "armorStandsDistance", "Porte-armures au-dela de", 48, 8, 128, 4, " blocs"));

    private final BooleanSetting occlusion = add(new BooleanSetting(
        "occlusion", "Ignorer ce qui est derriere un mur", false));

    private final SliderSetting occlusionDistance = add(new SliderSetting(
        "occlusionDistance", "Occlusion au-dela de", 12, 4, 64, 2, " blocs"));

    private final BooleanSetting occludeLiving = add(new BooleanSetting(
        "occludeLiving", "Inclure joueurs et creatures", false));

    private final SliderSetting livingDistance = add(new SliderSetting(
        "livingDistance", "Joueurs et creatures au-dela de", 20, 8, 64, 2, " blocs"));

    private final Rate skipped = new Rate();

    public static int skippedPerSecond() {
        EntityCullingModule module = instance;
        return module == null ? 0 : module.skipped.perSecond();
    }

    public static void beginTick() {
        EntityCullingModule module = instance;
        if (module != null) {
            module.skipped.tick();
        }
        EntityVisibility.beginTick();
    }

    public EntityCullingModule() {
        super("entityCulling", "Alleger le decor lointain", ModuleCategory.OPTIMISATION, false);
        describe("Ignore les entites hors du champ de vision.");
        instance = this;
    }

    public static boolean active() {
        EntityCullingModule module = instance;
        return module != null && module.enabled();
    }

    public static boolean shouldSkip(
        Entity entity, double squaredDistance, double cameraX, double cameraY, double cameraZ) {
        EntityCullingModule module = instance;
        if (module == null || !module.enabled() || entity == null) {
            return false;
        }

        boolean skip = decide(module, entity, squaredDistance, cameraX, cameraY, cameraZ);
        if (skip) {
            module.skipped.hit();
        }
        return skip;
    }

    private static boolean decide(
        EntityCullingModule module, Entity entity, double squaredDistance,
        double cameraX, double cameraY, double cameraZ) {

        if (entity instanceof ArmorStandEntity) {
            return module.cullArmorStands.get()
                && (beyond(squaredDistance, module.armorStandDistance.getInt())
                    || hidden(module, entity, false, squaredDistance, module.occlusionDistance.getInt(),
                        cameraX, cameraY, cameraZ));
        }

        if (entity instanceof PlayerEntity || entity instanceof LivingEntity) {
            return module.occludeLiving.get()
                && hidden(module, entity, true, squaredDistance, module.livingDistance.getInt(),
                    cameraX, cameraY, cameraZ);
        }

        if (!(entity instanceof ExperienceOrbEntity || entity instanceof ItemEntity)) {
            return false;
        }

        return beyond(squaredDistance, entity instanceof ExperienceOrbEntity
                ? module.orbDistance.getInt()
                : module.itemDistance.getInt())
            || hidden(module, entity, false, squaredDistance, module.occlusionDistance.getInt(),
                cameraX, cameraY, cameraZ);
    }

    private static boolean hidden(
        EntityCullingModule module, Entity entity, boolean living,
        double squaredDistance, int minimumBlocks,
        double cameraX, double cameraY, double cameraZ) {
        if (!module.occlusion.get() || !beyond(squaredDistance, minimumBlocks)) {
            return false;
        }
        return !EntityVisibility.visible(entity, living, cameraX, cameraY, cameraZ);
    }

    private static boolean beyond(double squaredDistance, int blocks) {
        return squaredDistance > (double) blocks * blocks;
    }
}
