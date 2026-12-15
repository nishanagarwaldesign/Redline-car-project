import { PerspectiveCamera } from 'three';

/** The field of view the layout is designed around, on a wide screen. */
export const BASE_FOV = 30;

/** Below this aspect ratio the camera widens to keep the car in frame. */
const REFERENCE_ASPECT = 1.3;

export function createCamera(): PerspectiveCamera {
  return new PerspectiveCamera(BASE_FOV, 1, 0.05, 200);
}

/**
 * On a narrow screen the camera widens rather than the car shrinking, so a
 * phone sees the same subject framed taller instead of a distant speck. The
 * widening keeps the *horizontal* extent that a 1.3 aspect screen would show
 * at 30 degrees, and is capped at 64 degrees so the perspective never goes
 * fish-eye on a very tall viewport.
 */
export function fovForAspect(aspect: number): number {
  if (aspect >= REFERENCE_ASPECT) return BASE_FOV;

  const halfAngle = Math.tan((BASE_FOV * Math.PI) / 360) * REFERENCE_ASPECT;
  return Math.min(64, (2 * Math.atan(halfAngle / aspect) * 180) / Math.PI);
}
