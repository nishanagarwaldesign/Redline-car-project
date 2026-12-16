/**
 * The chase's world constants, and the one trick the whole scene is built
 * on.
 *
 * The car never moves forward. The road, the buildings and the traffic all
 * slide past it along +x, which keeps the car at the origin where the rest
 * of the page already has it, and means the scenery can be a handful of
 * instanced meshes recycled forever rather than a world that has to be
 * generated.
 *
 * The city is laid out once over a loop of four blocks and then shifted by
 * the distance travelled, modulo the loop, so it repeats seamlessly.
 */

/** The four lane centres, in metres from the road's centre line. */
export const LANES = [-4.5, -1.5, 1.5, 4.5] as const;

/** The player's wheelbase, for the bicycle steering model. */
export const WHEELBASE = 2.8;

/** Half the player's collision box: 4.24 m long, 2 m wide. */
export const HALF_LENGTH = 2.12;
export const HALF_WIDTH = 1;

/** How far from the centre line the kerb is. */
export const ROAD_EDGE = 5.05;

/**
 * Gear change points in m/s. Six ratios; the last is unreachable, so top
 * gear simply holds.
 */
export const GEAR_SPEEDS = [0, 11, 19, 27, 35, 44, 99] as const;

/** One city block, junction to junction. */
export const BLOCK = 96;
/** The width of the side street that crosses at each block boundary. */
export const JUNCTION = 11;
/** The repeat length: four blocks. */
export const LOOP = BLOCK * 4;
/** How far behind the car the loop wraps, so nothing pops into view. */
export const BEHIND = 70;

/** Random number in a range. */
export const between = (low: number, high: number): number =>
  low + Math.random() * (high - low);

/** One of these, at random. */
export const oneOf = <T>(items: readonly T[]): T =>
  items[Math.floor(Math.random() * items.length)];

/**
 * Where something at world position `u` should be drawn, given how far the
 * road has travelled. Wraps into the loop, biased so the wrap happens well
 * behind the camera.
 */
export const wrapAhead = (u: number, travelled: number): number =>
  (((u - travelled + BEHIND) % LOOP) + LOOP) % LOOP - BEHIND;
