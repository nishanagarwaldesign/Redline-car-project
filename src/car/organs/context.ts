import {
  Color,
  CylinderGeometry,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Vector3,
  type BufferGeometry,
} from 'three';

import { palette, type Palette } from '../palette';

/**
 * The organs are built from primitives rather than imported, because the
 * model has no interior mechanicals. Every piece is registered here with the
 * tags that decide when it is visible, so the whole diagram can be faded and
 * switched from one place in `Organs.apply`.
 */

/** Tags that gate a part's opacity. */
export type OrganTag =
  /** Any organ. Fades with the `organs` amount. */
  | 'org'
  /** Part of the engine, which stays up when the engine beat dims the rest. */
  | 'eng'
  /** Combustion only: hidden when the car goes electric. */
  | 'ice'
  /** Electric only. */
  | 'ev'
  /** Shown only for the matching drive layout. */
  | 'fwd'
  | 'rwd'
  | 'awd'
  /** Shown for its layout, and also whenever the car is electric. */
  | 'evo'
  /** A faint shell drawn around something, never highlighted. */
  | 'ghost'
  /** Cylinder liner: ghost-like, but its own thing. */
  | 'liner'
  /** The combustion charge inside a cylinder, coloured by stroke. */
  | 'charge'
  /** The spark, flashed at ignition. */
  | 'spark'
  /** Interior fittings. */
  | 'int'
  | 'bag';

/** What `apply` needs to know about one registered piece. */
export interface PartRecord {
  readonly material: MeshStandardMaterial;
  /** Opacity before any state fades it. */
  readonly base: number;
  readonly tags: readonly OrganTag[];
  /** Glossary key, for picking and labels. */
  readonly key: string;
  /** Resting colour. */
  readonly color: Color;
  /** Per-frame opacity and colour, used by the running engine. */
  dynamic?: [opacity: number, color: Color];
  /** Per-frame opacity on its own, used by the spark. */
  dynamicOpacity?: number;
}

export interface PartOptions {
  readonly base?: number;
  readonly rough?: number;
  readonly metal?: number;
  readonly depthWrite?: boolean;
  /** Draw order, for the translucent shells that must come last. */
  readonly order?: number;
  /** Palette entry to re-read on a colour change. */
  readonly tint?: keyof Palette;
}

/** Material presets, named for what they represent rather than their numbers. */
export const MACHINED: PartOptions = { tint: 'part', metal: 0.6, rough: 0.3 };
export const STEEL: PartOptions = { tint: 'metal', metal: 0.85, rough: 0.26 };
export const CASING: PartOptions = { tint: 'dash', rough: 0.4 };

/** Everything the subsystem builders need. */
export interface OrganContext {
  readonly params: OrganParams;
  readonly palette: Palette;
  readonly records: PartRecord[];
  /** Where label leader lines point, per glossary key. */
  readonly anchors: Record<string, Vector3>;

  /** Builds a part and adds it to `parent`. */
  add(
    parent: Object3D,
    geometry: BufferGeometry,
    color: Color,
    key: string,
    tags: OrganTag[],
    position: Vector3,
    options?: PartOptions,
    rotation?: [number, number, number],
  ): Mesh;

  /** A cylinder spanning two points: shafts, pipes, links. */
  tube(
    parent: Object3D,
    from: Vector3,
    to: Vector3,
    radius: number,
    color: Color,
    key: string,
    tags: OrganTag[],
    options?: PartOptions,
  ): Mesh;
}

/** The measurements the diagram is laid out against. */
export interface OrganParams {
  /** Overall length. */
  readonly length: number;
  /** Design width, which the radiator and battery are sized from. */
  readonly width: number;
  readonly wheelRadius: number;
  /** Underbody height above the road. */
  readonly groundClearance: number;
  /** Height of the engine and driveline centreline. */
  readonly drivelineHeight: number;
  readonly frontAxleX: number;
  readonly rearAxleX: number;
  /** Half the track: where the wheels sit either side of the centreline. */
  readonly trackHalf: number;
  /** Where the exhaust leaves the car. */
  readonly tailpipe: Vector3;
}

const UP = new Vector3(0, 1, 0);

export function createContext(params: OrganParams): OrganContext {
  const records: PartRecord[] = [];
  const anchors: Record<string, Vector3> = {};

  const build = (
    geometry: BufferGeometry,
    color: Color,
    key: string,
    tags: OrganTag[],
    options: PartOptions = {},
  ): Mesh => {
    const material = new MeshStandardMaterial({
      color,
      roughness: options.rough ?? 0.55,
      metalness: options.metal ?? 0,
      transparent: true,
      depthWrite: options.depthWrite ?? true,
    });

    const mesh = new Mesh(geometry, material);
    if (options.order) mesh.renderOrder = options.order;

    const record: PartRecord = {
      material,
      base: options.base ?? 1,
      tags,
      key,
      color: color.clone(),
    };
    records.push(record);

    mesh.userData.record = record;
    mesh.userData.pick = key;
    return mesh;
  };

  const add: OrganContext['add'] = (
    parent,
    geometry,
    color,
    key,
    tags,
    position,
    options,
    rotation,
  ) => {
    const mesh = build(geometry, color, key, tags, options);
    mesh.position.copy(position);
    if (rotation) mesh.rotation.set(...rotation);
    parent.add(mesh);
    return mesh;
  };

  const tube: OrganContext['tube'] = (parent, from, to, radius, color, key, tags, options) => {
    const along = new Vector3().subVectors(to, from);
    const length = along.length();

    const mesh = add(
      parent,
      new CylinderGeometry(radius, radius, length, 14),
      color,
      key,
      tags,
      from.clone().add(to).multiplyScalar(0.5),
      options,
    );
    // Cylinders are built along Y; turn it to lie along the span.
    mesh.quaternion.setFromUnitVectors(UP, along.normalize());
    return mesh;
  };

  return { params, palette, records, anchors, add, tube };
}
