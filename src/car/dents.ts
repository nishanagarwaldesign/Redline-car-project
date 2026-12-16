import { Vector3, type BufferAttribute, type Mesh } from 'three';

import type { CarSurface } from './car-model';

/**
 * Real dents in the bodywork.
 *
 * Rather than a damage texture, the impact pushes the actual vertices in:
 * every vertex within the dent's radius is moved towards the car's centre
 * by an amount that falls off with distance and is jittered per vertex, so
 * the panel creases rather than denting into a smooth bowl. Normals are
 * recomputed, so the crease catches the light.
 *
 * Each mesh keeps its original geometry the first time it is hit, so the
 * whole car can be made new again in one pass.
 */
export class Dents {
  /** Meshes whose geometry has been replaced by a dented clone. */
  private readonly dented: Mesh[] = [];

  constructor(private readonly surfaces: readonly CarSurface[]) {}

  /**
   * @param at      Where the impact was, in world space.
   * @param radius  How wide the dent reaches, in metres.
   * @param depth   How far in it pushes.
   * @param towards The car's centre, which the metal is pushed towards.
   */
  add(at: Vector3, radius: number, depth: number, towards: Vector3): void {
    const localAt = new Vector3();
    const localTowards = new Vector3();
    const vertex = new Vector3();
    const worldScale = new Vector3();
    const centre = new Vector3();

    for (const surface of this.surfaces) {
      // Only outer bodywork dents: not the wheels, not the lamps, and not
      // the glass, which would look like a bug rather than like damage.
      if (!surface.exterior || surface.group === 'wheels' || surface.lamp) continue;
      if (/Glass/i.test(surface.mesh.name)) continue;

      const mesh = surface.mesh;
      const geometry = mesh.geometry;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      mesh.getWorldScale(worldScale);

      const scale =
        Math.max(Math.abs(worldScale.x), Math.abs(worldScale.y), Math.abs(worldScale.z)) || 1;

      // Cheap reject: is the dent anywhere near this panel at all?
      centre.copy(geometry.boundingSphere!.center);
      mesh.localToWorld(centre);
      if (centre.distanceTo(at) > radius + geometry.boundingSphere!.radius * scale) continue;

      if (!mesh.userData.originalGeometry) {
        mesh.userData.originalGeometry = geometry;
        mesh.geometry = geometry.clone();
        this.dented.push(mesh);
      }

      const position = mesh.geometry.attributes.position as BufferAttribute;
      const localRadius = radius / scale;
      const localDepth = depth / scale;

      localAt.copy(at);
      mesh.worldToLocal(localAt);
      localTowards.copy(towards);
      mesh.worldToLocal(localTowards);

      let moved = false;
      for (let i = 0; i < position.count; i++) {
        vertex.fromBufferAttribute(position, i);
        const distance = vertex.distanceTo(localAt);
        if (distance >= localRadius) continue;

        const falloff = 1 - distance / localRadius;
        // A cheap hash off the index and the x coordinate: the same vertex
        // always moves the same amount, so repeated hits do not shimmer.
        const noise = Math.sin(i * 12.9898 + vertex.x * 78.233) * 43758.5453;
        const jitter = noise - Math.floor(noise);
        // Squared falloff: a sharp pit rather than a soft bowl.
        const push = localDepth * falloff * falloff * (0.55 + 0.9 * jitter);

        vertex.addScaledVector(localTowards.clone().sub(vertex).normalize(), push);
        position.setXYZ(i, vertex.x, vertex.y, vertex.z);
        moved = true;
      }

      if (moved) {
        position.needsUpdate = true;
        if (mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
      }
    }
  }

  /** Puts every panel back. */
  clear(): void {
    for (const mesh of this.dented) {
      mesh.geometry.dispose();
      mesh.geometry = mesh.userData.originalGeometry as Mesh['geometry'];
      delete mesh.userData.originalGeometry;
    }
    this.dented.length = 0;
  }
}

