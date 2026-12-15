import { CatmullRomCurve3, CylinderGeometry, BoxGeometry, Object3D, TubeGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { CASING, MACHINED, type OrganContext } from './context';

/**
 * The electric alternative: a pack across the floor, a motor on the rear
 * axle, an inverter between them, and the orange cabling that joins them.
 *
 * All of it is tagged `ev`, so it is built once and faded in when the car
 * swaps hearts rather than being constructed on the switch.
 */
export function buildElectric(context: OrganContext, parent: Object3D): void {
  const { palette: colours, params, anchors } = context;
  const { frontAxleX, rearAxleX, trackHalf, wheelRadius, groundClearance } = params;

  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);

  // The pack spans between the axles and most of the track: a skateboard
  // floor, which is why electric cars sit the way they do.
  const packFront = frontAxleX - 0.4;
  const packRear = rearAxleX + 0.3;
  const packWidth = 2 * trackHalf - 0.45;
  const packLength = packFront - packRear;
  const packCentre = (packFront + packRear) / 2;

  context.add(parent, new RoundedBoxGeometry(packLength, 0.1, packWidth, 3, 0.03), colours.part,
    'battery', ['org', 'ev'], at(packCentre, groundClearance + 0.06, 0), MACHINED);

  // Modules inside it, two rows, sized so they tile the pack.
  const rows = Math.max(4, Math.round(packLength / 0.34));
  const moduleGeometry = new RoundedBoxGeometry(
    packLength / rows - 0.04, 0.035, packWidth / 2 - 0.05, 2, 0.012,
  );

  for (let i = 0; i < rows; i++) {
    for (const side of [1, -1]) {
      context.add(parent, moduleGeometry, colours.metal, 'battery', ['org', 'ev'],
        at(packRear + ((i + 0.5) * packLength) / rows, groundClearance + 0.125, (side * packWidth) / 4),
        { tint: 'metal', rough: 0.3, metal: 0.8 });
    }
  }
  anchors.battery = at(packCentre, groundClearance + 0.16, packWidth * 0.3);

  // Motor on the rear axle, with its end cover picked out in the accent.
  context.add(parent, new CylinderGeometry(0.14, 0.14, 0.36, 28).rotateX(Math.PI / 2), colours.part,
    'motor', ['org', 'ev'], at(rearAxleX, wheelRadius, 0), MACHINED);
  context.add(parent, new CylinderGeometry(0.145, 0.145, 0.03, 28).rotateX(Math.PI / 2), colours.accent,
    'motor', ['org', 'ev'], at(rearAxleX, wheelRadius, 0.19), { tint: 'accent' });
  anchors.motor = at(rearAxleX, wheelRadius + 0.16, 0.1);

  context.add(parent, new BoxGeometry(0.24, 0.1, 0.3), colours.ink, 'inverter', ['org', 'ev'],
    at(rearAxleX + 0.32, wheelRadius + 0.14, 0), CASING);
  anchors.inverter = at(rearAxleX + 0.36, wheelRadius + 0.2, -0.12);

  buildCabling(context, parent, packFront, packRear);

  // The on-board charger, where the engine used to be.
  context.add(parent, new RoundedBoxGeometry(0.22, 0.12, 0.26, 2, 0.03), colours.part, 'inverter',
    ['org', 'ev'], at(frontAxleX + 0.12, wheelRadius + 0.2, 0.05), MACHINED);
}

/** High-voltage cable runs, in the orange the industry uses for exactly this. */
function buildCabling(
  context: OrganContext,
  parent: Object3D,
  packFront: number,
  packRear: number,
): void {
  const { palette: colours, params } = context;
  const { frontAxleX, rearAxleX, wheelRadius, groundClearance } = params;

  const cable = (points: Array<[number, number, number]>) =>
    context.add(
      parent,
      new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), 64, 0.016, 8),
      colours.accent,
      'battery',
      ['org', 'ev'],
      new Vector3(),
      { tint: 'accent', rough: 0.4 },
    );

  cable([
    [packRear + 0.05, groundClearance + 0.14, 0.3],
    [rearAxleX + 0.2, groundClearance + 0.2, 0.32],
    [rearAxleX + 0.3, wheelRadius + 0.1, 0.18],
    [rearAxleX + 0.32, wheelRadius + 0.14, 0.08],
  ]);
  cable([
    [packRear + 0.05, groundClearance + 0.14, -0.3],
    [rearAxleX + 0.15, groundClearance + 0.22, -0.3],
    [rearAxleX + 0.26, wheelRadius + 0.12, -0.16],
    [rearAxleX + 0.3, wheelRadius + 0.14, -0.08],
  ]);
  cable([
    [packFront - 0.05, groundClearance + 0.14, 0.2],
    [frontAxleX - 0.25, groundClearance + 0.26, 0.25],
    [frontAxleX - 0.05, wheelRadius + 0.14, 0.22],
    [frontAxleX + 0.1, wheelRadius + 0.2, 0.1],
  ]);
}
