import { beats } from '../content/beats';
import { beatStates, emptyState, stateKeys, type CarState } from '../content/beat-states';
import { damp, lerp } from '../lib/math';
import type { TimelineState } from '../scroll/timeline';

/** Modes the visitor has pinned on with the on-screen controls. */
export interface HeldModes {
  xray: boolean;
  explode: boolean;
}

/**
 * Keeps the blended mechanical state.
 *
 * Each value is interpolated between the two beats either side of the scroll
 * position and then damped towards that target, which smooths the handover
 * when the scroll position jumps and stops a fast flick from strobing the
 * modes on and off.
 */
export class CarStateTracker {
  readonly state: CarState = emptyState();

  update(timeline: TimelineState, held: HeldModes, dt: number): CarState {
    const from = beatStates[beats[timeline.from].id];
    const to = beatStates[beats[timeline.to].id];

    for (const key of stateKeys) {
      let target = lerp(from[key] ?? 0, to[key] ?? 0, timeline.blend);

      // A held control overrides the beat, but only upwards: scrolling into
      // a beat that shows more than the control does is not undone by it.
      if (key === 'explode' && held.explode) target = 1;
      if (key === 'xray' && held.xray) target = Math.max(target, 0.93);
      if ((key === 'interior' || key === 'organs') && held.xray) {
        target = Math.max(target, key === 'organs' ? 1 : 0.6);
      }

      this.state[key] = damp(this.state[key], target, 14, dt);
    }

    return this.state;
  }
}
