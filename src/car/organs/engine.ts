import {
  BoxGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  Group,
  Mesh,
  Object3D,
  PointLight,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { MACHINED, STEEL, type OrganContext, type PartRecord } from './context';

/**
 * An inline four, built to be watched rather than to be accurate: one piston
 * per cylinder on a common crank, with the valves, plugs and the charge
 * above each piston so the four strokes can be read off directly.
 */

/** Crank radius. Half the stroke. */
export const CRANK_RADIUS = 0.045;
/** Connecting rod length, centre to centre. */
export const ROD_LENGTH = 0.135;
/** Bore spacing along the crank. */
const CYLINDER_PITCH = 0.1;

/**
 * Which way each crank throw points, and how far each cylinder is through
 * the cycle. The phases give the firing order 1, 3, 4, 2, which spreads the
 * power strokes evenly along the crank instead of hammering one end.
 */
const THROWS = [0, Math.PI, Math.PI, 0];
const PHASES = [0, 540, 180, 360];

export interface Cylinder {
  /** Position along the crank. */
  readonly z: number;
  /** Crank throw offset, radians. */
  readonly throw: number;
  /** Cycle offset, degrees of crank. */
  readonly phase: number;
  readonly piston: Mesh;
  readonly rod: Mesh;
  /** The gas above the piston: scaled and recoloured by stroke. */
  readonly charge: Mesh;
  readonly intakeValve: Mesh;
  readonly exhaustValve: Mesh;
  readonly intakeHead: Mesh;
  readonly exhaustHead: Mesh;
  readonly spark: Mesh;
}

export interface EngineParts {
  /** The whole engine, moved and turned when the layout changes. */
  readonly group: Group;
  readonly cylinders: Cylinder[];
  /** Rotates with crank angle. */
  readonly crank: Object3D;
  /** Lights the cylinder that is firing. */
  readonly flash: PointLight;
  /** Where the engine sits transversely, and longitudinally. */
  readonly transverse: Vector3;
  readonly longitudinal: Vector3;
}

export function buildEngine(context: OrganContext, parent: Object3D): EngineParts {
  const { palette: colours, params } = context;
  const { frontAxleX, drivelineHeight } = params;

  const group = new Group();
  parent.add(group);

  const transverse = new Vector3(frontAxleX + 0.05, drivelineHeight, 0);
  const longitudinal = new Vector3(frontAxleX - 0.3, drivelineHeight, 0);

  const part = (
    geometry: Parameters<OrganContext['add']>[1],
    color: Parameters<OrganContext['add']>[2],
    key: string,
    tags: Parameters<OrganContext['add']>[4],
    position: Vector3,
    options?: Parameters<OrganContext['add']>[6],
  ) => context.add(group, geometry, color, key, tags, position, options);

  // The block itself: a faint shell, so the moving parts inside stay legible.
  part(new BoxGeometry(0.3, 0.42, 0.5), colours.ink, 'engine', ['org', 'eng', 'ice', 'ghost'],
    new Vector3(0, 0.08, 0), { base: 0.07, depthWrite: false, tint: 'ink', order: 2 });

  const crank = new Object3D();
  group.add(crank);

  const crankPart = (
    geometry: Parameters<OrganContext['add']>[1],
    position: Vector3,
    rotation?: number,
  ) => {
    const mesh = context.add(crank, geometry, colours.metal, 'engine', ['org', 'eng', 'ice'],
      position, STEEL);
    if (rotation) mesh.rotation.z = rotation;
    return mesh;
  };

  // Main journal, running the length of the engine.
  crankPart(new CylinderGeometry(0.02, 0.02, 0.46, 12).rotateX(Math.PI / 2), new Vector3());

  const cylinders: Cylinder[] = [];

  for (let i = 0; i < 4; i++) {
    const z = (i - 1.5) * CYLINDER_PITCH;
    const side = THROWS[i] ? -1 : 1;

    // Liner: open-ended and barely there, so the piston reads inside it.
    part(new CylinderGeometry(0.044, 0.044, 0.17, 24, 1, true), colours.ink, 'engine',
      ['org', 'eng', 'ice', 'liner'], new Vector3(0, 0.145, z),
      { base: 0.18, depthWrite: false, tint: 'ink', order: 2 });

    const piston = part(new CylinderGeometry(0.041, 0.041, 0.05, 24), colours.part, 'engine',
      ['org', 'eng', 'ice'], new Vector3(0, 0.15, z), MACHINED);

    const rod = part(new BoxGeometry(0.018, ROD_LENGTH, 0.02), colours.metal, 'engine',
      ['org', 'eng', 'ice'], new Vector3(), STEEL);

    // The gas column above the piston. Unit height, scaled every frame.
    const charge = part(new CylinderGeometry(0.04, 0.04, 1, 24), colours.accent, 'engine',
      ['org', 'eng', 'ice', 'charge'], new Vector3(0, 0.2, z),
      { base: 0.5, depthWrite: false, order: 3 });

    const intakeValve = part(new CylinderGeometry(0.006, 0.006, 0.07, 8), colours.metal, 'engine',
      ['org', 'eng', 'ice'], new Vector3(-0.02, 0.27, z), STEEL);
    const exhaustValve = part(new CylinderGeometry(0.006, 0.006, 0.07, 8), colours.metal, 'engine',
      ['org', 'eng', 'ice'], new Vector3(0.02, 0.27, z), STEEL);
    const intakeHead = part(new CylinderGeometry(0.016, 0.016, 0.006, 16), colours.metal, 'engine',
      ['org', 'eng', 'ice'], new Vector3(-0.02, 0.236, z), STEEL);
    const exhaustHead = part(new CylinderGeometry(0.016, 0.016, 0.006, 16), colours.metal, 'engine',
      ['org', 'eng', 'ice'], new Vector3(0.02, 0.236, z), STEEL);

    const spark = part(new SphereGeometry(0.014, 12, 8), colours.accent, 'engine',
      ['org', 'eng', 'ice', 'spark'], new Vector3(0, 0.238, z), { base: 1, order: 4 });

    // Crank web either side of the journal, the pin between them, and a
    // counterweight opposite, so the crank reads as turning.
    crankPart(new BoxGeometry(0.03, CRANK_RADIUS + 0.03, 0.016),
      new Vector3(0, (side * CRANK_RADIUS) / 2, z - 0.02));
    crankPart(new BoxGeometry(0.03, CRANK_RADIUS + 0.03, 0.016),
      new Vector3(0, (side * CRANK_RADIUS) / 2, z + 0.02));
    crankPart(new CylinderGeometry(0.016, 0.016, 0.05, 10).rotateX(Math.PI / 2),
      new Vector3(0, side * CRANK_RADIUS, z));
    crankPart(
      new CylinderGeometry(0.05, 0.05, 0.014, 20, 1, false, Math.PI * 0.65, Math.PI * 0.7)
        .rotateX(Math.PI / 2),
      new Vector3(0, 0, z - 0.03),
      side > 0 ? 0 : Math.PI,
    );

    cylinders.push({
      z, throw: THROWS[i], phase: PHASES[i],
      piston, rod, charge, intakeValve, exhaustValve, intakeHead, exhaustHead, spark,
    });
  }

  buildPorts(context, group, cylinders.length);

  // Camshaft cover and a faint head shell over the valve gear.
  part(new RoundedBoxGeometry(0.06, 0.08, 0.42, 3, 0.025), colours.part, 'engine',
    ['org', 'eng', 'ice'], new Vector3(-0.21, 0.3, 0), MACHINED);
  part(new BoxGeometry(0.2, 0.07, 0.46), colours.ink, 'engine', ['org', 'eng', 'ice', 'ghost'],
    new Vector3(0, 0.29, 0), { base: 0.1, depthWrite: false, tint: 'ink', order: 2 });

  const flash = new PointLight(colours.accent, 0, 0.6, 2);
  group.add(flash);

  return { group, cylinders, crank, flash, transverse, longitudinal };
}

/** Exhaust runners down one side, intake runners up the other. */
function buildPorts(context: OrganContext, group: Object3D, count: number): void {
  const { palette: colours } = context;

  const runner = (points: Array<[number, number, number]>, radius: number, color: typeof colours.metal, options: typeof STEEL) =>
    context.add(
      group,
      new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), 40, radius, 10),
      color,
      'engine',
      ['org', 'eng', 'ice'],
      new Vector3(),
      options,
    );

  for (let i = 0; i < count; i++) {
    const z = (i - 1.5) * CYLINDER_PITCH;

    runner(
      [[0.03, 0.25, z], [0.1, 0.24, z], [0.14, 0.17, z * 0.8], [0.15, 0.08, z * 0.5], [0.15, 0.02, z * 0.2]],
      0.011, colours.metal, STEEL,
    );
    runner(
      [[-0.03, 0.25, z], [-0.09, 0.29, z], [-0.15, 0.31, z * 0.9], [-0.19, 0.3, z * 0.8]],
      0.012, colours.part, MACHINED,
    );
  }
}

/** The four strokes, in order, as the readout names them. */
export const STROKE_NAMES = ['Intake', 'Compression', 'Power', 'Exhaust'] as const;

/**
 * Turns the crank to `angle` degrees and moves everything that follows it.
 *
 * Piston height comes from the exact slider-crank geometry rather than a
 * sine, so the motion is asymmetric the way a real engine's is: quicker at
 * the top of the stroke than the bottom.
 *
 * Returns the stroke each cylinder is on, for the readout.
 */
export function updateEngine(
  engine: EngineParts,
  angleDegrees: number,
  palette: OrganContext['palette'],
  engineAmount: number,
): number[] {
  const angle = (angleDegrees * Math.PI) / 180;
  engine.crank.rotation.z = -angle;

  const strokes: number[] = [];
  let firing: { cylinder: Cylinder; strength: number } | null = null;

  for (const cylinder of engine.cylinders) {
    const crankAngle = angle + cylinder.throw;
    const pinX = CRANK_RADIUS * Math.sin(crankAngle);
    const pinY = CRANK_RADIUS * Math.cos(crankAngle);
    const pistonY = pinY + Math.sqrt(ROD_LENGTH * ROD_LENGTH - pinX * pinX);

    cylinder.piston.position.y = pistonY + 0.01;
    cylinder.rod.position.set(pinX / 2, (pinY + pistonY) / 2, cylinder.z);
    cylinder.rod.rotation.z = -Math.atan2(-pinX, pistonY - pinY);

    // Two crank turns per cycle, so the stroke runs on 0..720.
    const cycle = (((angleDegrees - cylinder.phase) % 720) + 720) % 720;

    const chargeFloor = pistonY + 0.035;
    const chargeHeight = Math.max(0.002, 0.236 - chargeFloor);
    cylinder.charge.scale.y = chargeHeight;
    cylinder.charge.position.y = chargeFloor + chargeHeight / 2;

    const stroke = cycle < 180 ? 0 : cycle < 360 ? 1 : cycle < 540 ? 2 : 3;
    strokes.push(stroke);

    applyChargeAppearance(cylinder, stroke, cycle, palette);
    applyValveLift(cylinder, stroke, cycle);

    // The plug fires just after top dead centre, not exactly on it.
    const sparkStrength = cycle > 350 && cycle < 400 ? 1 - Math.abs(cycle - 365) / 35 : 0;
    (cylinder.spark.userData.record as PartRecord).dynamicOpacity = sparkStrength;
    cylinder.spark.scale.setScalar(0.6 + sparkStrength * 1.4);
    if (sparkStrength > 0) firing = { cylinder, strength: sparkStrength };
  }

  if (firing) {
    engine.flash.position.set(0, 0.24, firing.cylinder.z);
    engine.flash.intensity = firing.strength * 0.6 * engineAmount;
  } else {
    engine.flash.intensity = 0;
  }

  return strokes;
}

/** Colour and density of the gas, by stroke. */
function applyChargeAppearance(
  cylinder: Cylinder,
  stroke: number,
  cycle: number,
  palette: OrganContext['palette'],
): void {
  const record = cylinder.charge.userData.record as PartRecord;

  if (stroke === 0) {
    // Intake: a thin, cool mixture being drawn in.
    record.dynamic = [0.55, palette.part];
  } else if (stroke === 1) {
    // Compression: thickening as it is squeezed.
    record.dynamic = [0.35 + (0.5 * (cycle - 180)) / 180, palette.part];
  } else if (stroke === 2) {
    // Power: bright at ignition, fading as it expands.
    const burn = Math.max(0, 1 - (cycle - 360) / 180);
    record.dynamic = [0.25 + 0.7 * burn, palette.accent];
  } else {
    // Exhaust: spent gas on its way out.
    record.dynamic = [0.3, palette.metal];
  }
}

/** Lifts the intake valve through the intake stroke, exhaust through exhaust. */
function applyValveLift(cylinder: Cylinder, stroke: number, cycle: number): void {
  const intakeLift = stroke === 0 ? 0.012 * Math.sin((Math.PI * cycle) / 180) : 0;
  const exhaustLift = stroke === 3 ? 0.012 * Math.sin((Math.PI * (cycle - 540)) / 180) : 0;

  cylinder.intakeValve.position.y = 0.27 - intakeLift;
  cylinder.intakeHead.position.y = 0.236 - intakeLift;
  cylinder.exhaustValve.position.y = 0.27 - exhaustLift;
  cylinder.exhaustHead.position.y = 0.236 - exhaustLift;
}
