import { Box3, Group, Mesh, Object3D, Quaternion, Vector3, type Material } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

import { anchorWorldPosition, buildAnchors, type AnchorTable } from './anchors';
import { measureAxle } from './axle';
import { createEdgeMaterial, lampName, pickName, tintMaterial, type LightName, type Tint } from './materials';
import { palette } from './palette';
import { explodeDirection, findPartRule, type PartGroup } from './part-map';

/** Measurements taken off the model once it is loaded and sitting on the floor. */
export interface CarDimensions {
  /** Overall length, nose to tail, in metres. */
  readonly length: number;
  /** Width across the body panels, excluding the mirrors. */
  readonly width: number;
  /** Roof height above the floor. */
  readonly height: number;
  /** Wheelbase, front axle to rear axle. */
  readonly wheelbase: number;
  /** Wheel radius. */
  readonly wheelRadius: number;
  /** Front overhang, nose to front axle. */
  readonly frontOverhang: number;
  /** X of the front axle. */
  readonly frontAxleX: number;
  /** X of the rear axle. */
  readonly rearAxleX: number;
  /** Z of the right-hand wheel centre, i.e. half the track. */
  readonly trackHalf: number;
}

/** One group of bodywork that moves as a unit when the car explodes. */
export interface CarPart {
  readonly node: Object3D;
  readonly group: PartGroup;
  /** Resting position, so the part can always be put back. */
  readonly home: Vector3;
  /** Direction of travel, in scene axes. */
  readonly direction: Vector3;
  /** Fraction of the explode beat to wait before moving. */
  readonly delay: number;
  fade: number;
}

/** One mesh, with everything later beats need to recolour or fade it. */
export interface CarSurface {
  readonly mesh: Mesh;
  readonly material: Material;
  readonly group: PartGroup;
  /** Opacity before anything fades it. */
  readonly baseOpacity: number;
  /** Outer bodywork, as opposed to interior, engine or chassis. */
  readonly exterior: boolean;
  /** The fresnel shell used by x-ray mode, for exterior meshes only. */
  readonly edge: Mesh | null;
  readonly lamp: LightName | null;
  /**
   * Glass, roof and other upper surfaces, which lift away first so the cabin
   * can be seen without exploding the whole car.
   */
  readonly top: boolean;
  readonly baseColor: import('three').Color;
  readonly baseEmissive: import('three').Color | null;
  readonly tint: Tint;
}

/** Steering pivot for one front wheel. */
export interface Steer {
  readonly pivot: Object3D;
  readonly axis: Vector3;
  readonly sign: number;
}

const WHEEL_NAMES = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'] as const;

/** Assumed download size for progress, if the server sends no content-length. */
const ASSUMED_BYTES = 3_300_000;

export class CarModel {
  readonly root = new Group();

  /** Nodes that spin with road speed. */
  readonly spinners: Object3D[] = [];
  /** Front wheels, which also steer. */
  readonly steers: Steer[] = [];
  readonly parts: CarPart[] = [];
  readonly surfaces: CarSurface[] = [];
  readonly nodes: Record<string, Object3D> = {};

  dimensions: CarDimensions | null = null;
  ready = false;

  /** Label anchor points, in the local space of the part each rides on. */
  private anchors: AnchorTable = {};

  constructor() {
    this.root.visible = false;
  }

  /**
   * Fetches and parses the model. The brief's one hard rule here is that the
   * geometry arrives as a plain .glb after first paint, never embedded in a
   * script, so the page is interactive while the 3.2 MB is still coming down.
   */
  async load(url: string, onProgress?: (fraction: number) => void): Promise<void> {
    const response = await fetch(url);
    if (!response.ok || !response.body) throw new Error(`Could not fetch ${url}`);

    const total = Number(response.headers.get('content-length')) || ASSUMED_BYTES;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      // Held below 1 until the bytes are actually all in, so the bar never
      // sits full while the parse is still running.
      onProgress?.(Math.min(0.99, received / total));
    }
    onProgress?.(1);

    const buffer = new Uint8Array(received);
    let at = 0;
    for (const chunk of chunks) {
      buffer.set(chunk, at);
      at += chunk.length;
    }

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    const gltf = await loader.parseAsync(buffer.buffer as ArrayBuffer, '');
    this.setup(gltf.scene);
    this.ready = true;
  }

  /**
   * Turns the imported scene into something the site can drive: facing down
   * the right axis, sitting on the floor, with wheels that turn and bodywork
   * grouped into the parts the captions name.
   */
  private setup(scene: Object3D): void {
    // The model is built facing +Z; the site works in +X.
    const turned = new Group();
    turned.rotation.y = Math.PI / 2;
    turned.add(scene);
    this.root.add(turned);
    this.root.updateMatrixWorld(true);

    // Centre lengthways on the origin.
    const bounds = new Box3().setFromObject(scene);
    this.root.position.x = -(bounds.min.x + bounds.max.x) / 2;
    this.root.updateMatrixWorld(true);

    scene.traverse((node) => {
      if (node.name) this.nodes[node.name] = node;
    });

    this.rigWheels();
    this.collectParts();
    this.prepareSurfaces(scene);
    this.dropToFloor();
    this.dimensions = this.measure();

    const underside = this.nodes.BodyUnderside ?? scene;
    this.anchors = buildAnchors(
      this.nodes,
      (name) => this.boxOf(name),
      underside,
      this.dimensions.wheelRadius,
    );
  }

  /**
   * Gives each wheel a steering pivot and a spin node.
   *
   * The model's wheels are single rigid nodes, so rolling them would also
   * roll the brake calipers. Each wheel is rebuilt as pivot -> spin, with the
   * brake pads left on the pivot (they steer but do not rotate) and
   * everything else moved onto the spin node.
   */
  private rigWheels(): void {
    for (const name of WHEEL_NAMES) {
      const wheel = this.nodes[name];
      if (!wheel) continue;

      const { centre, axis } = measureAxle(wheel);

      const pivot = new Object3D();
      pivot.position.copy(wheel.worldToLocal(centre.clone()));
      wheel.add(pivot);

      const spin = new Object3D();
      pivot.add(spin);
      wheel.updateMatrixWorld(true);

      for (const child of [...wheel.children]) {
        if (child === pivot) continue;
        (/BrakePad/.test(child.name) ? pivot : spin).attach(child);
      }

      const inverse = wheel.matrixWorld.clone().invert();
      const up = new Vector3(0, 1, 0).transformDirection(inverse);
      const sign = Math.sign(wheel.matrixWorld.determinant()) || 1;

      // The front wheels are modelled with a little toe already in them.
      // Cancelling it into the pivot's rest pose means steering can be driven
      // from zero and the wheels still point straight ahead at rest.
      const toe = /Front/.test(name) ? Math.atan2(-axis.x, axis.z) : 0;
      const rest = new Quaternion().setFromAxisAngle(up, toe * sign).multiply(pivot.quaternion);
      pivot.userData.rest = rest;
      pivot.quaternion.copy(rest);
      wheel.updateMatrixWorld(true);

      spin.userData.axis = axis.clone().transformDirection(inverse);
      spin.userData.sign = sign;
      this.spinners.push(spin);

      if (/Front/.test(name)) this.steers.push({ pivot, axis: up, sign });
    }
  }

  /** Groups the top-level bodywork nodes into the parts the explode beat moves. */
  private collectParts(): void {
    const underside = this.nodes.BodyUnderside;
    if (!underside) return;

    for (const node of [...underside.children]) {
      const rule = findPartRule(node.name);
      if (!rule) continue;

      this.parts.push({
        node,
        group: rule.group,
        home: node.position.clone(),
        direction: explodeDirection(rule.direction),
        delay: rule.delay,
        fade: 1,
      });
    }
  }

  /** Retints every mesh and attaches its x-ray shell. */
  private prepareSurfaces(scene: Object3D): void {
    const underside = this.nodes.BodyUnderside;

    const groupOf = (mesh: Object3D): PartGroup => {
      let node: Object3D | null = mesh;
      while (node && node.parent !== underside) node = node.parent;
      return this.parts.find((part) => part.node === node)?.group ?? 'body';
    };

    const meshes: Mesh[] = [];
    scene.traverse((node) => {
      if ((node as Mesh).isMesh) meshes.push(node as Mesh);
    });

    for (const mesh of meshes) {
      const group = mesh === underside || !mesh.parent ? 'body' : groupOf(mesh);
      const source = mesh.material as Material;
      const materialName = source.name || '';

      const { material, tint } = tintMaterial(source);

      // Transmission is dropped everywhere: it costs a full extra render
      // target and reads as a faint smear against the white floor.
      const physical = material as { transmission?: number; opacity: number; transparent: boolean };
      if (physical.transmission) {
        physical.transmission = 0;
        physical.opacity = Math.min(physical.opacity, 0.7);
      }

      const baseOpacity = material.transparent ? material.opacity : 1;
      // Everything is made transparent up front so beats can fade any mesh
      // without swapping materials mid-scroll.
      material.transparent = true;
      mesh.material = material;
      mesh.castShadow = group !== 'interior';
      mesh.receiveShadow = true;

      const exterior = !['interior', 'engine', 'chassis'].includes(group);
      let edge: Mesh | null = null;
      if (exterior) {
        edge = new Mesh(mesh.geometry, createEdgeMaterial(palette.edge));
        edge.renderOrder = 5;
        edge.raycast = () => {};
        mesh.add(edge);
      }

      const lamp = lampName(materialName);
      const standard = material as unknown as {
        emissiveIntensity?: number;
        emissive?: import('three').Color;
        userData: Record<string, unknown>;
      };
      if (lamp) {
        standard.userData.baseIntensity = standard.emissiveIntensity ?? 1;
        if (lamp === 'Headlight') {
          standard.emissive?.set('#ff1408');
          standard.userData.baseIntensity = Math.max(standard.userData.baseIntensity as number, 6);
        }
      }

      mesh.userData.pick = pickName(mesh, group, materialName);

      this.surfaces.push({
        mesh,
        material,
        group,
        baseOpacity,
        exterior,
        edge,
        lamp,
        top:
          materialName === 'Glass' ||
          /Windshield|RoofPanel|InteriorCage|RearHatch|Gasket|Wipers/.test(
            `${mesh.name} ${mesh.parent?.name ?? ''}`,
          ),
        baseColor: (material as unknown as { color: import('three').Color }).color.clone(),
        baseEmissive: standard.emissive ? standard.emissive.clone() : null,
        tint,
      });
    }
  }

  /** Lowers the car until the tyres touch y = 0. */
  private dropToFloor(): void {
    const front = this.boxOf('WheelFrontR');
    const rear = this.boxOf('WheelRearR');
    if (!front || !rear) return;

    this.root.position.y -= Math.min(front.min.y, rear.min.y);
    this.root.updateMatrixWorld(true);
  }

  private measure(): CarDimensions {
    const whole = new Box3().setFromObject(this.root, true);
    const front = this.boxOf('WheelFrontR')!;
    const rear = this.boxOf('WheelRearR')!;
    const body = this.boxOf('BodyPanelsColor2') ?? whole;

    const frontCentre = front.getCenter(new Vector3());
    const rearCentre = rear.getCenter(new Vector3());

    return {
      length: whole.max.x - whole.min.x,
      width: body.max.z - body.min.z,
      height: whole.max.y,
      wheelbase: frontCentre.x - rearCentre.x,
      wheelRadius: (front.max.y - front.min.y) / 2,
      frontOverhang: whole.max.x - frontCentre.x,
      frontAxleX: frontCentre.x,
      rearAxleX: rearCentre.x,
      trackHalf: frontCentre.z,
    };
  }

  /** Rolls every wheel to `angle` radians. */
  spin(angle: number): void {
    for (const node of this.spinners) {
      const { axis, sign } = node.userData as { axis: Vector3; sign: number };
      node.quaternion.setFromAxisAngle(axis, -angle * sign);
    }
  }

  /**
   * Turns the front wheels by `angle` radians, about their own rest pose, so
   * the toe the model is built with is kept.
   */
  steer(angle: number): void {
    for (const { pivot, axis, sign } of this.steers) {
      pivot.quaternion
        .setFromAxisAngle(axis, angle * sign)
        .premultiply(pivot.userData.rest as Quaternion);
    }
  }

  /** Where a label for `key` should point, in world space. */
  anchorOf(key: string): Vector3 | null {
    return anchorWorldPosition(this.anchors, key);
  }

  /** World-space bounds of a named node, or null if the model has no such node. */
  boxOf(name: string): Box3 | null {
    const node = this.nodes[name];
    return node ? new Box3().setFromObject(node, true) : null;
  }
}
