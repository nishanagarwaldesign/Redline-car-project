import { clamp, damp } from '../lib/math';

/**
 * How fast the page is being scrolled, read as road speed.
 *
 * The car never actually moves, but everything that would follow from motion
 * is driven from here: the wheels roll, the floor grid slides underneath,
 * the body leans into the acceleration, the camera picks up a vibration and
 * the lens widens a little. Scroll quickly and the car is doing 200; stop
 * and it rolls to a halt over about a second.
 *
 * The scale is arbitrary but deliberate -- a viewport height a second comes
 * out at 70, so a brisk flick reaches motorway speed -- and it is read in
 * km/h because every consumer wants a number with a feel to it.
 */
export class RoadSpeed {
  /** Smoothed speed, 0-260. */
  speed = 0;
  /** Smoothed acceleration, which the body leans against. */
  acceleration = 0;
  /** Metres travelled, signed. Slides the floor grid. */
  distance = 0;
  /** Wheel rotation in radians, accumulated from `distance`. */
  roll = 0;

  private lastScrollY = typeof scrollY === 'number' ? scrollY : 0;
  private previousSpeed = 0;

  update(dt: number, wheelRadius: number, explode: number): void {
    const moved = scrollY - this.lastScrollY;
    this.lastScrollY = scrollY;

    const raw = clamp((Math.abs(moved) / Math.max(dt, 0.001) / innerHeight) * 70, 0, 260);
    // Picks up faster than it drops, so the car feels like it has mass.
    this.speed = damp(this.speed, raw, raw > this.speed ? 4 : 3, dt);
    this.acceleration = damp(
      this.acceleration,
      (this.speed - this.previousSpeed) / Math.max(dt, 0.001),
      6,
      dt,
    );
    this.previousSpeed = this.speed;

    // Scrolling back drives the wheels backwards. An exploded car has no
    // wheels on the ground, so it stops rolling.
    const direction = moved >= 0 ? 1 : -1;
    const metresPerSecond = (this.speed / 3.6) * direction * (1 - explode);
    this.distance += metresPerSecond * dt;
    this.roll += (metresPerSecond * dt) / (wheelRadius || 0.38);
  }
}

/**
 * Turns the car's travel into a wheel angle.
 *
 * Kept separate from `RoadSpeed` because the wheels also turn as the car
 * slides from its hero offset to the origin -- that is real travel across
 * the floor, not scroll -- and because the per-frame step has to be capped:
 * a tab left in the background resumes with an enormous delta, and without
 * the cap the wheels would snap round to a new angle.
 */
export class WheelRoll {
  angle = 0;
  private previousTravel: number | null = null;

  /**
   * @param carX         The car's current x, in metres.
   * @param heroX        Where the car sits on the hero.
   * @param wheelRadius  Metres.
   * @param roll         `RoadSpeed.roll`.
   */
  update(carX: number, heroX: number, wheelRadius: number, roll: number, dt: number): number {
    const travel = (carX - heroX) / (wheelRadius || 0.38) + roll;
    const step = travel - (this.previousTravel ?? travel);
    this.previousTravel = travel;
    this.angle += clamp(step, -22 * dt, 22 * dt);
    return this.angle;
  }
}
