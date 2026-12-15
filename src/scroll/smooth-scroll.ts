import Lenis from 'lenis';

import { prefersReducedMotion } from '../lib/preferences';
import { smoothstep } from '../lib/math';

/**
 * Smooth scrolling, which this page needs for a reason beyond feel: the
 * camera position is a function of scroll, so a raw wheel event would step
 * the camera rather than move it. Lenis interpolates the scroll position
 * itself, and the timeline damps what is left.
 *
 * Under reduced motion the interpolation is turned off (lerp 1, no wheel
 * smoothing) rather than the library being dropped, so the chapter links
 * still work through the same call.
 */
export function createSmoothScroll(): Lenis {
  return new Lenis({
    lerp: prefersReducedMotion ? 1 : 0.075,
    smoothWheel: !prefersReducedMotion,
    // Slightly under 1, so a long page does not fly past a beat on one flick.
    wheelMultiplier: 0.9,
  });
}

/** Jump durations, in seconds. Zero under reduced motion. */
export const SCROLL_DURATION = {
  /** A chapter link in the header. */
  chapter: 2.2,
  /** "Start the tour", which travels the furthest and sets the pace. */
  tour: 3.2,
  /** "Back to the start" after the game. */
  restart: 1.8,
} as const;

export function scrollToOffset(lenis: Lenis, offset: number, duration: number): void {
  lenis.scrollTo(offset, {
    duration: prefersReducedMotion ? 0 : duration,
    easing: smoothstep,
  });
}
