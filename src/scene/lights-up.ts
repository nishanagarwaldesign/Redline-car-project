import { Color, Scene } from 'three';

import { clamp, easeInOutCubic } from '../lib/math';
import type { Ground } from './ground';
import { LIT, type Lighting } from './lighting';

/**
 * The garage sequence, as a function of the seconds since the shutter was
 * released.
 *
 * It is written as a pure read of elapsed time rather than as a chain of
 * timeouts so that it stays in step with the shutter's CSS animation however
 * the frame rate behaves, and so that a reduced-motion visitor can be handed
 * a time far past the end and simply get the finished state.
 *
 * The order of events, in seconds:
 *
 * ```
 *   0.3   starter motor
 *   0.7   headlamps begin to strobe
 *   0.8   engine catches
 *   1.15  headlamps settle
 *   1.3   the ceiling spot starts to come up
 *   1.9   first rev blip
 *   2.6   second rev blip
 *   2.7   the shutter reaches the top
 *   3.1   the studio lights snap on
 *   3.7   the camera starts leaving the garage framing
 *   4.3   the page begins to rise
 *   4.6   the interface is handed over to the scroll
 * ```
 */
export interface LightsUp {
  /** 0-1. The studio lights, and the whole page's reveal. */
  readonly lit: number;
  /** 0-1. The flood that fills the garage just before they snap on. */
  readonly flood: number;
  /** 0-1 scaled to 0.2. The ceiling spot, warming through the shutter's rise. */
  readonly spotWarm: number;
  /** 0-1. Headlamp level, strobing as they warm up. */
  readonly lamps: number;
  /** 0-1. The camera's move from the garage framing to the hero's. */
  readonly camera: number;
  /** Crank speed asked for by the starter and its two blips. */
  readonly rpm: number;
  /** Whether the engine should be sounding at all. */
  readonly engineRunning: boolean;
}

/** Before the shutter is released: dark, silent and still. */
const CLOSED: LightsUp = {
  lit: 0,
  flood: 0,
  spotWarm: 0,
  lamps: 0,
  camera: 0,
  rpm: 0,
  engineRunning: false,
};

/** The cues, each fired once, in the order they occur. */
export interface BootCues {
  starter(): void;
  lightOn(): void;
  rise(): void;
  /** The point at which the page takes over: `body.lit` goes on here. */
  handOver(): void;
}

/** A gaussian bump: `height` at `centre`, falling away over `width`. */
const bump = (at: number, centre: number, width: number, height: number): number =>
  height * Math.exp(-(((at - centre) / width) ** 2));

export class BootRamp {
  /** Seconds, on the same clock as `performance.now()`. Negative: closed. */
  private openedAt = -1;
  private fired = { starter: false, lightOn: false, rise: false, handOver: false };

  constructor(private readonly cues: BootCues) {}

  get open(): boolean {
    return this.openedAt >= 0;
  }

  /**
   * Releases the shutter. Under reduced motion the clock starts twenty
   * seconds in the past, so the first frame after the click is already the
   * finished, lit page -- no strobe, no camera move, no ramp.
   */
  release(reducedMotion: boolean): void {
    this.openedAt = performance.now() / 1000 - (reducedMotion ? 20 : 0);
  }

  /** Reads the ramp for this frame and fires any cue that is now due. */
  sample(): LightsUp {
    if (this.openedAt < 0) return CLOSED;

    const at = performance.now() / 1000 - this.openedAt;

    if (at > 0.3) this.fire('starter');
    if (at > 3.1) this.fire('lightOn');
    if (at > 4.3) this.fire('rise');
    if (at > 4.6) this.fire('handOver');

    return {
      lit: easeInOutCubic(clamp((at - 4.3) / 1.5)),
      flood: clamp((at - 3.1) / 0.3),
      // Mains-frequency strobe while the lamps strike, then steady. 0.15
      // rather than 0 on the dark half, so they never fully go out.
      lamps: at < 0.7 ? 0 : at < 1.15 ? (Math.sin(at * 64) > 0 ? 1 : 0.15) : 1,
      camera: easeInOutCubic(clamp((at - 3.7) / 2.6)),
      // Idle, plus a blip as the throttle is blipped twice.
      rpm: 900 + bump(at, 1.9, 0.28, 3400) + bump(at, 2.6, 0.3, 4600),
      engineRunning: at > 0.8,
      // The ceiling spot is a separate, slower ramp than the flood: it is
      // already warming while the shutter is still rising.
      spotWarm: easeInOutCubic(clamp((at - 1.3) / 1.6)) * 0.2,
    };
  }

  private fire(cue: keyof BootRamp['fired']): void {
    if (this.fired[cue]) return;
    this.fired[cue] = true;
    this.cues[cue]();
  }
}

/** The dark garage floor, the pool of light in it, and the lit studio. */
const DARK = new Color('#040405');
const POOL = new Color('#5d6168');
const WHITE = new Color('#ffffff');

/**
 * Writes one frame of the ramp onto the lights, the floor and the page's own
 * background colour, so the HTML behind the canvas darkens with the scene
 * rather than sitting white behind a black garage.
 *
 * Returns true once the lights are fully up, after which nothing here needs
 * to run again.
 */
export function applyLightsUp(
  scene: Scene,
  lighting: Lighting,
  ground: Ground,
  ramp: LightsUp,
): boolean {
  const lit = ramp.lit;
  // The flood and the slow spot warm-up share one envelope: whichever is
  // further on owns the garage's light.
  const garage = Math.max(ramp.flood, ramp.spotWarm);

  lighting.key.intensity = LIT.keyIntensity * lit;
  lighting.ambient.intensity = LIT.ambientIntensity * lit;

  // A trace of environment in the dark, lifted by the garage's own light,
  // handing over to the studio value as the lights reach full.
  scene.environmentIntensity = 0.006 + 0.1 * garage * (1 - lit) + 0.77 * lit;

  // The spot is the garage's only real light, so it is enormous while the
  // studio is dark and falls to its settled value as the studio takes over.
  lighting.spot.intensity = 150 * garage * (1 - 0.88 * lit);

  ground.uniforms.uBg.value.copy(DARK).lerp(WHITE, lit);
  ground.uniforms.uGlow.value.copy(DARK).lerp(POOL, garage * 0.55).lerp(WHITE, lit);

  // The shadow is deepest under the single garage spot and settles back as
  // the soft studio light arrives.
  ground.shadowCatcher.material.opacity = 0.2 + 0.4 * ramp.flood * (1 - lit);

  if (lit >= 1) {
    document.body.style.backgroundColor = '';
    // From here the key light owns the car's shadow; a second shadow map
    // from the spot would only cost a pass.
    lighting.spot.castShadow = false;
    return true;
  }

  document.body.style.backgroundColor = `#${ground.uniforms.uBg.value.getHexString('srgb')}`;
  return false;
}
