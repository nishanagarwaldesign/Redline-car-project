import { Box3, Object3D, Vector3 } from 'three';

/**
 * Where a label's leader line touches the car.
 *
 * Anchors are stored in the local space of the top-level part they belong
 * to, not in world space, so a label stays pinned to its part when the car
 * explodes and the part travels out along its seam.
 */
export interface Anchor {
  /** The top-level part node the anchor rides on. */
  readonly host: Object3D;
  /** Position in that node's local space. */
  readonly point: Vector3;
}

export type AnchorTable = Record<string, Anchor>;

/**
 * Builds the anchor table from the model's own geometry.
 *
 * Each anchor is placed against a named node's bounding box rather than at
 * its centre, because the centre of a long part is rarely where you would
 * point at it: the bonnet's label wants the top of the grille, the A pillar
 * wants the top of the windscreen's outer edge.
 */
export function buildAnchors(
  nodes: Record<string, Object3D>,
  boxOf: (name: string) => Box3 | null,
  partsRoot: Object3D,
  wheelRadius: number,
): AnchorTable {
  const anchors: AnchorTable = {};

  /** Walks up to the top-level part so the anchor explodes with it. */
  const hostFor = (nodeName: string): Object3D => {
    let node: Object3D | null = nodes[nodeName] ?? null;
    while (node && node.parent !== partsRoot) node = node.parent;
    return node ?? partsRoot;
  };

  const set = (key: string, hostName: string, point: Vector3 | null): void => {
    if (!point) return;
    const host = hostFor(hostName);
    host.updateMatrixWorld(true);
    anchors[key] = { host, point: host.worldToLocal(point.clone()) };
  };

  /** Reads a node's bounds and its centre, if the node exists. */
  const from = (name: string, place: (box: Box3, centre: Vector3) => Vector3): Vector3 | null => {
    const box = boxOf(name);
    return box ? place(box, box.getCenter(new Vector3())) : null;
  };

  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);

  // Front.
  set('headlamps', 'BodyHood', from('BodyHeadlights', (b, c) => at(c.x, c.y, b.max.z * 0.8)));
  set('bonnet', 'BodyHood', from('BodyHoodTopgrill', (b, c) => at(c.x, b.max.y, 0)));
  set('bumperF', 'BodyHood', from('BodyHood', (b) => at(b.max.x - 0.04, b.min.y + 0.2, b.max.z * 0.42)));

  // Pillars and glass.
  set('pillarA', 'BodyWindshield',
    from('BodyWindshield', (b) => at(b.max.x - 0.42, b.min.y + (b.max.y - b.min.y) * 0.5, b.max.z * 0.9)));
  set('pillarB', 'BodyPillars', from('BodyDoorRWindow', (b, c) => at(b.min.x - 0.05, c.y, b.max.z)));
  set('pillarC', 'BodyRearPanelsColor1',
    from('BodyWindowsRearSides', (b, c) => at(b.min.x - 0.12, c.y - 0.02, b.max.z * 0.9)));
  set('glass', 'BodyWindshield',
    from('BodyWindshield', (b) => at(b.max.x - 0.7, b.min.y + (b.max.y - b.min.y) * 0.6, 0)));
  set('roof', 'BodyRoofPanel', from('BodyRoofPanel', (b, c) => at(c.x, b.max.y, 0)));

  // Doors.
  //
  // `door` and `bumperR` ask for `..._1` nodes, which three creates only
  // when a name collides during load. This model produces no such node, so
  // those two labels and `doors` never resolve and are never shown. The
  // shipped site behaves the same way; the names are kept as the original
  // had them rather than being quietly repointed at a different part.
  set('mirror', 'BodyDoorRColor1',
    from('BodyDoorRMirrorColor1', (b, c) => at(c.x, b.max.y, b.max.z - 0.04)));
  set('door', 'BodyDoorRColor1', from('BodyDoorRColor1_1', (b, c) => at(c.x, c.y - 0.08, b.max.z)));
  if (anchors.door) anchors.doors = anchors.door;

  buildWheelAnchors(anchors, set, from, boxOf, wheelRadius);

  // Rear.
  set('taillamps', 'BodyRearPanelsColor1',
    from('BodyTaillights', (b, c) => at(b.min.x + 0.02, c.y, b.max.z * 0.8)));
  set('boot', 'BodyRearPanelsColor1', from('BodyRearwindow', (b, c) => at(c.x - 0.1, b.max.y - 0.03, 0)));
  set('bumperR', 'BodyRearPanelsColor1',
    from('BodyRearPanelsColor1_1', (b) => at(b.min.x + 0.05, b.min.y + 0.28, b.max.z * 0.4)));

  // Cabin.
  set('dashboard', 'InteriorDashMid', from('InteriorDashMid', (b, c) => at(c.x, b.max.y, -0.42)));
  set('cluster', 'InteriorSteeringDash', from('InteriorSteeringDash', (b, c) => at(c.x, b.max.y, c.z)));
  set('steering', 'InteriorSteeringCylinder',
    from('InteriorSteeringWheel01', (b, c) => at(c.x, b.max.y, c.z)));
  set('pedals', 'InteriorPedalBrake', from('InteriorPedalBrake', (_b, c) => c));
  set('selector', 'InteriorSteeringHandleR',
    from('InteriorSteeringHandleR', (b, c) => at(c.x, c.y, b.max.z)));
  set('seatF', 'InteriorSeatsColor1',
    from('InteriorSeatsColor1', (b) => at(b.max.x - 0.55, b.min.y + 0.72, 0.42)));
  set('seatR', 'InteriorSeatsColor1',
    from('InteriorSeatsColor1', (b) => at(b.min.x + 0.5, b.min.y + 0.7, -0.42)));

  set('engine', 'Engine', from('Engine', (b, c) => at(c.x, b.max.y, 0)));

  return anchors;
}

/**
 * The wheel parts all label the same front-left wheel, spread around it so
 * four labels on one wheel do not land on top of each other.
 */
function buildWheelAnchors(
  anchors: AnchorTable,
  set: (key: string, host: string, point: Vector3 | null) => void,
  from: (name: string, place: (box: Box3, centre: Vector3) => Vector3) => Vector3 | null,
  boxOf: (name: string) => Box3 | null,
  radius: number,
): void {
  const wheel = boxOf('WheelFrontL');
  if (!wheel) return;

  const centre = wheel.getCenter(new Vector3());
  const face = wheel.min.z;
  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);

  set('tyre', 'WheelFrontL', at(centre.x + radius * 0.62, centre.y + radius * 0.62, face + 0.03));
  set('rim', 'WheelFrontL', at(centre.x - radius * 0.32, centre.y - radius * 0.3, face + 0.02));
  set('disc', 'WheelFrontL', at(centre.x + radius * 0.3, centre.y - radius * 0.12, face + 0.08));
  set('caliper', 'WheelFrontL',
    from('WheelFrontLBrakePad', (b, c) => at(c.x, c.y, b.min.z)) ??
      at(centre.x - radius * 0.4, centre.y + radius * 0.3, face + 0.08));

  const rear = boxOf('WheelRearR');
  if (rear) {
    const rearCentre = rear.getCenter(new Vector3());
    set('wheels', 'WheelRearR', at(rearCentre.x, rearCentre.y, rear.max.z));
  }
}

/** Resolves an anchor to world space, following its host's current position. */
export function anchorWorldPosition(anchors: AnchorTable, key: string): Vector3 | null {
  const anchor = anchors[key];
  return anchor ? anchor.host.localToWorld(anchor.point.clone()) : null;
}
