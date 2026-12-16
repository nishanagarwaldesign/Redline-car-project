import { Group, PerspectiveCamera, Scene, Spherical, Vector3, type WebGLRenderer } from 'three';

import { createCamera, fovForAspect } from './camera';
import { createEnvironment, createLighting, type Lighting } from './lighting';
import { createGround, type Ground } from './ground';

/** A camera position written the way the beats describe it: aim, then orbit. */
export interface Framing {
  /** The point the camera looks at. Mutable: some beats track a moving part. */
  readonly target: Vector3;
  /** Distance from the target. */
  readonly radius: number;
  /** Azimuth around Y, in radians. 0 looks down +X. */
  readonly azimuth: number;
  /** Elevation above the horizon, in radians. */
  readonly elevation: number;
}

/**
 * Everything that exists before the car arrives: the scene graph, the camera,
 * the lights, the floor, and the group the car is eventually parented to.
 */
export class Stage {
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera = createCamera();
  readonly lighting: Lighting;
  readonly ground: Ground;

  /** The car's parent. Flipped vertically to draw the floor reflection. */
  readonly carGroup = new Group();

  /** Viewport size in CSS pixels. */
  width = 0;
  height = 0;
  /** The field of view before any speed or game widening is added. */
  baseFov: number;

  /** The point the camera is looking at, damped towards the beat's target. */
  readonly aimPoint = new Vector3(0, 0.5, 0);

  private readonly offset = new Vector3();

  constructor(private readonly renderer: WebGLRenderer) {
    createEnvironment(this.scene, renderer);
    this.lighting = createLighting(this.scene);
    this.ground = createGround(this.scene);

    this.scene.add(this.carGroup);
    // The camera is in the graph so the wordmark planes can be parented to it.
    this.scene.add(this.camera);

    this.baseFov = this.camera.fov;
    this.resize();
  }

  resize(): void {
    this.width = innerWidth;
    this.height = innerHeight;
    this.renderer.setSize(this.width, this.height, false);

    this.camera.aspect = this.width / this.height;
    this.baseFov = fovForAspect(this.camera.aspect);
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  /** True on layouts where the copy sits over the car rather than beside it. */
  get isNarrow(): boolean {
    return this.width < 760;
  }

  /** True on layouts wide enough to push the car off-centre for the copy. */
  get isWide(): boolean {
    return this.width >= 900;
  }

  /**
   * Places the camera on an orbit around a point.
   *
   * The aim point is damped rather than snapped, so a beat change moves the
   * camera's attention smoothly even when the scroll position jumps; the
   * orbit itself is already smooth because the timeline damps it.
   */
  aim(orbit: Spherical, target: Vector3, dt: number): void {
    this.aimPoint.lerp(target, 1 - Math.exp(-16 * dt));
    this.camera.position.copy(this.aimPoint).add(this.offset.setFromSpherical(orbit));
    this.camera.lookAt(this.aimPoint);
  }

  /** Puts the aim point somewhere without easing, for the first frame. */
  snapAim(target: Vector3): void {
    this.aimPoint.copy(target);
  }

  /**
   * Nudges the rendered frustum so the car sits clear of the copy, without
   * moving the camera and so without changing the perspective.
   *
   * `heroness` is 1 while the hero is on screen and falls to 0 half a beat
   * into the tour. The hero pushes the car further right and lower, because
   * the headline and the facts strip both need the space; the tour needs
   * less, because the copy column is narrower than the headline.
   */
  applyViewOffset(heroness: number, game = 0): void {
    // In the chase the car belongs in the middle of the screen: there is
    // no copy column to make room for.
    const shiftX = this.isWide ? this.width * (0.11 + 0.03 * heroness) * (1 - game) : 0;
    const shiftY = this.isNarrow
      ? this.height * 0.2 * (1 - heroness) - this.height * 0.09 * heroness
      : -this.height * 0.03 - this.height * 0.05 * heroness;

    this.camera.setViewOffset(this.width, this.height, -shiftX, shiftY, this.width, this.height);
    this.camera.updateProjectionMatrix();
  }
}
