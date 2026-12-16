import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  Points,
  PointsMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';

import { between, oneOf } from './world';

/** The most sparks alive at once. */
const MAX_SPARKS = 260;
/** The most pieces of debris. */
const MAX_DEBRIS = 90;
/** How many smoke sprites exist; they are recycled rather than created. */
const SMOKE_SPRITES = 40;

interface Spark {
  p: Vector3;
  v: Vector3;
  life: number;
  t: number;
}

interface Debris {
  p: Vector3;
  v: Vector3;
  /** Rotation, and its rate. */
  r: Vector3;
  w: Vector3;
  /** Size, colour and remaining life. */
  s: number;
  c: string;
  life: number;
}

interface Smoke {
  sprite: Sprite;
  p: Vector3;
  v: Vector3;
  t: number;
  life: number;
  size: number;
}

/**
 * Three kinds of debris, each drawn in a single call.
 *
 * Sparks are one `Points` cloud whose colours are written per vertex, so
 * they cool from white through orange as they fall. Broken bodywork is one
 * instanced box mesh that tumbles and bounces. Tyre smoke is a pool of
 * sprites, reused rather than allocated, so a long skid never grows the
 * heap.
 */
export class Effects {
  private readonly sparks: Spark[] = [];
  private readonly debris: Debris[] = [];
  private readonly smoke: Smoke[] = [];

  private readonly points: Points;
  private readonly boxes: InstancedMesh;
  private readonly pool: Sprite[] = [];

  private readonly dummy = new Object3D();
  private readonly colour = new Color();

  constructor(parent: Group) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3));

    this.points = new Points(
      geometry,
      new PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, depthWrite: false }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    parent.add(this.points);

    this.boxes = new InstancedMesh(
      new BoxGeometry(1, 1, 1),
      new MeshStandardMaterial({ roughness: 0.5, metalness: 0.4 }),
      MAX_DEBRIS,
    );
    this.boxes.frustumCulled = false;
    this.boxes.count = 0;
    parent.add(this.boxes);

    const texture = createSmokeTexture();
    for (let i = 0; i < SMOKE_SPRITES; i++) {
      const sprite = new Sprite(
        new SpriteMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0 }),
      );
      sprite.visible = false;
      parent.add(sprite);
      this.pool.push(sprite);
    }
  }

  clear(): void {
    this.sparks.length = 0;
    this.debris.length = 0;
    this.smoke.length = 0;
    for (const sprite of this.pool) sprite.visible = false;
    this.boxes.count = 0;
    this.sync();
  }

  /**
   * A shower of sparks, or of broken bodywork.
   *
   * Everything is thrown backwards in proportion to road speed, which is
   * what sells the car being the thing that is moving.
   */
  burst(at: Vector3, speed: number, count: number, kind: 'spark' | 'debris'): void {
    count = Math.round(count);

    if (kind === 'debris') {
      for (let i = 0; i < count && this.debris.length < MAX_DEBRIS; i++) {
        this.debris.push({
          p: at.clone().add(new Vector3(between(-0.4, 0.4), between(-0.2, 0.3), between(-0.5, 0.5))),
          v: new Vector3(between(-3, 6) - speed * 0.25, between(2, 6.5), between(-5, 5)),
          r: new Vector3(between(0, 6), between(0, 6), between(0, 6)),
          w: new Vector3(between(-12, 12), between(-12, 12), between(-12, 12)),
          s: between(0.05, 0.2),
          // Body panel greys, a dark piece, and the odd red one.
          c: oneOf(['#b9bec6', '#b9bec6', '#1a1c1f', '#0c0d0f', '#e10600', '#dfe6ee']),
          life: between(1.6, 2.6),
        });
      }
      return;
    }

    for (let i = 0; i < count && this.sparks.length < MAX_SPARKS; i++) {
      this.sparks.push({
        p: at.clone(),
        v: new Vector3(between(-6, 3) - speed * 0.3, between(0.5, 3.5), between(-3.5, 3.5)),
        life: between(0.25, 0.6),
        t: 0,
      });
    }
  }

  /** Tyre smoke, or the plume off a wrecked car. */
  puff(at: Vector3, count: number, speed: number, size = 1): void {
    for (let i = 0; i < count; i++) {
      const sprite = this.pool.find((s) => !s.visible);
      if (!sprite) return;
      sprite.visible = true;
      this.smoke.push({
        sprite,
        p: at.clone().add(new Vector3(between(-0.3, 0.3), 0, between(-0.3, 0.3))),
        v: new Vector3(-speed * 0.55 + between(-1, 1), between(0.3, 1), between(-0.6, 0.6)),
        t: 0,
        life: between(0.9, 1.5),
        size,
      });
    }
  }

  update(dt: number, speed: number): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const spark = this.sparks[i];
      spark.t += dt;
      spark.v.y -= 9.8 * dt;
      spark.p.addScaledVector(spark.v, dt);
      // Bounce off the road, losing most of the energy.
      if (spark.p.y < 0.02) {
        spark.p.y = 0.02;
        spark.v.y *= -0.35;
      }
      if (spark.t > spark.life) this.sparks.splice(i, 1);
    }

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const piece = this.debris[i];
      piece.life -= dt;
      piece.v.y -= 9.8 * dt;
      piece.p.addScaledVector(piece.v, dt);
      piece.r.addScaledVector(piece.w, dt);
      if (piece.p.y < piece.s / 2) {
        piece.p.y = piece.s / 2;
        piece.v.y *= -0.3;
        // Dragged backwards by the road it has landed on.
        piece.v.x = piece.v.x * 0.6 - speed * 0.4;
        piece.v.z *= 0.6;
        piece.w.multiplyScalar(0.6);
      }
      if (piece.life < 0 || piece.p.x < -40) this.debris.splice(i, 1);
    }

    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const puff = this.smoke[i];
      puff.t += dt;
      puff.p.addScaledVector(puff.v, dt);

      const age = puff.t / puff.life;
      puff.sprite.position.copy(puff.p);
      puff.sprite.scale.setScalar((0.5 + age * 2.2) * puff.size);
      puff.sprite.material.opacity = 0.5 * (1 - age);
      if (age >= 1) {
        puff.sprite.visible = false;
        this.smoke.splice(i, 1);
      }
    }

    this.sync();
  }

  /** Writes this frame's particles into the two shared buffers. */
  private sync(): void {
    const position = this.points.geometry.attributes.position as BufferAttribute;
    const color = this.points.geometry.attributes.color as BufferAttribute;

    for (let i = 0; i < MAX_SPARKS; i++) {
      const spark = this.sparks[i];
      if (!spark) {
        // Parked under the road rather than removed, so the buffer can stay
        // a fixed size.
        position.setXYZ(i, 0, -50, 0);
        continue;
      }
      position.setXYZ(i, spark.p.x, spark.p.y, spark.p.z);
      const age = spark.t / spark.life;
      this.colour.setRGB(1, 0.85 - age * 0.5, 0.35 - age * 0.3);
      color.setXYZ(i, this.colour.r, this.colour.g, this.colour.b);
    }
    position.needsUpdate = true;
    color.needsUpdate = true;

    this.boxes.count = this.debris.length;
    this.debris.forEach((piece, i) => {
      this.dummy.position.copy(piece.p);
      this.dummy.rotation.set(piece.r.x, piece.r.y, piece.r.z);
      // Flattened: panels, not cubes.
      this.dummy.scale.set(piece.s, piece.s * 0.35, piece.s * 0.8);
      this.dummy.updateMatrix();
      this.boxes.setMatrixAt(i, this.dummy.matrix);
      this.boxes.setColorAt(i, this.colour.set(piece.c));
    });
    this.boxes.instanceMatrix.needsUpdate = true;
    if (this.boxes.instanceColor) this.boxes.instanceColor.needsUpdate = true;
  }
}

/** A soft grey disc, painted once. */
function createSmokeTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;

  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(150,152,156,.55)');
  gradient.addColorStop(1, 'rgba(150,152,156,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);

  return new CanvasTexture(canvas);
}
