import type { Object3D, WebGLRenderer } from 'three';

import type { Stage } from './stage';
import type { Wordmark } from './wordmark';

export interface FrameConditions {
  /** Skip the reflection on phones, where it costs a second full pass. */
  readonly narrow: boolean;
  /** X-ray, explode and the game each make the reflection read as clutter. */
  readonly xray: number;
  readonly explode: number;
  readonly game: number;
  /**
   * A string that changes whenever anything that casts a shadow has moved.
   * Shadow maps are only re-rendered when it does, which on a page that is
   * still for most of its life means almost never.
   */
  readonly shadowKey: string;
  /**
   * Objects parented to the car but drawn with depth testing off, which the
   * reflection pass must leave out: upside down and in front of everything,
   * they would be annotations floating under the floor.
   */
  readonly hideInMirror?: readonly Object3D[];
}

/** The shadow key from the last frame that re-rendered the shadow map. */
let lastShadowKey: string | null = null;

/**
 * Draws one frame.
 *
 * The floor reflection is a second pass rather than a render target: the car
 * is flipped through y = 0 and drawn first, then the translucent grid plane
 * is drawn over it, then the depth buffer is cleared and the real car is
 * drawn on top. Cheaper than a mirror texture and it stays sharp at any
 * resolution.
 */
export function renderFrame(
  renderer: WebGLRenderer,
  stage: Stage,
  wordmark: Wordmark,
  conditions: FrameConditions,
): void {
  renderer.clear();

  if (shouldMirror(conditions)) {
    const { ground, carGroup } = stage;

    carGroup.scale.y = -1;
    ground.shadowCatcher.visible = false;
    ground.contact.visible = false;
    const wordmarkWasVisible = wordmark.planes.map((plane) => plane.visible);
    for (const plane of wordmark.planes) plane.visible = false;
    const hidden = conditions.hideInMirror ?? [];
    const hiddenWasVisible = hidden.map((object) => object.visible);
    for (const object of hidden) object.visible = false;

    renderer.render(stage.scene, stage.camera);

    carGroup.scale.y = 1;
    ground.shadowCatcher.visible = true;
    ground.contact.visible = true;
    wordmark.planes.forEach((plane, i) => {
      plane.visible = wordmarkWasVisible[i];
    });
    hidden.forEach((object, i) => {
      object.visible = hiddenWasVisible[i];
    });
  }

  // The grid is translucent, so the reflection shows through it.
  renderer.render(stage.ground.floorScene, stage.camera);
  renderer.clearDepth();

  // Marked dirty here and nowhere else. Shadow maps are rendered during the
  // next render() call, and this is the only pass with the car the right way
  // up -- doing it earlier would bake the mirrored car's shadow, which falls
  // below the floor and lands nowhere.
  if (conditions.shadowKey !== lastShadowKey) {
    renderer.shadowMap.needsUpdate = true;
    lastShadowKey = conditions.shadowKey;
  }

  renderer.render(stage.scene, stage.camera);
}

function shouldMirror({ narrow, xray, explode, game }: FrameConditions): boolean {
  return !narrow && xray < 0.6 && explode < 0.3 && game < 0.2;
}

/**
 * Runs a frame callback, pausing entirely while the tab is hidden so a
 * background tab costs no GPU. The delta handed to the callback is clamped,
 * so coming back from a long pause does not jump the simulation.
 */
export function startRenderLoop(frame: (dt: number, elapsed: number) => void): () => void {
  let handle = 0;
  let last = performance.now();
  let elapsed = 0;
  let running = false;

  const tick = (now: number) => {
    handle = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    elapsed += dt;
    frame(dt, elapsed);
  };

  const start = () => {
    if (running) return;
    running = true;
    last = performance.now();
    handle = requestAnimationFrame(tick);
  };

  const stop = () => {
    if (!running) return;
    running = false;
    cancelAnimationFrame(handle);
  };

  const onVisibility = () => (document.hidden ? stop() : start());
  document.addEventListener('visibilitychange', onVisibility);
  start();

  return () => {
    stop();
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
