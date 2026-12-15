import type { BeatId } from './beats';

/**
 * How much of each mechanical mode is showing on each beat.
 *
 * The frame blends between the two beats either side of the scroll position
 * and then damps the result, so a mode never snaps on; everything downstream
 * reads these as continuous 0..1 amounts rather than booleans.
 */
export interface CarState {
  /** Body to glass: fades the panels and lights the fresnel shells. */
  xray: number;
  /** The cabin's own trim and seats. */
  interior: number;
  /** The mechanical organs: engine, drivetrain, tank, suspension. */
  organs: number;
  /** Close on the engine, with the rest of the organs dimmed back. */
  engine: number;
  /** Power-flow particles running along the drivetrain. */
  flow: number;
  /** Electric: battery and motor in, engine and tank and exhaust out. */
  ev: number;
  /** Airbags, shown with the seats. */
  bags: number;
  /** Panels travelling out along their seams. */
  explode: number;
  /** Roof and glass lifted away so the cabin can be seen. */
  cabin: number;
}

export const emptyState = (): CarState => ({
  xray: 0,
  interior: 0,
  organs: 0,
  engine: 0,
  flow: 0,
  ev: 0,
  bags: 0,
  explode: 0,
  cabin: 0,
});

export type CarStateKey = keyof CarState;

export const stateKeys: readonly CarStateKey[] = [
  'xray',
  'interior',
  'organs',
  'engine',
  'flow',
  'ev',
  'bags',
  'explode',
  'cabin',
];

/**
 * The target state for each beat. Anything unlisted is zero.
 *
 * Note that x-ray never reaches a full 1 except on the engine beat: at 0.93
 * the bodywork keeps a trace of its surface, which reads as glass rather
 * than as the panels having been deleted.
 */
export const beatStates: Record<BeatId, Partial<CarState>> = {
  hero: {},
  front: {},
  side: {},
  wheel: {},
  rear: {},

  dash: { cabin: 1 },
  controls: { cabin: 1 },
  seats: { cabin: 1 },

  xray: { xray: 0.93, organs: 1, interior: 0.12 },
  engine: { xray: 1, organs: 0.25, engine: 1, interior: 0.05 },
  drive: { xray: 0.93, organs: 1, flow: 1, interior: 0.08 },
  ev: { xray: 0.93, organs: 1, ev: 1, flow: 1, interior: 0.08 },

  explode: { explode: 1, interior: 1 },
  finale: {},
};
