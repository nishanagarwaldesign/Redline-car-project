import {
  BoxGeometry,
  CatmullRomCurve3,
  Curve,
  Object3D,
  TubeGeometry,
  Vector3,
} from 'three';

import { MACHINED, STEEL, type OrganContext } from './context';

/**
 * The parts that are neither engine nor drivetrain: cooling, fuel, exhaust,
 * springs and the steering rack. These stay whether the car is combustion or
 * electric, except the tank and exhaust, which are tagged `ice`.
 */
export function buildChassis(context: OrganContext, parent: Object3D): void {
  const { palette: colours, params, anchors } = context;
  const { frontAxleX, rearAxleX, trackHalf, wheelRadius, groundClearance, length, width, tailpipe } =
    params;

  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);

  // The original places the radiator against the body profile a little back
  // from the nose; 0.41 of the length forward of centre is that point.
  const noseX = length * 0.41;

  context.add(parent, new BoxGeometry(0.05, 0.34, width * 0.55), colours.part, 'radiator',
    ['org'], at(noseX - 0.12, groundClearance + 0.3, 0), MACHINED);
  anchors.radiator = at(noseX - 0.12, groundClearance + 0.5, width * 0.2);

  // The tank sits over the rear axle, under the back seat.
  context.add(parent, new BoxGeometry(0.45, 0.2, 0.75), colours.part, 'tank', ['org', 'ice'],
    at(rearAxleX + 0.55, groundClearance + 0.11, 0), MACHINED);
  anchors.tank = at(rearAxleX + 0.55, groundClearance + 0.22, 0.3);

  buildExhaust(context, parent, tailpipe);
  buildSuspension(context, parent);

  // Steering rack: one tube across the car, ahead of the front axle.
  context.tube(parent, at(frontAxleX - 0.14, wheelRadius + 0.03, -(trackHalf - 0.2)),
    at(frontAxleX - 0.14, wheelRadius + 0.03, trackHalf - 0.2),
    0.025, colours.metal, 'rack', ['org'], STEEL);
  anchors.rack = at(frontAxleX - 0.14, wheelRadius + 0.06, -(trackHalf - 0.35));
}

/** One pipe from the manifold to the tailpipe, with a silencer on the way. */
function buildExhaust(context: OrganContext, parent: Object3D, tailpipe: Vector3): void {
  const { palette: colours, params, anchors } = context;
  const { frontAxleX, rearAxleX, groundClearance, drivelineHeight } = params;

  const route = new CatmullRomCurve3([
    new Vector3(frontAxleX + 0.05, drivelineHeight + 0.05, -0.27),
    new Vector3(frontAxleX - 0.25, groundClearance + 0.07, -0.2),
    new Vector3(rearAxleX + 0.3, groundClearance + 0.07, -0.25),
    new Vector3(rearAxleX - 0.2, groundClearance + 0.09, -0.28),
    new Vector3(tailpipe.x + 0.04, tailpipe.y, tailpipe.z),
  ]);

  context.add(parent, new TubeGeometry(route, 60, 0.028, 10), colours.metal, 'exhaust',
    ['org', 'ice'], new Vector3(), STEEL);
  context.add(parent, new BoxGeometry(0.45, 0.14, 0.26), colours.metal, 'exhaust', ['org', 'ice'],
    new Vector3(rearAxleX - 0.3, groundClearance + 0.1, -0.28), STEEL);

  anchors.exhaust = new Vector3(rearAxleX - 0.3, groundClearance + 0.2, -0.28);
}

/** The spring's path: twelve turns of 6.5 cm radius, rising 38 cm. */
class Helix extends Curve<Vector3> {
  constructor() {
    super();
  }

  override getPoint(t: number, target = new Vector3()): Vector3 {
    return target.set(
      Math.cos(t * Math.PI * 12) * 0.065,
      t * 0.38,
      Math.sin(t * Math.PI * 12) * 0.065,
    );
  }
}

/** A coil, a damper and a lower arm at each corner. */
function buildSuspension(context: OrganContext, parent: Object3D): void {
  const { palette: colours, params, anchors } = context;
  const { frontAxleX, rearAxleX, trackHalf, wheelRadius } = params;

  // A helix swept into a tube: twelve turns over 38 cm.
  const coil = new TubeGeometry(new Helix(), 160, 0.009, 6);

  const corners: Array<[number, number]> = [
    [frontAxleX, 1], [frontAxleX, -1], [rearAxleX, 1], [rearAxleX, -1],
  ];

  for (const [x, side] of corners) {
    const z = side * (trackHalf - 0.3);

    context.add(parent, coil, colours.metal, 'suspension', ['org'],
      new Vector3(x, wheelRadius + 0.06, z), { tint: 'metal', rough: 0.3, metal: 0.7 });

    // Damper up through the middle of the coil.
    context.tube(parent, new Vector3(x, wheelRadius + 0.02, z), new Vector3(x, wheelRadius + 0.5, z),
      0.022, colours.metal, 'suspension', ['org'], STEEL);

    // Lower arm, angling in towards the floor.
    context.tube(parent,
      new Vector3(x, wheelRadius - 0.06, side * (trackHalf - 0.06)),
      new Vector3(x + 0.05, wheelRadius - 0.04, side * 0.28),
      0.02, colours.metal, 'suspension', ['org'], STEEL);
  }

  anchors.suspension = new Vector3(rearAxleX, wheelRadius + 0.5, trackHalf - 0.3);
}
