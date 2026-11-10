/**
 * Aperçu 3D d'un skin et d'une cape (skinview3d), avec rotation optionnelle.
 */
import { useEffect, useRef } from 'react';
import { SkinViewer, IdleAnimation, WalkingAnimation, RunningAnimation } from 'skinview3d';
import { BreathingAnimation } from './BreathingAnimation';

interface SkinViewer3DProps {
  skinUrl?: string;
  capeUrl?: string;
  className?: string;
  animation?: 'breathe' | 'idle' | 'walk' | 'run' | 'none';
  paused?: boolean;
  turntable?: boolean;
  zoom?: number;
}

export function SkinViewer3D({
  skinUrl = "https://mineskin.eu/skin/Steve",
  capeUrl,
  className = "w-full h-full",
  animation = 'breathe',
  paused = false,
  turntable = false,
  zoom = 0.9
}: SkinViewer3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<SkinViewer | null>(null);

  const skinQueue = useRef<Promise<unknown>>(Promise.resolve());
  const capeQueue = useRef<Promise<unknown>>(Promise.resolve());

  const disposed = useRef(false);

  useEffect(() => {
    if (!canvasRef.current || !containerRef.current) return;

    const options: any = {
      canvas: canvasRef.current,
      width: 300,
      height: 400,
      alpha: true
    };
    const viewer = new SkinViewer(options);

    viewer.fov = 70;
    viewer.zoom = 0.9;

    viewer.autoRotate = false;
    viewer.renderer.setClearColor(0x000000, 0);

    viewer.controls.enableZoom = false;
    viewer.controls.minPolarAngle = Math.PI / 2;
    viewer.controls.maxPolarAngle = Math.PI / 2;

    disposed.current = false;
    viewerRef.current = viewer;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === containerRef.current && viewerRef.current) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            viewerRef.current.setSize(width, height);
          }
        }
      }
    });

    resizeObserver.observe(containerRef.current);

    return () => {
      disposed.current = true;
      viewerRef.current = null;
      resizeObserver.disconnect();
      viewer.dispose();
    };
  }, []);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;

    skinQueue.current = skinQueue.current
      .catch(() => {})
      .then(() => {
        if (disposed.current) return;
        return viewer.loadSkin(skinUrl).catch(() => {
          if (!disposed.current) viewer.resetSkin();
        });
      });
  }, [skinUrl]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;

    capeQueue.current = capeQueue.current
      .catch(() => {})
      .then(() => {
        if (disposed.current) return;
        if (!capeUrl) {
          viewer.resetCape();
          return;
        }
        return viewer.loadCape(capeUrl).catch(() => {
          if (!disposed.current) viewer.resetCape();
        });
      });
  }, [capeUrl]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;

    if (animation === 'breathe') {
      viewer.animation = new BreathingAnimation();
    } else if (animation === 'idle') {
      viewer.animation = new IdleAnimation();
    } else if (animation === 'walk') {
      viewer.animation = new WalkingAnimation();
    } else if (animation === 'run') {
      viewer.animation = new RunningAnimation();
    } else {
      viewer.animation = null;
    }
  }, [animation]);

  useEffect(() => {
    if (viewerRef.current) {
      viewerRef.current.zoom = zoom;
    }
  }, [zoom]);

  useEffect(() => {
    if (viewerRef.current) {
      viewerRef.current.renderPaused = paused;
    }
  }, [paused]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    viewer.autoRotate = turntable;
    viewer.autoRotateSpeed = 1.4;
  }, [turntable]);

  return (
    <div ref={containerRef} className={`relative group rounded-2xl overflow-hidden ${className}`}>
      <canvas
        ref={canvasRef}
        className="w-full h-full cursor-grab"
      />
    </div>
  );
}
