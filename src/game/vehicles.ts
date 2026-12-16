import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from 'three';

import { oneOf } from './world';

export type VehicleType = 'car' | 'van' | 'truck' | 'bus' | 'barrier' | 'police';

/** What the chase needs to know about one thing on the road. */
export interface VehicleData {
  type: VehicleType;
  /** Half the collision box. */
  hx: number;
  hz: number;
  /** Its own speed, m/s. */
  v: number;
  /** Seconds before it can be hit again, so one knock is not twenty. */
  cool?: number;
  /** Sideways shove from a side-swipe, which decays away. */
  nudge?: number;
  /** Closest the player got, for the near-miss bonus. */
  gap?: number;
  touched?: boolean;
  passed?: boolean;
  /** The two roof lights, for the police only. */
  lamps?: { red: Mesh; blue: Mesh };
}

export type Vehicle = Group & { userData: VehicleData };

/**
 * Every vehicle is built from two boxes: a plain one and a "cab" whose top
 * face is tapered in, which is enough of a windscreen rake to read as a car
 * at the distance the chase is played at.
 *
 * They are deliberately blocky. The player's car is the detailed model; the
 * traffic only has to be unambiguous at speed, and keeping it to instanced
 * primitives means a busy road costs almost nothing.
 */
export class VehicleFactory {
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly cab: BufferGeometry;
  private readonly materials = new Map<string, MeshStandardMaterial>();

  /** The flat shadow patch under each vehicle. */
  private readonly shadow: MeshBasicMaterial;

  /** The police lights' own materials, shared so the flash is one write. */
  private redLamp: MeshStandardMaterial | null = null;
  private blueLamp: MeshStandardMaterial | null = null;

  constructor() {
    this.cab = new BoxGeometry(1, 1, 1);
    const position = this.cab.attributes.position;
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) > 0) {
        position.setX(i, position.getX(i) * 0.68);
        position.setZ(i, position.getZ(i) * 0.86);
      }
    }
    this.cab.computeVertexNormals();

    this.shadow = new MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
  }

  /** Materials are shared by colour, so the whole road is a few of them. */
  private material(color: string, emissive = '#000000', flat = false): MeshStandardMaterial {
    const key = `${color}_${emissive}_${flat}`;
    let material = this.materials.get(key);
    if (!material) {
      material = new MeshStandardMaterial({
        color: new Color(color),
        roughness: 0.5,
        metalness: 0.08,
        emissive: new Color(emissive),
        flatShading: flat,
      });
      this.materials.set(key, material);
    }
    return material;
  }

  build(type: VehicleType): Vehicle {
    const group = new Group() as Vehicle;

    const slab = (
      geometry: BufferGeometry,
      w: number,
      h: number,
      d: number,
      color: string,
      y: number,
      x = 0,
      z = 0,
      emissive = '#000000',
    ): Mesh => {
      const mesh = new Mesh(geometry, this.material(color, emissive));
      mesh.scale.set(w, h, d);
      mesh.position.set(x, y, z);
      group.add(mesh);
      return mesh;
    };

    const body = (...args: [number, number, number, string, number, number?, number?, string?]) =>
      slab(this.box, ...args);
    const cabin = (...args: [number, number, number, string, number, number?, number?, string?]) =>
      slab(this.cab, ...args);

    /** Four wheels, inset from the corners. */
    const wheels = (length: number, width: number, radius = 0.34): void => {
      for (const front of [-1, 1]) {
        for (const side of [-1, 1]) {
          body(radius * 2, radius * 2, 0.24, '#0c0d0f', radius, front * length * 0.31, side * (width / 2 - 0.08));
        }
      }
    };

    /** Red at the back, white at the front, both faintly lit. */
    const lamps = (length: number, width: number, y: number): void => {
      body(0.06, 0.13, width - 0.3, '#e10600', y, -length / 2 - 0.01, 0, '#8a0400');
      body(0.06, 0.13, width - 0.3, '#ffffff', y, length / 2 + 0.01, 0, '#777777');
    };

    let length: number;
    let width: number;
    let halfX: number;
    let halfZ: number;

    if (type === 'barrier') {
      length = 0.5;
      width = 2.7;
      // Two posts and a striped board between them.
      body(0.16, 1, 0.12, '#2b2e32', 0.5, 0, -1.15);
      body(0.16, 1, 0.12, '#2b2e32', 0.5, 0, 1.15);
      for (let i = 0; i < 5; i++) {
        body(0.18, 0.34, 0.54, i % 2 ? '#ffffff' : '#e10600', 0.82, 0, (i - 2) * 0.54);
      }
      // A cone at each end.
      for (const z of [-1.7, 1.7]) {
        cabin(0.5, 0.7, 0.5, '#e10600', 0.35, 0, z);
        body(0.52, 0.12, 0.52, '#ffffff', 0.42, 0, z);
      }
      halfX = 0.35;
      halfZ = 1.45;
    } else if (type === 'police') {
      length = 4.5;
      width = 1.9;
      body(length, 0.62, width, '#0d0e10', 0.52);
      // The white door panel.
      body(1.55, 0.64, width + 0.02, '#ffffff', 0.52, -0.15);
      cabin(2.3, 0.52, 1.62, '#15171a', 1.08, -0.25);
      body(1.3, 0.05, 1.3, '#ffffff', 1.36, -0.25);

      const red = body(0.26, 0.16, 0.56, '#e10600', 1.47, -0.25, -0.34, '#e10600');
      const blue = body(0.26, 0.16, 0.56, '#1d5bff', 1.47, -0.25, 0.34, '#1d5bff');
      // Cloned off the shared material, so flashing one police car does not
      // flash the paint of every red vehicle on the road.
      this.redLamp ??= (red.material as MeshStandardMaterial).clone();
      this.blueLamp ??= (blue.material as MeshStandardMaterial).clone();
      red.material = this.redLamp;
      blue.material = this.blueLamp;

      wheels(length, width);
      lamps(length, width, 0.7);
      halfX = 2.25;
      halfZ = 0.95;
      group.userData.lamps = { red, blue };
    } else if (type === 'truck') {
      length = 7.4;
      width = 2.3;
      body(5.2, 2.2, 2.3, '#f4f5f6', 1.75, -1.05);
      body(5.2, 0.25, 2, '#2b2e32', 0.55, -1.05);
      body(1.7, 1.9, 2.2, oneOf(['#e10600', '#2b2e32', '#8d9299']), 1.4, 2.75);
      body(0.5, 0.7, 2, '#0c0e10', 1.75, 3.4);
      wheels(length, width, 0.46);
      lamps(length, width, 0.9);
      halfX = 3.7;
      halfZ = 1.15;
    } else if (type === 'bus') {
      length = 9.2;
      width = 2.4;
      body(length, 2.3, width, '#e9ebee', 1.6);
      body(length - 0.5, 0.75, width + 0.02, '#15171a', 2);
      body(length + 0.02, 0.16, width + 0.02, '#e10600', 1.25);
      body(length - 1, 0.08, width - 0.5, '#ffffff', 2.8);
      wheels(length, width, 0.46);
      lamps(length, width, 0.9);
      halfX = 4.6;
      halfZ = 1.2;
    } else if (type === 'van') {
      length = 4.9;
      width = 1.95;
      const paint = oneOf(['#f1f2f4', '#8d9299', '#2b2e32']);
      body(3.4, 1.55, width, paint, 1.12, -0.72);
      cabin(1.5, 1.5, width, paint, 1.1, 1.72);
      body(0.5, 0.55, width - 0.2, '#0c0e10', 1.5, 2.05);
      wheels(length, width, 0.36);
      lamps(length, width, 0.8);
      halfX = 2.45;
      halfZ = 0.98;
    } else {
      length = 4.3;
      width = 1.85;
      const paint = oneOf(['#2b2e32', '#8d9299', '#c9cdd2', '#55595f', '#f1f2f4', '#a0282a']);
      body(length, 0.6, width, paint, 0.52);
      cabin(2.3, 0.5, 1.6, '#0c0e10', 1.06, -0.22);
      body(1.25, 0.05, 1.28, paint, 1.33, -0.22);
      wheels(length, width);
      lamps(length, width, 0.7);
      halfX = 2.15;
      halfZ = 0.93;
    }

    // A flat patch under each vehicle. Cheaper than a shadow map and, on a
    // road this bright, indistinguishable from one.
    const shadow = new Mesh(this.box, this.shadow);
    shadow.scale.set(halfX * 2 + 0.5, 0.01, halfZ * 2 + 0.5);
    shadow.position.set(-0.25, 0.012, 0.3);
    shadow.renderOrder = -3;
    group.add(shadow);

    Object.assign(group.userData, { type, hx: halfX, hz: halfZ, v: 0 });
    return group;
  }

  /** Alternates the two roof lights. */
  flash(data: VehicleData, time: number): void {
    if (!data.lamps) return;
    const red = Math.sin(time * 14) > 0;
    (data.lamps.red.material as MeshStandardMaterial).emissiveIntensity = red ? 3 : 0.1;
    (data.lamps.blue.material as MeshStandardMaterial).emissiveIntensity = red ? 0.1 : 3;
  }
}
