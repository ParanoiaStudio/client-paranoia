// Pont vers skinview3d (chargé en global par skinview3d.bundle.js).

function breathing() {
  const RATE = 1.6;
  class Breathing extends globalThis.skinview3d.PlayerAnimation {
    animate(player) {
      const t = this.progress;
      const breath = Math.sin(t * RATE);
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
      player.cape.rotation.x = Math.PI * 0.06 + Math.sin(t * RATE - 0.6) * 0.02;
    }
  }
  return new Breathing();
}

export function create_viewer(canvas, container) {
  const viewer = new globalThis.skinview3d.SkinViewer({ canvas, width: 300, height: 400, alpha: true });
  viewer.fov = 70;
  viewer.zoom = 0.9;
  viewer.autoRotate = false;
  viewer.autoRotateSpeed = 1.4;
  viewer.renderer.setClearColor(0x000000, 0);
  viewer.controls.enableZoom = false;
  viewer.controls.minPolarAngle = Math.PI / 2;
  viewer.controls.maxPolarAngle = Math.PI / 2;
  viewer.animation = breathing();
  viewer.skinQueue = Promise.resolve();
  viewer.capeQueue = Promise.resolve();
  viewer.observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0 && !viewer.disposed) viewer.setSize(width, height);
    }
  });
  viewer.observer.observe(container);
  return viewer;
}

export function set_skin(viewer, url) {
  viewer.skinQueue = viewer.skinQueue.catch(() => {}).then(() => {
    if (viewer.disposed) return;
    return viewer.loadSkin(url).catch(() => { if (!viewer.disposed) viewer.resetSkin(); });
  });
}

export function set_cape(viewer, url) {
  viewer.capeQueue = viewer.capeQueue.catch(() => {}).then(() => {
    if (viewer.disposed) return;
    if (!url) return viewer.resetCape();
    return viewer.loadCape(url).catch(() => { if (!viewer.disposed) viewer.resetCape(); });
  });
}

export function set_turntable(viewer, on) {
  viewer.autoRotate = on;
}

export function dispose_viewer(viewer) {
  viewer.disposed = true;
  viewer.observer.disconnect();
  viewer.dispose();
}
