import { beats, LAST_TOUR_BEAT } from '../content/beats';
import { clamp, damp, smoothstep } from '../lib/math';

/** Where one beat's section sits on the page. */
interface Section {
  readonly top: number;
  readonly height: number;
}

/** The timeline's reading of the current scroll position. */
export interface TimelineState {
  /**
   * Fractional beat index, smoothed. The whole part is the beat being left,
   * the fraction is how far through the move to the next one.
   */
  readonly position: number;
  /** The beat the scroll position is literally inside, unsmoothed. */
  readonly section: number;
  /** The nearest whole beat: what the captions and the nav call "here". */
  readonly nearest: number;
  /** The beat being left. */
  readonly from: number;
  /** The beat being approached. */
  readonly to: number;
  /** 0 to 1 across the move from `from` to `to`. */
  readonly blend: number;
  /** 0 to 1 through the hold at the start of the section. */
  readonly hold: number;
  /** 1 on the hero, falling to 0 half a beat in. */
  readonly heroness: number;
  /** 0 until the finale, then 0 to 1 as the chase game takes over. */
  readonly finale: number;
  /** 0 to 1 as the page scrolls past the end of the story. */
  readonly past: number;
}

/**
 * Turns scroll position into a camera beat.
 *
 * Each section begins with a hold: a stretch of scrolling where the camera
 * stays on the beat so there is time to read the card, before it starts
 * moving to the next one. The hero's hold is short, because the first scroll
 * should visibly do something; `engine` holds for all but the last viewport,
 * because the crankshaft is turned by scrolling and that is the whole beat.
 */
export class Timeline {
  private sections: Section[] = [];
  /** The damped position. Undefined until the first frame. */
  private smoothed: number | undefined;

  constructor(
    private readonly story: HTMLElement,
    private readonly reducedMotion: boolean,
  ) {
    this.measure();
  }

  /** Re-reads the section geometry. Call after a resize. */
  measure(): void {
    this.sections = [...this.story.children].map((section) => ({
      top: (section as HTMLElement).offsetTop,
      height: (section as HTMLElement).offsetHeight,
    }));
  }

  /** Page height of the whole story, used to detect scrolling past the end. */
  private get storyBottom(): number {
    const last = this.sections.at(-1);
    return last ? last.top + last.height : 1;
  }

  /** The hold distance at the top of a section, in pixels. */
  private holdDistance(index: number, height: number): number {
    const viewport = innerHeight;
    const id = beats[index]?.id;

    if (id === 'hero') return viewport * 0.06;
    if (id === 'engine') return height - viewport;
    return Math.min(viewport * 0.32, height * 0.3);
  }

  update(dt: number): TimelineState {
    const scroll = scrollY;

    let section = 0;
    while (section < this.sections.length - 1 && scroll >= this.sections[section + 1].top) section++;

    const { top, height } = this.sections[section] ?? { top: 0, height: 1 };
    const within = scroll - top;
    const hold = this.holdDistance(section, height);

    let raw = section;
    if (section < this.sections.length - 1) {
      const after = clamp((within - hold) / Math.max(1, height - hold));
      // 55% linear and 45% smoothstep: the move starts and ends softly but
      // never stalls in the middle, which a pure smoothstep does.
      raw = section + (after * 0.55 + smoothstep(after) * 0.45);
    }

    // A second smoothing pass on top of the scroll library's own, so a
    // flicked wheel does not snap the camera. Skipped under reduced motion,
    // and reset outright after a jump of more than two beats, which is a
    // chapter link rather than a scroll.
    if (this.smoothed === undefined || this.reducedMotion || Math.abs(raw - this.smoothed) > 2.5) {
      this.smoothed = raw;
    }
    this.smoothed = damp(this.smoothed, raw, 7, dt);

    // Settle exactly on the target once the difference stops mattering, so
    // the beat state does not sit forever a ten-thousandth short.
    const position = Math.abs(raw - this.smoothed) < 4e-4 ? raw : this.smoothed;

    const from = Math.floor(position);
    const to = Math.min(beats.length - 1, from + 1);

    return {
      position,
      section,
      nearest: Math.round(position),
      from,
      to,
      blend: position - from,
      hold: clamp(within / Math.max(1, hold)),
      heroness: clamp(1 - position * 2),
      finale: clamp(position - LAST_TOUR_BEAT),
      past: clamp((scroll - (this.storyBottom - innerHeight)) / innerHeight),
    };
  }
}

/**
 * Builds the invisible sections that give the page its scroll height. The
 * whole visible page is fixed on top of these; they exist only to be tall.
 */
export function buildStory(story: HTMLElement): void {
  story.innerHTML = beats
    .map((beat, i) => {
      const vh = beat.finale || beat.id === 'hero' ? beat.length : Math.max(beat.length, 1.45);
      return `<section class="beat" id="b-${beat.id}" data-i="${i}" style="height:${vh * 100}svh" aria-hidden="true"></section>`;
    })
    .join('');
}

/** Page offset of a beat's section, for the chapter links. */
export function sectionTop(story: HTMLElement, index: number): number {
  return (story.children[index] as HTMLElement | undefined)?.offsetTop ?? 0;
}
