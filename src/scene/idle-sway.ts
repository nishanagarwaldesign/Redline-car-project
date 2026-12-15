import { prefersReducedMotion } from '../lib/preferences';

/**
 * ?still=1 freezes the sway. Used to compare a frame against the reference
 * page without waiting for both clocks to line up.
 */
const FROZEN =
  typeof location !== 'undefined' && new URLSearchParams(location.search).has('still');

/**
 * The slow orbit the camera makes when nobody is touching anything.
 *
 * Two sine waves of different periods, so the motion never visibly repeats:
 * a wide 29-second swing that only runs at full strength on the hero, and a
 * small 42-second one that stays on throughout the tour. It is added to the
 * orbit azimuth, so the camera keeps looking at the same point.
 *
 * Zero when the visitor has asked for reduced motion.
 */
export function idleSway(elapsed: number, heroness: number): number {
  if (prefersReducedMotion || FROZEN) return 0;
  return Math.sin(elapsed * 0.22) * 0.42 * heroness + Math.sin(elapsed * 0.15) * 0.05;
}
