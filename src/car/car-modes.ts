import type { MeshStandardMaterial, ShaderMaterial } from 'three';

import type { CarState } from '../content/beat-states';
import { clamp, lerp, smoothstep } from '../lib/math';
import type { CarModel, CarSurface } from './car-model';

/**
 * How the imported model responds to the mechanical modes.
 *
 * Three things happen here, all driven by the blended state rather than by
 * any mode flag: parts travel out along their seams, surfaces fade, and the
 * fresnel shells light up so the faded bodywork still reads as a shape.
 */

/** Explode travel runs a little ahead of the beat so the last part lands on time. */
const EXPLODE_LEAD = 1.55;

export interface ModeInputs {
  /** The blended beat state. */
  readonly state: CarState;
  /** Part groups currently picked out, or null for all of them. */
  readonly selected: ReadonlySet<string> | null;
  /** Headlamp brightness, 0 to 1. */
  readonly lights: number;
  /** Indicator brightness, 0 to 1. */
  readonly signal: number;
}

export function applyCarModes(car: CarModel, inputs: ModeInputs, dt: number): void {
  if (!car.ready) return;

  const { state, selected } = inputs;
  const fadeRate = Math.min(1, dt * 5);

  movePartsApart(car, state.explode, selected, fadeRate);

  // Interior dims as x-ray comes in, except where a beat asks for it back.
  const interiorFade = lerp(1, state.interior * 0.7, clamp(state.xray * 1.5));
  // The model's own engine gives way to the procedural organs.
  const modelEngineFade = 1 - clamp(state.organs + state.engine + state.ev);

  const groupFade = new Map<string, number>();
  const fadeOf = (group: string) =>
    groupFade.get(group) ?? car.parts.find((part) => part.group === group)?.fade ?? 1;

  for (const surface of car.surfaces) {
    if (!groupFade.has(surface.group)) groupFade.set(surface.group, fadeOf(surface.group));
    applySurface(surface, state, groupFade.get(surface.group)!, interiorFade, modelEngineFade, inputs);
  }
}

/**
 * Slides each group out along its seam. The per-group delay staggers the
 * sequence -- bonnet first, wheels last -- and the smoothstep means each
 * part eases out of rest and into place rather than sliding linearly.
 */
function movePartsApart(
  car: CarModel,
  explode: number,
  selected: ReadonlySet<string> | null,
  fadeRate: number,
): void {
  for (const part of car.parts) {
    // Interior, engine and chassis are never dimmed by a selection: they are
    // the context that makes the selected part legible.
    const structural = ['interior', 'engine', 'chassis'].includes(part.group);
    const wanted = !selected || selected.has(part.group) || structural ? 1 : 0;
    part.fade += (wanted - part.fade) * fadeRate;

    const travel = smoothstep(clamp(explode * EXPLODE_LEAD - part.delay));
    part.node.position.copy(part.home).addScaledVector(part.direction, travel);
  }
}

function applySurface(
  surface: CarSurface,
  state: CarState,
  fade: number,
  interiorFade: number,
  modelEngineFade: number,
  inputs: ModeInputs,
): void {
  let opacity = surface.baseOpacity;

  if (surface.exterior) {
    // Wheels stay more solid than the bodywork: a car with transparent
    // tyres reads as broken rather than as a cutaway.
    opacity *= surface.group === 'wheels' ? 1 - state.xray * 0.82 : 1 - state.xray * 0.975;
  } else if (surface.group === 'interior') {
    opacity *= interiorFade * (1 - state.engine);
  } else if (surface.group === 'engine') {
    opacity *= modelEngineFade;
  } else {
    opacity *= (1 - state.xray * 0.92) * (1 - state.engine * 0.9);
  }

  // Roof, glass and the other upper surfaces lift away for the cabin beats.
  if (surface.top) opacity *= 1 - state.cabin;

  const material = surface.material as MeshStandardMaterial;

  if (surface.exterior && !surface.lamp) {
    // Unselected bodywork darkens rather than disappearing, so the car keeps
    // its silhouette while one group is picked out.
    material.color.copy(surface.baseColor).multiplyScalar(0.74 + 0.26 * fade);
  }

  const transparent = opacity < 0.985 || surface.baseOpacity < 1;
  if (material.transparent !== transparent) material.transparent = transparent;
  material.opacity = opacity;
  // Writing depth only when nearly solid stops faded panels from punching
  // holes in the organs behind them.
  material.depthWrite = opacity > 0.6;
  surface.mesh.visible = opacity > 0.01;

  applyEdgeShell(surface, state);
  applyEmissive(surface, state, inputs);
}

/** The fresnel outline that keeps a faded panel readable. */
function applyEdgeShell(surface: CarSurface, state: CarState): void {
  if (!surface.edge) return;

  const uniforms = (surface.edge.material as ShaderMaterial).uniforms;
  uniforms.uAmt.value =
    state.xray * 0.45 * (surface.group === 'wheels' ? 1 : 1 - state.engine * 0.97);
  surface.edge.visible = state.xray > 0.01;
}

function applyEmissive(surface: CarSurface, state: CarState, inputs: ModeInputs): void {
  const material = surface.material as MeshStandardMaterial & {
    userData: { baseIntensity?: number };
  };

  if (surface.lamp) {
    const level =
      surface.lamp === 'Headlight'
        ? inputs.lights
        : surface.lamp === 'Brakelight'
          ? inputs.lights * 0.9
          : inputs.signal;
    // Lamps go out in x-ray: a glowing headlamp inside a glass body reads
    // as a bug rather than as a light.
    material.emissiveIntensity = (material.userData.baseIntensity ?? 1) * level * (1 - state.xray);
    return;
  }

  if (surface.baseEmissive) material.emissive.copy(surface.baseEmissive);
}
