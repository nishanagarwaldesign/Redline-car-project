import type { DriveInput } from './chase';

/**
 * Driving controls.
 *
 * Keys are tracked as a set rather than read as events, so holding two at
 * once works and a key that goes down before the run starts is still held
 * when it does. On a touch screen there are no keys, so the left and right
 * halves of the canvas steer and the car drives itself.
 */
export class DriveControls {
  private readonly held = new Set<string>();
  /** -1, 0 or 1 while a half of the screen is held. */
  private touch = 0;

  readonly input: DriveInput = { x: 0, y: 0 };

  /** Reads the keys into `input`. Called once a frame. */
  sample(): DriveInput {
    const right = this.held.has('arrowright') || this.held.has('d') ? 1 : 0;
    const left = this.held.has('arrowleft') || this.held.has('a') ? 1 : 0;
    const up = this.held.has('arrowup') || this.held.has('w') ? 1 : 0;
    const down = this.held.has('arrowdown') || this.held.has('s') ? 1 : 0;

    // Touch steering wins: a device with both is being driven by thumb.
    this.input.x = this.touch || right - left;
    this.input.y = up - down;
    return this.input;
  }

  /** True if this key is one of ours, so the page can stop it scrolling. */
  press(key: string): boolean {
    if (!DRIVING_KEYS.has(key)) return false;
    this.held.add(key);
    return true;
  }

  release(key: string): void {
    this.held.delete(key);
  }

  /** On blur: a key held when the window loses focus would stick down. */
  releaseAll(): void {
    this.held.clear();
    this.touch = 0;
  }

  steerByTouch(clientX: number): void {
    this.touch = clientX < innerWidth / 2 ? -1 : 1;
  }

  endTouch(): void {
    this.touch = 0;
  }
}

const DRIVING_KEYS = new Set([
  'arrowleft',
  'arrowright',
  'arrowup',
  'arrowdown',
  'a',
  'd',
  'w',
  's',
]);
