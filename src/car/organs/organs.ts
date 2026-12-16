import {
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
} from 'three';

import type { CarState } from '../../content/beat-states';
import { palette } from '../palette';
import { buildChassis } from './chassis';
import { createContext, type OrganContext, type OrganParams, type PartRecord } from './context';
import { buildDrivetrain, type DriveLayout, type Drivetrain } from './drivetrain';
import { buildElectric } from './electric';
import { buildEngine, updateEngine, type EngineParts } from './engine';

/** How many particles ride the flow paths. */
const FLOW_PARTICLES = 240;

/**
 * The car's mechanical insides, generated rather than modelled.
 *
 * The imported model has no engine bay or drivetrain to speak of, so every
 * organ here is built from primitives against the car's measured
 * dimensions. Nothing is rebuilt when a mode changes: all three drive
 * layouts and both powertrains exist at once and are faded by tag, so a
 * switch is an animation rather than a stall.
 */
export class Organs {
  readonly root = new Group();

  private readonly context: OrganContext;
  private readonly engine: EngineParts;
  private readonly drivetrain: Drivetrain;

  private readonly flow: InstancedMesh;
  private readonly flowMaterial: MeshBasicMaterial;

  /** Which layout is selected, and how far each has faded towards it. */
  private layout: DriveLayout = 'fwd';
  private readonly layoutFade: Record<DriveLayout, number> = { fwd: 1, rwd: 0, awd: 0 };

  /** Part group picked out, or null for all. */
  selected: ReadonlySet<string> | null = null;
  /** Glossary key currently highlighted. */
  highlighted: string | null = null;
  /** Run the flow backwards, for regenerative braking. */
  regen = false;

  constructor(params: OrganParams) {
    this.context = createContext(params);

    const parts = new Group();
    this.root.add(parts);

    this.engine = buildEngine(this.context, parts);
    this.drivetrain = buildDrivetrain(this.context, parts);
    buildChassis(this.context, parts);
    buildElectric(this.context, parts);

    this.flowMaterial = new MeshBasicMaterial({
      color: palette.accent,
      transparent: true,
      // Drawn over everything: the point is the route, not where it sits in
      // the depth order.
      depthTest: false,
    });
    this.flow = new InstancedMesh(new SphereGeometry(0.024, 10, 8), this.flowMaterial, FLOW_PARTICLES);
    this.flow.renderOrder = 10;
    this.root.add(this.flow);
  }

  /** Label anchor points, by glossary key. */
  get anchors(): Record<string, Vector3> {
    return this.context.anchors;
  }

  /** Where the engine currently sits, for the engine beat's camera. */
  get enginePosition(): Vector3 {
    return this.engine.group.position;
  }

  /** How much the engine is currently enlarged, so a label can clear it. */
  get engineScale(): number {
    return this.engine.group.scale.y;
  }

  setLayout(layout: DriveLayout): void {
    this.layout = layout;
  }

  /** Anchors that move with the selected layout. */
  layoutAnchors(): Record<string, Vector3> {
    return this.drivetrain.layoutAnchors[this.layout];
  }

  /**
   * Turns the crank and returns which stroke each cylinder is on.
   * `angle` is in degrees and runs continuously, not wrapped.
   */
  turnEngine(angle: number, engineAmount: number): number[] {
    return updateEngine(this.engine, angle, palette, engineAmount);
  }

  update(state: CarState, dt: number, elapsed: number): void {
    this.updateLayout(dt);
    this.poseEngine(state);
    this.updateMaterials(state);
    this.updateFlow(state, elapsed);

    this.root.visible = state.organs > 0.01 || state.engine > 0.01;
  }

  /** Eases each layout's weight towards the selected one. */
  private updateLayout(dt: number): void {
    const rate = Math.min(1, dt * 6);
    for (const key of ['fwd', 'rwd', 'awd'] as const) {
      this.layoutFade[key] += ((this.layout === key ? 1 : 0) - this.layoutFade[key]) * rate;
    }
  }

  /**
   * Front drive mounts the engine across the car; the other layouts turn it
   * to lie along it. The engine also grows on its own beat, so the cylinders
   * are big enough to watch.
   */
  private poseEngine(state: CarState): void {
    const transverse = this.layoutFade.fwd;

    this.engine.group.position.lerpVectors(
      this.engine.longitudinal,
      this.engine.transverse,
      transverse,
    );
    this.engine.group.rotation.y = ((1 - transverse) * Math.PI) / 2;
    this.engine.group.scale.setScalar(1 + state.engine * 0.7);
  }

  /**
   * Resolves every part's opacity from its tags.
   *
   * This is where the modes actually take effect: a part tagged `ice` fades
   * out as `ev` rises, a part tagged `rwd` follows that layout's weight, and
   * everything that is not the engine dims back on the engine beat so the
   * cylinders are not lost in the clutter.
   */
  private updateMaterials(state: CarState): void {
    for (const record of this.context.records) {
      let opacity = record.base;
      const { tags } = record;

      if (tags.includes('int')) {
        opacity *= state.interior * (tags.includes('bag') ? state.bags : 1);
      }

      if (tags.includes('org')) {
        opacity *= tags.includes('eng') ? Math.max(state.organs, state.engine) : state.organs;
        if (tags.includes('ice')) opacity *= 1 - state.ev;
        if (tags.includes('ev')) opacity *= state.ev;

        opacity *= this.layoutWeight(tags, state);

        // Everything that is not engine recedes while the engine is studied.
        if (!tags.includes('eng') && state.engine > 0) opacity *= 1 - state.engine * 0.75;
      }

      let colour = record.color;
      if (record.dynamic) {
        opacity *= record.dynamic[0];
        colour = record.dynamic[1];
      }
      if (record.dynamicOpacity !== undefined) opacity *= record.dynamicOpacity;

      record.material.color.copy(colour);
      if (this.isHighlighted(record)) record.material.color.lerp(palette.accent, 0.85);

      record.material.opacity = opacity;
      record.material.visible = opacity > 0.01;
    }
  }

  /** How much a layout-specific part should show. */
  private layoutWeight(tags: PartRecord['tags'], state: CarState): number {
    const layoutTagged =
      tags.includes('fwd') || tags.includes('rwd') || tags.includes('awd');
    if (!layoutTagged) return 1;

    let weight = 0;
    for (const key of ['fwd', 'rwd', 'awd'] as const) {
      if (tags.includes(key)) weight = Math.max(weight, this.layoutFade[key]);
    }
    // `evo` parts are shared with the electric drivetrain, so they survive
    // the swap even though their layout tag would otherwise hide them.
    if (tags.includes('evo')) weight = Math.max(weight, state.ev);

    return tags.includes('ice')
      ? weight
      : Math.max(weight * (1 - state.ev), tags.includes('evo') ? state.ev : 0);
  }

  private isHighlighted(record: PartRecord): boolean {
    if (record.tags.includes('ghost') || record.tags.includes('liner')) return false;
    return this.highlighted !== null && record.key === this.highlighted;
  }

  /**
   * Moves the flow particles along the current route.
   *
   * Particles are spread across the routes and along each one, with every
   * fourth made visible so the stream reads as discrete pulses rather than a
   * solid line. Under regenerative braking the electric route runs backwards.
   */
  private updateFlow(state: CarState, elapsed: number): void {
    const amount = state.flow;
    this.flowMaterial.opacity = amount;
    this.flow.visible = amount > 0.01;
    if (amount <= 0.01) return;

    const electric = state.ev > 0.5;
    const routes = electric ? this.drivetrain.paths.ev : this.drivetrain.paths[this.layout];
    const perRoute = Math.floor(FLOW_PARTICLES / routes.length);

    const matrix = new Matrix4();
    const point = new Vector3();

    for (let i = 0; i < FLOW_PARTICLES; i++) {
      const route = routes[Math.min(routes.length - 1, Math.floor(i / perRoute))];
      const spacing = (i % perRoute) / perRoute;

      let t = (elapsed * 0.35 + spacing) % 1;
      if (this.regen && electric) t = 1 - t;
      route.getPointAt(t, point);

      // Brightest in the middle of a run, and only every fourth is drawn.
      const size = (i % 4 ? 0 : 1) * (0.5 + 0.4 * Math.sin(t * Math.PI)) * amount;
      matrix.makeScale(size, size, size).setPosition(point);
      this.flow.setMatrixAt(i, matrix);
    }

    this.flow.instanceMatrix.needsUpdate = true;
  }
}

export type { DriveLayout };
