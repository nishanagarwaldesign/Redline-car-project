/**
 * Reduced motion is read once at startup, the same as the original. Every
 * idle sway, camera drift and screen shake is multiplied by zero when it is
 * set, rather than the animation being removed, so the scene still composes
 * identically at every scroll position.
 */
export const prefersReducedMotion =
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
