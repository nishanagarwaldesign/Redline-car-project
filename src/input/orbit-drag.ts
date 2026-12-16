import { clamp, damp } from '../lib/math';

/** Radians of azimuth per pixel dragged. */
const DRAG_AZIMUTH = 0.006;
/** Radians of elevation per pixel dragged. */
const DRAG_ELEVATION = 0.004;

/** Total pixels of movement below which a drag counts as a click instead. */
const CLICK_SLOP = 6;

/**
 * Drag to turn the car, and a slight lean towards the pointer.
 *
 * The drag offset is added to whatever the beat's framing says, so turning
 * the car by hand never fights the scroll: scrolling still moves the camera
 * between beats, with the visitor's offset carried along until they move on
 * to the next beat, which clears it.
 */
export class OrbitDrag {
  /**
   * While the chase is being played the canvas belongs to it: dragging must
   * not turn the car, and a tap must not pick a part.
   */
  suspended = false;

  /** Offsets added to the beat's orbit. */
  azimuth = 0;
  elevation = 0;

  /** Smoothed pointer position, -0.5 to 0.5 from the centre of the screen. */
  pointerX = 0;
  pointerY = 0;
  private targetX = 0;
  private targetY = 0;

  private drag: { x: number; y: number; moved: number } | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    /** Called when a press ends without really moving: a click, not a drag. */
    private readonly onClick: (event: PointerEvent) => void,
  ) {
    addEventListener('pointermove', (event) => {
      // Touch has no hover, so there is no parallax to drive from it.
      if (event.pointerType === 'touch') return;
      this.targetX = event.clientX / innerWidth - 0.5;
      this.targetY = event.clientY / innerHeight - 0.5;
    });

    canvas.addEventListener('pointerdown', (event) => this.onDown(event));
    canvas.addEventListener('pointermove', (event) => this.onMove(event));
    canvas.addEventListener('pointerup', (event) => this.onUp(event));
    // Touch taps and keyboard activation arrive as clicks rather than as a
    // pointer sequence, so they are picked up separately.
    canvas.addEventListener('click', (event) => {
      if (!this.suspended && event.detail === 0) this.onClick(event);
    });
  }

  private onDown(event: PointerEvent): void {
    if (this.suspended || event.pointerType === 'touch') return;
    this.drag = { x: event.clientX, y: event.clientY, moved: 0 };
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.classList.add('grab');
  }

  private onMove(event: PointerEvent): void {
    if (!this.drag) return;

    const dx = event.clientX - this.drag.x;
    const dy = event.clientY - this.drag.y;
    this.drag.moved += Math.abs(dx) + Math.abs(dy);
    this.drag.x = event.clientX;
    this.drag.y = event.clientY;

    this.azimuth -= dx * DRAG_AZIMUTH;
    // Clamped tighter below the horizon than above it: there is nothing to
    // see under the floor.
    this.elevation = clamp(this.elevation + dy * DRAG_ELEVATION, -0.5, 0.9);
  }

  private onUp(event: PointerEvent): void {
    if (!this.suspended && this.drag && this.drag.moved < CLICK_SLOP) this.onClick(event);
    this.drag = null;
    this.canvas.classList.remove('grab');
  }

  /** True when the camera has been moved away from the beat's framing. */
  get moved(): boolean {
    return Math.abs(this.azimuth) > 0.02 || Math.abs(this.elevation) > 0.02;
  }

  reset(): void {
    this.azimuth = 0;
    this.elevation = 0;
  }

  /** Eases the parallax towards the pointer. Call once a frame. */
  update(dt: number): void {
    this.pointerX = damp(this.pointerX, this.targetX, 3, dt);
    this.pointerY = damp(this.pointerY, this.targetY, 3, dt);
  }
}
