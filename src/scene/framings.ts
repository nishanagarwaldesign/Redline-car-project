import { Vector3 } from 'three';

import type { BeatId } from '../content/beats';
import type { CarDimensions } from '../car/car-model';
import type { Framing } from './stage';

/** Where the car sits in the hero, and the point the hero camera looks at. */
export const HERO_X = -2.2;

/**
 * One camera framing per beat, derived from the car's measured dimensions so
 * the shots stay composed whatever model is loaded. Azimuth 0 looks down +X,
 * which is the car's nose; elevation is radians above the horizon.
 */
export function createFramings(dimensions: CarDimensions): Record<BeatId, Framing> {
  const { length, wheelRadius, frontAxleX, trackHalf } = dimensions;
  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);

  return {
    // Three-quarter from the front right, held back far enough that the
    // headline has the left half of the screen to itself.
    hero: { target: at(HERO_X, 0.55, 0), radius: length * 2, azimuth: 0.78, elevation: 0.12 },

    front: { target: at(length / 2 - 1, 0.5, 0), radius: 6.6, azimuth: 0.42, elevation: 0.12 },
    side: { target: at(0, 0.55, 0), radius: length * 2.15, azimuth: Math.PI / 2, elevation: 0.06 },

    // In close on the front right wheel, from slightly below the belt line.
    wheel: {
      target: at(frontAxleX - 0.5, wheelRadius + 0.15, -trackHalf),
      radius: 4.6,
      azimuth: -1.15,
      elevation: 0.12,
    },

    rear: { target: at(-length / 2 + 1, 0.55, 0), radius: 6.6, azimuth: Math.PI - 0.5, elevation: 0.18 },

    // The cabin beats look in from above and behind, over the missing roof.
    dash: { target: at(0.2, 0.4, 0), radius: 9.6, azimuth: Math.PI + 0.62, elevation: 0.7 },
    controls: { target: at(0.6, 0.5, 0), radius: 6.4, azimuth: Math.PI + 0.2, elevation: 0.86 },
    seats: { target: at(-0.1, 0.35, 0), radius: 9.4, azimuth: 0.75, elevation: 0.9 },

    xray: { target: at(0, 0.42, 0), radius: length * 1.95, azimuth: 0.72, elevation: 0.4 },

    // The engine moves when the drive layout changes, so this target is
    // updated in place every frame rather than fixed at build time.
    engine: { target: at(frontAxleX - 1, 0.44, 0), radius: 8.6, azimuth: 0.95, elevation: 0.5 },

    // Both drivetrain beats look down, where the layout reads clearly.
    drive: { target: at(0, 0.3, 0), radius: length * 1.95, azimuth: 0.5, elevation: 0.95 },
    ev: { target: at(0, 0.3, 0), radius: length * 1.95, azimuth: 0.55, elevation: 0.5 },

    // Pulled right out, because the parts travel a long way from the centre.
    explode: { target: at(0, 0.95, 0), radius: length * 2.95, azimuth: 0.95, elevation: 0.36 },

    // Almost overhead and far away: the road for the chase game.
    finale: { target: at(6, 0, 0), radius: 44, azimuth: Math.PI, elevation: 1.49 },
  };
}

/**
 * Keeps the engine beat looking at the engine, which slides and turns as the
 * drive layout changes. Called every frame; it writes into the existing
 * target vector rather than replacing the framing.
 */
export function aimAtEngine(framings: Record<BeatId, Framing>, enginePosition: Vector3): void {
  // A metre back and slightly above, so the camera sees the whole block
  // rather than sitting inside it.
  framings.engine.target.set(
    enginePosition.x - 1,
    enginePosition.y + 0.1,
    enginePosition.z,
  );
}
