/**
 * Animation de respiration du joueur 3D (skinview3d).
 */
import { PlayerAnimation, type PlayerObject } from "skinview3d";

export class BreathingAnimation extends PlayerAnimation {
	private static readonly BREATH_RATE = 1.6;

	protected animate(player: PlayerObject): void {
		const t = this.progress;
		const breath = Math.sin(t * BreathingAnimation.BREATH_RATE);

		const chest = breath * 0.018;
		player.skin.body.scale.set(1 + chest, 1 + chest * 0.6, 1 + chest * 1.4);

		const armBase = Math.PI * 0.02;
		const armSwing = breath * 0.045;
		player.skin.leftArm.rotation.z = armBase + armSwing;
		player.skin.rightArm.rotation.z = -armBase - armSwing;
		player.skin.leftArm.rotation.x = Math.sin(t * 0.8 + 1.2) * 0.015;
		player.skin.rightArm.rotation.x = Math.sin(t * 0.8 + 3.4) * 0.015;

		player.skin.head.rotation.x = -breath * 0.025;
		player.skin.head.rotation.y = Math.sin(t * 0.35) * 0.12;

		player.skin.leftLeg.rotation.x = 0;
		player.skin.rightLeg.rotation.x = 0;

		const capeBase = Math.PI * 0.06;
		player.cape.rotation.x = capeBase + Math.sin(t * BreathingAnimation.BREATH_RATE - 0.6) * 0.02;
	}
}
