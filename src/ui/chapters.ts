import { beatIndex, beats, chapters } from '../content/beats';
import type { TimelineState } from '../scroll/timeline';

/**
 * The header nav. Each chapter covers a run of beats, from its own beat up
 * to the next chapter's, so "Exterior" stays lit across front, side, wheel
 * and rear rather than only on the one beat it links to.
 */
export class Chapters {
  private readonly links: HTMLAnchorElement[];
  /** Beat range each link is current for. */
  private readonly ranges: Array<[from: number, to: number]>;

  constructor(
    nav: HTMLElement,
    onJump: (beat: number) => void,
  ) {
    nav.innerHTML = chapters
      .map(([label, id]) => `<a href="#b-${id}" data-id="${id}">${label}</a>`)
      .join('');

    this.links = [...nav.querySelectorAll('a')];
    this.ranges = chapters.map(([, id], i) => [
      beatIndex(id),
      i + 1 < chapters.length ? beatIndex(chapters[i + 1][1]) : beats.length,
    ]);

    nav.addEventListener('click', (event) => {
      const link = (event.target as HTMLElement).closest('a');
      if (!link) return;
      event.preventDefault();
      onJump(beatIndex(link.dataset.id as never));
    });
  }

  update(state: TimelineState): void {
    this.links.forEach((link, i) => {
      const [from, to] = this.ranges[i];
      // Nothing is current once the page is past the story and into the game.
      const current = state.nearest >= from && state.nearest < to && state.past < 0.5;
      link.setAttribute('aria-current', String(current));
    });
  }
}
