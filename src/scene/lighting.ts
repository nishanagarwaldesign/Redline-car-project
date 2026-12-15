import {
  DirectionalLight,
  HemisphereLight,
  PMREMGenerator,
  Scene,
  SpotLight,
  type WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface Lighting {
  /** The sun. Casts the car's one real shadow. */
  readonly key: DirectionalLight;
  /** Fill from above, so shadowed flanks keep some colour. */
  readonly ambient: HemisphereLight;
  /** Overhead spot. Carries the garage boot sequence, then settles low. */
  readonly spot: SpotLight;
}

/**
 * The values the boot sequence ends on. The original ramps every one of
 * these from the dark garage up to the lit studio and then stops touching
 * them, so these are the numbers the finished page actually renders with --
 * not the ones the lights are constructed with.
 */
export const LIT = {
  environmentIntensity: 0.776,
  keyIntensity: 1.5,
  ambientIntensity: 0.5,
  spotIntensity: 18,
} as const;

/**
 * A generated room is used as the environment map rather than an HDRI file:
 * it costs nothing to download and gives the clay body the soft studio
 * reflections the whole look depends on.
 */
export function createEnvironment(scene: Scene, renderer: WebGLRenderer): void {
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  // Dark until the lights come up.
  scene.environmentIntensity = 0.006;
}

export function createLighting(scene: Scene): Lighting {
  const key = new DirectionalLight(0xffffff, 0);
  key.position.set(4, 8, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, {
    left: -5,
    right: 5,
    top: 5,
    bottom: -5,
    near: 1,
    far: 25,
  });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;

  // Sky white over a warm grey floor bounce, so the underside never goes
  // flat black.
  const ambient = new HemisphereLight(0xffffff, 0x8a857c, 0);

  // Angle 0.52 rad with a soft edge: the garage ceiling light. It casts a
  // shadow only while the shutter is up; once the studio lights are on the
  // key light owns the shadow and this one stops casting.
  const spot = new SpotLight(0xffffff, 0, 0, 0.52, 0.55, 2);
  spot.position.set(0, 7, 0);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0005;

  scene.add(key, key.target, ambient, spot, spot.target);

  return { key, ambient, spot };
}

/** Puts the lights where the boot sequence leaves them. */
export function applyLitState(scene: Scene, lighting: Lighting): void {
  scene.environmentIntensity = LIT.environmentIntensity;
  lighting.key.intensity = LIT.keyIntensity;
  lighting.ambient.intensity = LIT.ambientIntensity;
  lighting.spot.intensity = LIT.spotIntensity;
  lighting.spot.castShadow = false;
}
