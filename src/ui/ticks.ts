import { beats } from '../content/beats';
import { clamp } from '../lib/math';
import type { TimelineState } from '../scroll/timeline';

/**
 * A row of hairlines at the foot of the screen, one per tour beat, with the
 * current one raised and in the accent colour. A progress bar that reads as
 * an instrument scale rather than a loading bar.
 */
export class Ticks {
  private readonly marks: HTMLElement[];
  private lit = -1;

  constructor(private readonly element: HTMLElement) {
    element.innerHTML = beats
      .slice(1, -1)
      .map(() => '<i></i>')
      .join('');
    this.marks = [...element.children] as HTMLElement[];
  }

  update(state: TimelineState): void {
    if (this.lit !== state.nearest) {
      this.marks.forEach((mark, i) => mark.classList.toggle('on', i + 1 === state.nearest));
      this.lit = state.nearest;
    }

    // Hidden on the hero, where the facts strip occupies the same line, and
    // again once the game takes over.
    this.element.style.opacity = String(
      clamp(1 - state.heroness * 3) * (1 - clamp(state.finale * 3)),
    );
  }
}
