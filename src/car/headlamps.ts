import { damp } from '../lib/math';

/**
 * The car's own lamps, which switch on as the tour starts and off again if
 * you scroll back to the hero.
 *
 * Switching on is not a fade. For the first 0.45s the lamps strobe as they
 * strike, and the indicators flash twice -- the same two beats a real car
 * gives you when it wakes up. Scrolling back turns everything off on a slow,
 * plain ramp, because nothing strikes on the way down.
 */
export class Headlamps {
  /** 0-1. The headlamps' own level, before the boot sequence is mixed in. */
  level = 0;
  /** 0 or 1. The indicator relay, which the audio reads edges from. */
  signal = 0;

  /** Elapsed clock at switch-on, or negative while they are off. */
  private onSince = -1;

  /**
   * @param on      Whether the lamps should be on at all.
   * @param elapsed Page clock, seconds.
   */
  update(on: boolean, elapsed: number, dt: number): void {
    if (on && this.onSince < 0) this.onSince = elapsed;
    if (!on) this.onSince = -1;

    const since = this.onSince < 0 ? 0 : elapsed - this.onSince;

    // Striking: a fast flutter between two part-levels, settling to full.
    // The -0.2 threshold makes the bright half longer than the dim half, so
    // it reads as catching rather than as a square wave.
    const striking = since < 0.45 ? (Math.sin(since * 60) > -0.2 ? 0.55 : 0.1) : 1;

    // Fast up, slow down.
    this.level = damp(this.level, on ? striking : 0, on ? 18 : 6, dt);

    // Two flashes of the indicators over the first 1.4s.
    this.signal = on && since < 1.4 && Math.sin(since * Math.PI * 4) > 0 ? 1 : 0;
  }
}
