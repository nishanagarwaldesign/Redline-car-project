import { Vector3, type PerspectiveCamera } from 'three';

import { beats } from '../content/beats';
import { glossary } from '../content/glossary';
import { clamp } from '../lib/math';
import type { TimelineState } from '../scroll/timeline';

/** Box in screen pixels, used for keeping labels off each other. */
interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface Placed {
  readonly element: HTMLElement;
  readonly x: number;
  readonly y: number;
}

/** Vertical offsets to try, in order, when a label's first choice is taken. */
const NUDGES = [0, 32, -32, 64, -64, 96];
/** Assumed label height when reserving space. */
const LABEL_HEIGHT = 30;

/**
 * The floating part labels.
 *
 * Each is a DOM element positioned over the canvas rather than drawn in 3D,
 * so the type stays crisp and selectable. They are placed by projecting the
 * part's anchor to screen space, then nudged vertically and flipped to the
 * other side of their dot until they stop overlapping each other.
 */
export class Labels {
  private readonly tags = new Map<string, HTMLElement>();
  /** Cached label widths, which only change if the text does. */
  private readonly widths = new Map<HTMLElement, number>();

  constructor(
    container: HTMLElement,
    onHover: (key: string | null) => void,
    onSelect: (key: string) => void,
  ) {
    const keys = new Set(beats.flatMap((beat) => beat.labels ?? []));

    container.innerHTML = [...keys]
      .map((key) => `<div class="tag" data-k="${key}"><i></i><span>${glossary[key].name}</span></div>`)
      .join('');

    for (const tag of container.querySelectorAll<HTMLElement>('.tag')) {
      // Hidden until the first frame places it, or it would sit at the
      // top-left corner while the model is still loading.
      tag.style.display = 'none';
      const key = tag.dataset.k!;
      this.tags.set(key, tag);
      tag.addEventListener('pointerenter', () => onHover(key));
      tag.addEventListener('pointerleave', () => onHover(null));
      tag.addEventListener('click', () => onSelect(key));
    }
  }

  /** Marks the hovered or selected label. */
  setActive(keys: ReadonlySet<string>): void {
    for (const [key, tag] of this.tags) tag.classList.toggle('on', keys.has(key));
  }

  /**
   * Places every label for this frame.
   *
   * `anchorOf` resolves a part key to a world position, or null when that
   * part has nothing to point at in the current state.
   */
  update(
    state: TimelineState,
    camera: PerspectiveCamera,
    anchorOf: (key: string) => Vector3 | null,
    narrow: boolean,
    cardBounds: Rect | null,
  ): void {
    const strength = this.labelStrength(state);
    const projected = new Vector3();
    const placed: Placed[] = [];

    for (const [key, tag] of this.tags) {
      const amount = strength.get(key) ?? 0;
      if (!amount) {
        if (tag.style.display !== 'none') tag.style.display = 'none';
        continue;
      }

      const anchor = anchorOf(key);
      if (!anchor) {
        tag.style.display = 'none';
        continue;
      }

      projected.copy(anchor).project(camera);
      const x = (projected.x * 0.5 + 0.5) * innerWidth;
      const y = (-projected.y * 0.5 + 0.5) * innerHeight;

      if (this.offScreen(projected.z, x, y, narrow, cardBounds)) {
        tag.style.display = 'none';
        continue;
      }

      tag.style.display = '';
      tag.style.opacity = String(amount);
      tag.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      placed.push({ element: tag, x, y });
    }

    this.layout(placed);
  }

  /**
   * How strongly each part should be labelled, from the beats either side
   * of the scroll position. A part named by two neighbouring beats keeps
   * the stronger of the two, so it does not blink at the handover.
   */
  private labelStrength(state: TimelineState): Map<string, number> {
    const strength = new Map<string, number>();

    for (let i = Math.max(0, state.from - 1); i <= Math.min(beats.length - 1, state.from + 1); i++) {
      const amount = clamp(1 - Math.abs(state.position - i) * 2.4);
      if (amount <= 0) continue;
      for (const key of beats[i].labels ?? []) {
        strength.set(key, Math.max(strength.get(key) ?? 0, amount));
      }
    }

    return strength;
  }

  /** True when a label would sit off screen, or over the copy. */
  private offScreen(
    depth: number,
    x: number,
    y: number,
    narrow: boolean,
    card: Rect | null,
  ): boolean {
    if (depth > 1) return true;
    if (x < 20 || x > innerWidth - 20) return true;
    if (y < 70 || y > innerHeight - (narrow ? 30 : 40)) return true;

    if (narrow) return false;
    // Keep clear of the card's text and of the controls in the top right.
    if (card && x < card.x1 && y < card.y1) return true;
    return x > innerWidth - 330 && y < 150;
  }

  /**
   * Nudges labels apart.
   *
   * Working top to bottom, each label takes the first free slot from a
   * short list of vertical offsets, on whichever side of its dot is more
   * likely to be clear. Labels on the right of the screen try their left
   * side first, so they stay inside the viewport.
   */
  private layout(placed: Placed[]): void {
    placed.sort((a, b) => a.y - b.y);

    // Every dot reserves its own space first, so no label covers one.
    const taken: Rect[] = placed.map(({ x, y }) => ({ x0: x - 8, y0: y - 8, x1: x + 8, y1: y + 8 }));

    for (const { element, x, y } of placed) {
      const text = element.lastElementChild as HTMLElement;
      let width = this.widths.get(element);
      if (width === undefined) {
        width = text.offsetWidth || 90;
        this.widths.set(element, width);
      }

      const sides = x > innerWidth * 0.7 ? [1, 0] : [0, 1];
      let chosen: { rect: Rect; dy: number; left: boolean } | null = null;

      search: for (const dy of NUDGES) {
        for (const side of sides) {
          const left = side === 1;
          const x0 = left ? x - 14 - width : x + 14;
          const rect: Rect = { x0, y0: y - 15 + dy, x1: x0 + width, y1: y - 15 + dy + LABEL_HEIGHT };

          if (rect.x0 < 8 || rect.x1 > innerWidth - 8) continue;
          const clashes = taken.some(
            (other) =>
              rect.x0 < other.x1 + 4 &&
              rect.x1 > other.x0 - 4 &&
              rect.y0 < other.y1 + 3 &&
              rect.y1 > other.y0 - 3,
          );
          if (clashes) continue;

          chosen = { rect, dy, left };
          break search;
        }
      }

      // Nowhere clear: put it in its default place and let it overlap.
      chosen ??= {
        rect: { x0: x + 12, y0: y - 13, x1: x + 12 + width, y1: y + 13 },
        dy: 0,
        left: false,
      };

      taken.push(chosen.rect);
      element.classList.toggle('left', chosen.left);
      text.style.translate = `0 ${chosen.dy}px`;
    }
  }
}
