import { Spherical, Vector3 } from 'three';

import { beats, type BeatId } from '../content/beats';
import { clamp, lerp } from '../lib/math';
import type { TimelineState } from '../scroll/timeline';
import type { Framing } from './stage';

/**
 * How far the camera swings round on its way into and out of a beat. The
 * camera arrives at a beat from a little behind its final angle and leaves
 * towards the next one early, so a move reads as one continuous arc rather
 * than a stop at every station.
 */
const APPROACH = 0.2;

/** How far the camera pulls back at the midpoint of a move, as a fraction. */
const ARC_PULLBACK = 0.2;

/** How far it rises at the midpoint, in radians of elevation. */
const ARC_LIFT = 0.07;

/**
 * When two beats sit at nearly the same angle, the camera would just dolly
 * in or out. This much azimuth is added at the midpoint to make it travel,
 * alternating direction by beat so consecutive moves do not all curve the
 * same way.
 */
const ARC_SWING = 0.3;
const SWING_THRESHOLD = 0.7;

/** Where the camera should be this frame. */
export interface CameraPath {
  /** Orbit around the target: radius, polar angle, azimuth. */
  readonly orbit: Spherical;
  /** The point to look at. */
  readonly target: Vector3;
}

const toSpherical = (framing: Framing, azimuthOffset: number): Spherical =>
  new Spherical().setFromVector3(
    new Vector3(
      Math.cos(framing.elevation) * Math.cos(framing.azimuth + azimuthOffset),
      Math.sin(framing.elevation),
      Math.cos(framing.elevation) * Math.sin(framing.azimuth + azimuthOffset),
    ).multiplyScalar(framing.radius),
  );

/**
 * Blends the two framings either side of the current scroll position.
 *
 * Radius and elevation are interpolated directly; azimuth takes the shorter
 * way round, which matters because the cabin beats sit past pi and a naive
 * blend would spin the camera the long way round the car.
 */
export function cameraPath(
  state: TimelineState,
  framings: Record<BeatId, Framing>,
  explodeHeld: boolean,
): CameraPath {
  const fromBeat = beats[state.from];
  const toBeat = beats[state.to];

  const fromFraming = framings[fromBeat.id];
  const toFraming = framings[toBeat.id];

  // Entering a beat, the camera is still swinging the last of the approach
  // off. The hero is exempt: it is where the page starts, not somewhere the
  // camera arrived from.
  const settling =
    state.from > 0 && !fromBeat.finale && state.section === state.from
      ? APPROACH * (Math.min(1, fromBeat.id === 'engine' ? 1 : state.hold) - 1)
      : 0;

  const from = toSpherical(fromFraming, settling);
  const to = toSpherical(toFraming, toBeat.finale || state.to <= state.from ? 0 : -APPROACH);

  // Shortest way round.
  const spin = Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta));

  // A half-sine, zero at both ends: nothing is disturbed on arrival.
  const arc =
    state.from > 0 && !toBeat.finale && state.to !== state.from ? Math.sin(Math.PI * state.blend) : 0;

  const swing = Math.abs(spin) < SWING_THRESHOLD ? (state.from % 2 ? ARC_SWING : -ARC_SWING) : 0;

  const orbit = new Spherical(
    lerp(from.radius, to.radius, state.blend) *
      (1 + ARC_PULLBACK * arc) *
      // Held explode needs the extra room on beats not framed for it.
      (explodeHeld && fromBeat.id !== 'explode' ? 1.3 : 1),
    lerp(from.phi, to.phi, state.blend) - ARC_LIFT * arc,
    from.theta + spin * state.blend + swing * arc,
  );

  const target = new Vector3().copy(fromFraming.target).lerp(toFraming.target, state.blend);

  return { orbit, target };
}

/** Keeps the camera above the floor and below straight overhead. */
export function clampElevation(orbit: Spherical): void {
  orbit.phi = clamp(orbit.phi, 0.08, Math.PI / 2 - 0.03);
}
