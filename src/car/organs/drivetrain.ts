import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, Object3D, SphereGeometry, Vector3 } from 'three';

import { MACHINED, STEEL, type OrganContext } from './context';

export type DriveLayout = 'fwd' | 'rwd' | 'awd';

export interface Drivetrain {
  /** Where each layout's label anchors sit, so callouts follow the switch. */
  readonly layoutAnchors: Record<DriveLayout, Record<string, Vector3>>;
  /** Power-flow routes, one curve per driven wheel. */
  readonly paths: Record<DriveLayout | 'ev', CatmullRomCurve3[]>;
}

/**
 * Gearbox, differential and shafts, for all three layouts at once.
 *
 * Every layout's parts are built and then faded by tag, rather than rebuilt
 * on each switch: switching is then a change of opacity, which can be
 * animated, instead of a rebuild, which cannot.
 */
export function buildDrivetrain(context: OrganContext, parent: Object3D): Drivetrain {
  const { palette: colours, params, anchors } = context;
  const { frontAxleX, rearAxleX, trackHalf, wheelRadius, drivelineHeight } = params;

  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const add = (...args: Parameters<OrganContext['add']> extends [infer _, ...infer R] ? R : never) =>
    context.add(parent, ...args);
  const tube = (...args: Parameters<OrganContext['tube']> extends [infer _, ...infer R] ? R : never) =>
    context.tube(parent, ...args);

  // Front drive packs the gearbox alongside the engine; rear and all-wheel
  // drive put it behind, in line with the car.
  add(new BoxGeometry(0.3, 0.24, 0.24), colours.part, 'gearbox', ['org', 'ice', 'fwd'],
    at(frontAxleX + 0.02, drivelineHeight - 0.03, 0.37), MACHINED);
  add(new CylinderGeometry(0.09, 0.13, 0.55, 18).rotateZ(Math.PI / 2), colours.part, 'gearbox',
    ['org', 'ice', 'rwd', 'awd'], at(frontAxleX - 0.78, drivelineHeight - 0.02, 0), MACHINED);

  add(new CylinderGeometry(0.09, 0.09, 0.14, 18).rotateX(Math.PI / 2), colours.metal, 'diff',
    ['org', 'fwd'], at(frontAxleX, wheelRadius, 0.2), STEEL);
  add(new SphereGeometry(0.13, 20, 14), colours.metal, 'diff', ['org', 'rwd', 'awd'],
    at(rearAxleX, wheelRadius, 0), STEEL);
  add(new SphereGeometry(0.1, 20, 14), colours.metal, 'diff', ['org', 'awd'],
    at(frontAxleX, wheelRadius, 0.05), STEEL);

  // Half-shafts out to each wheel, front and rear.
  for (const side of [1, -1]) {
    tube(at(frontAxleX, wheelRadius, side > 0 ? 0.25 : -0.15),
      at(frontAxleX, wheelRadius, side * (trackHalf - 0.05)),
      0.022, colours.metal, 'shafts', ['org', 'fwd', 'awd'], STEEL);
    tube(at(rearAxleX, wheelRadius, side * 0.12),
      at(rearAxleX, wheelRadius, side * (trackHalf - 0.05)),
      0.022, colours.metal, 'shafts', ['org', 'rwd', 'awd', 'evo'], STEEL);
  }

  // Propshaft down the spine, and the transfer shaft all-wheel drive adds.
  tube(at(frontAxleX - 1.05, wheelRadius + 0.05, 0), at(rearAxleX + 0.13, wheelRadius, 0),
    0.03, colours.metal, 'shafts', ['org', 'rwd', 'awd', 'ice'], STEEL);
  tube(at(frontAxleX - 0.55, wheelRadius + 0.02, 0.05), at(frontAxleX - 0.08, wheelRadius, 0.05),
    0.025, colours.metal, 'shafts', ['org', 'awd', 'ice'], STEEL);

  anchors.gearbox = at(frontAxleX + 0.02, drivelineHeight + 0.12, 0.37);
  anchors.diff = at(frontAxleX, wheelRadius + 0.1, 0.2);
  anchors.shafts = at(frontAxleX, wheelRadius + 0.03, trackHalf * 0.6);

  const layoutAnchors: Drivetrain['layoutAnchors'] = {
    fwd: {
      gearbox: at(frontAxleX + 0.02, drivelineHeight + 0.12, 0.37),
      diff: at(frontAxleX, wheelRadius + 0.1, 0.2),
      shafts: at(frontAxleX, wheelRadius + 0.03, -trackHalf * 0.6),
    },
    rwd: {
      gearbox: at(frontAxleX - 0.78, drivelineHeight + 0.12, 0),
      diff: at(rearAxleX, wheelRadius + 0.14, 0),
      shafts: at((frontAxleX + rearAxleX) / 2, wheelRadius + 0.06, 0),
    },
    awd: {
      gearbox: at(frontAxleX - 0.78, drivelineHeight + 0.12, 0),
      diff: at(rearAxleX, wheelRadius + 0.14, 0),
      shafts: at(frontAxleX, wheelRadius + 0.03, -trackHalf * 0.6),
    },
  };

  return { layoutAnchors, paths: buildFlowPaths(params) };
}

/**
 * The routes the flow particles run along: engine or battery, through the
 * gearbox and differential, out to each driven wheel. All-wheel drive has
 * four, because power reaches all four wheels by two different routes.
 */
function buildFlowPaths(params: OrganContext['params']): Drivetrain['paths'] {
  const { frontAxleX, rearAxleX, trackHalf, wheelRadius, drivelineHeight, groundClearance } = params;
  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);

  const transverseOut = at(frontAxleX + 0.05, drivelineHeight + 0.1, 0);
  const longitudinalOut = at(frontAxleX - 0.3, drivelineHeight + 0.1, 0);

  const batteryFront = frontAxleX - 0.4;
  const batteryRear = rearAxleX + 0.3;

  const points: Record<DriveLayout | 'ev', Vector3[][]> = {
    fwd: [1, -1].map((side) => [
      transverseOut,
      at(frontAxleX + 0.02, drivelineHeight, 0.37),
      at(frontAxleX, wheelRadius, 0.2),
      at(frontAxleX, wheelRadius, side * trackHalf),
    ]),
    rwd: [1, -1].map((side) => [
      longitudinalOut,
      at(frontAxleX - 0.78, drivelineHeight, 0),
      at(frontAxleX - 1.05, wheelRadius + 0.05, 0),
      at(rearAxleX, wheelRadius, 0),
      at(rearAxleX, wheelRadius, side * trackHalf),
    ]),
    awd: [
      ...[1, -1].map((side) => [
        longitudinalOut,
        at(frontAxleX - 0.78, drivelineHeight, 0),
        at(frontAxleX - 1.05, wheelRadius + 0.05, 0),
        at(rearAxleX, wheelRadius, 0),
        at(rearAxleX, wheelRadius, side * trackHalf),
      ]),
      ...[1, -1].map((side) => [
        longitudinalOut,
        at(frontAxleX - 0.55, wheelRadius + 0.02, 0.05),
        at(frontAxleX, wheelRadius, 0.05),
        at(frontAxleX, wheelRadius, side * trackHalf),
      ]),
    ],
    ev: [1, -1].map((side) => [
      at((batteryFront + batteryRear) / 2, groundClearance + 0.14, 0),
      at(rearAxleX + 0.32, wheelRadius + 0.14, 0),
      at(rearAxleX, wheelRadius, 0),
      at(rearAxleX, wheelRadius, side * trackHalf),
    ]),
  };

  const curves = {} as Drivetrain['paths'];
  for (const key of Object.keys(points) as Array<keyof typeof points>) {
    // Low tension, so the route rounds its corners without bulging past the
    // parts it is meant to run through.
    curves[key] = points[key].map((p) => new CatmullRomCurve3(p, false, 'catmullrom', 0.1));
  }
  return curves;
}
