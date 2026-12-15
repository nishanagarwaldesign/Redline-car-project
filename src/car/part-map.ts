import { Vector3 } from 'three';

/**
 * Maps the model's node names onto the groups the site talks about, and says
 * where each group travels when the car explodes.
 *
 * The order matters: the first pattern that matches a node wins, so the
 * catch-all /^Body/ has to come last. Directions are written in the model's
 * own axes and converted by `explodeDirection` below, because the car is
 * rotated a quarter turn when it is added to the scene.
 */
export interface PartRule {
  /** Matched against the node name. */
  readonly pattern: RegExp;
  /** The group the site names in captions and the x-ray legend. */
  readonly group: PartGroup;
  /** Travel direction in model axes, before the quarter-turn is applied. */
  readonly direction: readonly [number, number, number];
  /** Fraction of the explode beat to wait before this group starts moving. */
  readonly delay: number;
}

export type PartGroup =
  | 'bonnet'
  | 'doors'
  | 'roof'
  | 'glass'
  | 'boot'
  | 'wheels'
  | 'interior'
  | 'engine'
  | 'chassis'
  | 'body';

export const partRules: readonly PartRule[] = [
  { pattern: /^BodyHood/, group: 'bonnet', direction: [2, 0.55, 0], delay: 0 },
  { pattern: /^BodyDoorR/, group: 'doors', direction: [0, 0.1, 2], delay: 0.3 },
  { pattern: /^BodyDoorL/, group: 'doors', direction: [0, 0.1, -2], delay: 0.3 },
  { pattern: /^BodyRoofPanel/, group: 'roof', direction: [-0.2, 2.3, 0], delay: 0.16 },
  { pattern: /^BodyWindshield/, group: 'glass', direction: [0.25, 1.25, 0], delay: 0.08 },
  { pattern: /^BodyRearPanelsColor1/, group: 'boot', direction: [-2, 0.6, 0], delay: 0.22 },
  { pattern: /^WheelFrontR|^WheelRearR/, group: 'wheels', direction: [0, 0, 1.15], delay: 0.42 },
  { pattern: /^WheelFrontL|^WheelRearL/, group: 'wheels', direction: [0, 0, -1.15], delay: 0.42 },
  { pattern: /^Interior/, group: 'interior', direction: [0, 0, 0], delay: 0 },
  { pattern: /^Engine/, group: 'engine', direction: [0.7, 1.1, 0], delay: 0.5 },
  { pattern: /^Axles/, group: 'chassis', direction: [0, 0, 0], delay: 0 },
  { pattern: /^Body/, group: 'body', direction: [0, 0, 0], delay: 0 },
];

export const findPartRule = (nodeName: string): PartRule | undefined =>
  partRules.find((rule) => rule.pattern.test(nodeName));

/**
 * The model is added under a node turned a quarter turn about Y, so a
 * direction written as (x, y, z) in model space comes out as (-z, y, x).
 */
export const explodeDirection = ([x, y, z]: readonly [number, number, number]): Vector3 =>
  new Vector3(-z, y, x);
