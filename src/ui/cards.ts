import { beats } from '../content/beats';
import { clamp } from '../lib/math';
import type { TimelineState } from '../scroll/timeline';
import { controlMarkup } from './controls';

/**
 * The finale card's own controls: the button that starts the chase, the
 * camera switch, and the key list.
 *
 * The key list is a `details` rather than a panel so a second reader is not
 * made to scroll past it, and it starts open because the first reader has
 * no idea what the keys are.
 */
const FINALE_MARKUP = `<div class="row">
  <button type="button" class="cta" id="play">Play the chase</button>
  <div class="seg" role="group" aria-label="Camera">
    <button type="button" data-view="top">Top view</button>
    <button type="button" data-view="3d">3D view</button>
  </div>
</div>
<details class="howd" open>
  <summary>How to play</summary>
  <ul class="how">
    <li><span class="keys"><kbd>&#8592;</kbd><kbd>&#8594;</kbd></span><span>Steer across the four lanes. A and D work too.</span></li>
    <li><span class="keys"><kbd>&#8593;</kbd><kbd>&#8595;</kbd></span><span>Boost and brake.</span></li>
    <li><span class="keys"><i class="sw grey"></i></span><span>Traffic and roadworks end the run if you touch them.</span></li>
    <li><span class="keys"><i class="sw red"></i></span><span>A lane flashing red means police are coming up behind you in it. Move out of that lane.</span></li>
    <li><span class="keys"><kbd>V</kbd></span><span>Switch between the top view and the 3D view. On a phone, hold the left or right half of the screen to steer.</span></li>
  </ul>
</details>
<div class="row"><button type="button" class="cta ghost" id="again">Back to the start</button></div>`;

/**
 * The copy column. One card per beat, all of them in the DOM at once and
 * fixed on top of the canvas; the timeline fades the right one in.
 *
 * Cards are built from the beat content rather than written into the page,
 * so the running order lives in one place and the markup cannot drift from
 * the camera beats.
 */
export class Cards {
  private readonly cards: HTMLElement[];

  constructor(private readonly container: HTMLElement) {
    container.innerHTML = beats
      .slice(1)
      .map((beat, i) => this.markup(beat, i))
      .join('');

    this.cards = [...container.children] as HTMLElement[];
    container.addEventListener('click', (event) => this.onClick(event));
  }

  private markup(beat: (typeof beats)[number], i: number): string {
    const control = beat.control ? controlMarkup[beat.control] : '';
    const finale = beat.finale ? FINALE_MARKUP : '';

    // "Go deeper" is a disclosure rather than a second page, so a reader who
    // wants the detail gets it without the glance paragraph growing.
    const deeper = beat.how
      ? `<button type="button" class="deeper" aria-expanded="false" aria-controls="deep${i}">Go deeper</button>` +
        `<div class="deep" id="deep${i}" hidden><p><b>How it works.</b> ${beat.how}</p>` +
        `<p><b>For the expert.</b> ${beat.expert}</p></div>`
      : '';

    return `<article class="card" data-i="${i + 1}"><div class="txt">
<h2>${beat.title}</h2>
<p class="glance">${beat.glance}</p>
${control}
${finale}
${deeper}
</div></article>`;
  }

  private onClick(event: Event): void {
    const deeper = (event.target as HTMLElement).closest('.deeper');
    if (!deeper) return;

    const panel = deeper.nextElementSibling as HTMLElement;
    const opening = panel.hidden;
    panel.hidden = !opening;
    deeper.setAttribute('aria-expanded', String(opening));
    deeper.textContent = opening ? 'Show less' : 'Go deeper';
  }

  /**
   * Fades each card by how close the scroll position is to its beat.
   *
   * The 8x falloff makes a card fully opaque only within an eighth of a beat
   * of its own, so two cards are never both readable. Off-beat cards are
   * hidden outright and marked inert, keeping them out of the tab order and
   * away from screen readers rather than just invisible.
   */
  update(state: TimelineState, narrow: boolean): void {
    this.cards.forEach((card, i) => {
      const beat = i + 1;
      const visibility = clamp(2.2 - Math.abs(state.position - beat) * 8);

      card.style.opacity = String(visibility);

      if (narrow) {
        // On a phone the card is a sheet at the foot of the screen, so it
        // slides rather than parallaxing.
        card.style.transform = `translateY(${(beat - state.position) * 60}px)`;
      } else {
        card.style.transform = 'none';
        // Drives the per-element parallax in CSS: negative above the beat,
        // positive below, zero while the card is fully in.
        card.style.setProperty(
          '--r',
          ((1 - clamp(visibility)) * (state.position > beat ? -1 : 1)).toFixed(3),
        );
      }

      card.style.visibility = visibility > 0.01 ? 'visible' : 'hidden';
      card.inert = visibility < 0.5;
    });
  }
}
