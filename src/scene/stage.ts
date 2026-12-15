import { Group, PerspectiveCamera, Scene, Spherical, Vector3, type WebGLRenderer } from 'three';

import { createCamera, fovForAspect } from './camera';
import { createEnvironment, createLighting, type Lighting } from './lighting';
import { createGround, type Ground } from './ground';

/** A camera position written the way the beats describe it: aim, then orbit. */
export interface Framing {
  /** The point the camera looks at. */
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

  private readonly spherical = new Spherical();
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
   * Points the camera at a framing. `azimuthOffset` is added to the orbit
   * angle, which is how the idle sway and the drag control both move the
   * camera without rewriting the beat's framing.
   */
  apply(framing: Framing, azimuthOffset = 0): void {
    this.spherical.setFromVector3(
      this.offset.set(
        Math.cos(framing.elevation) * Math.cos(framing.azimuth),
        Math.sin(framing.elevation),
        Math.cos(framing.elevation) * Math.sin(framing.azimuth),
      ).multiplyScalar(framing.radius),
    );
    this.spherical.theta += azimuthOffset;
    // Never below the floor, never straight overhead.
    this.spherical.phi = Math.min(Math.PI / 2 - 0.03, Math.max(0.08, this.spherical.phi));

    this.camera.position.copy(framing.target).add(this.offset.setFromSpherical(this.spherical));
    this.camera.lookAt(framing.target);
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
  applyViewOffset(heroness: number): void {
    const shiftX = this.isWide ? this.width * (0.11 + 0.03 * heroness) : 0;
    const shiftY = this.isNarrow
      ? this.height * 0.2 * (1 - heroness) - this.height * 0.09 * heroness
      : -this.height * 0.03 - this.height * 0.05 * heroness;

    this.camera.setViewOffset(this.width, this.height, -shiftX, shiftY, this.width, this.height);
    this.camera.updateProjectionMatrix();
  }
}
