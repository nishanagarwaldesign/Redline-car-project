import { beats } from '../../content/beats';
import type { CarState } from '../../content/beat-states';
import type { TimelineState } from '../../scroll/timeline';

/** Two full cycles across the engine beat: four crank turns. */
const DEGREES_PER_BEAT = 1440;

/** Free-running speed when the drivetrain is shown instead, in degrees a second. */
const IDLE_DEGREES_PER_SECOND = 900;

/**
 * The crank angle.
 *
 * On the engine beat it is a direct function of scroll position, so the
 * reader turns the engine themselves and can stop on any stroke. On the
 * drivetrain beats it free-runs, because there the engine is only a source
 * of power and nobody is reading the strokes.
 */
export class Crank {
  angle = 0;

  update(timeline: TimelineState, state: CarState, dt: number): number {
    if (beats[timeline.section]?.id === 'engine') {
      this.angle = timeline.hold * DEGREES_PER_BEAT;
    } else if (state.flow > 0.01 && state.ev < 0.5) {
      this.angle += dt * IDLE_DEGREES_PER_SECOND;
    }
    return this.angle;
  }
}
