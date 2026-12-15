import { STROKE_NAMES } from '../car/organs/engine';

/**
 * The four-stroke panel on the engine card.
 *
 * The crank angle is driven by scroll rather than by a clock, so the engine
 * only turns while the reader is moving through the beat; stop scrolling and
 * it holds, which is what makes it readable at all.
 */
export class EngineReadout {
  private readonly mark: HTMLElement | null;
  private readonly strokeLabels: HTMLElement[];
  private readonly cylinders: HTMLElement[];
  private readonly crankNote: HTMLElement | null;
  private lastNote = '';

  constructor() {
    this.mark = document.querySelector('#cycleMark');
    this.strokeLabels = [...document.querySelectorAll<HTMLElement>('#cycle span')];
    this.cylinders = [...document.querySelectorAll<HTMLElement>('#cyls div')];
    this.crankNote = document.querySelector('#crank');
  }

  /** `angle` is total crank rotation in degrees; `strokes` is one per cylinder. */
  update(angle: number, strokes: readonly number[]): void {
    if (!this.mark || strokes.length === 0) return;

    // One cycle is two crank turns.
    const cycle = (((angle % 720) + 720) % 720);

    this.mark.style.left = `${(cycle / 720) * 100}%`;

    this.strokeLabels.forEach((label, i) => label.classList.toggle('on', i === strokes[0]));

    this.cylinders.forEach((row, i) => {
      const value = row.lastElementChild;
      const name = STROKE_NAMES[strokes[i]];
      if (value && value.textContent !== name) value.textContent = name;
      // The power stroke is the one doing the work, so it is picked out.
      row.classList.toggle('on', strokes[i] === 2);
    });

    const note = `Crank at ${Math.round(angle % 360)}°, cycle ${Math.round(cycle)}° of 720°`;
    if (this.crankNote && note !== this.lastNote) {
      this.crankNote.textContent = note;
      this.lastNote = note;
    }
  }
}
