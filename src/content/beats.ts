/**
 * The tour, in order. One entry per scroll beat.
 *
 * `length` is the beat's scroll distance in viewport heights. Every beat
 * except the hero and the finale is held to a minimum of 1.45, so no section
 * is too short to read; `engine` is long because the crankshaft is turned by
 * scroll and needs the room.
 *
 * The original also carried a `parts` list per beat, rendered into a legend
 * that shipped behind `display:none !important`. It is not reproduced here.
 */
export interface Beat {
  readonly id: BeatId;
  /** Scroll distance, in viewport heights. */
  readonly length: number;
  /** Headline on the card. The hero has its own markup instead. */
  readonly title?: string;
  /** The one-paragraph version, always visible. */
  readonly glance?: string;
  /** First paragraph behind "Go deeper". */
  readonly how?: string;
  /** Second paragraph behind "Go deeper", for readers who want the detail. */
  readonly expert?: string;
  /** An interactive control rendered into the card. */
  readonly control?: 'strokes' | 'layout' | 'regen';
  /** Part groups this beat highlights on the car. */
  readonly selects?: readonly string[];
  /**
   * Parts this beat labels on the model. The original also rendered these
   * as a legend under the card, which shipped hidden; only the floating
   * labels survive.
   */
  readonly labels?: readonly string[];
  /** The last beat, which hands over to the chase game. */
  readonly finale?: true;
}

export type BeatId =
  | 'hero'
  | 'front'
  | 'side'
  | 'wheel'
  | 'rear'
  | 'dash'
  | 'controls'
  | 'seats'
  | 'xray'
  | 'engine'
  | 'drive'
  | 'ev'
  | 'explode'
  | 'finale';

export const beats: readonly Beat[] = [
  { id: 'hero', length: 1.5 },

  {
    id: 'front',
    labels: ['headlamps', 'bonnet', 'bumperF'],
    length: 1.2,
    selects: ['bonnet'],
    title: 'The face does the hard work.',
    glance:
      'Lamps to see and be seen, a grille that feeds air to the radiator, and a bumper designed to crumple before you do.',
    how: 'Behind the plastic bumper cover sits a metal beam and crash boxes that fold in a set order. The grille is sized for cooling: more power means more heat, so bigger openings. Electric cars need far less air, which is why many have closed faces.',
    expert:
      'Pedestrian rules shape the front too. The bonnet sits high above hard engine parts to leave crush space for a head impact, and some cars fire the bonnet up a few centimetres the moment they detect a hit.',
  },

  {
    id: 'side',
    labels: ['pillarA', 'pillarB', 'pillarC', 'mirror', 'door'],
    length: 1.2,
    title: 'Pillars hold the roof up.',
    glance:
      'Roof supports are lettered from the front: A beside the windscreen, B between the doors, C at the rear. Wagons and SUVs add a D.',
    how: 'Count the boxes in the side view. A sedan has three: bonnet, cabin, boot. A hatchback has two. An MPV has one. That simple count is most of how body types get their names.',
    expert:
      'Pillars are a fight between strength and sight. Thick A pillars pass roof-crush tests but hide people at junctions, so makers use hot-stamped boron steel, among the strongest steels in a car, to keep them slim.',
  },

  {
    id: 'wheel',
    labels: ['tyre', 'rim', 'disc', 'caliper'],
    length: 1.2,
    selects: ['wheels'],
    title: 'Four patches of rubber, each the size of a hand.',
    glance:
      'Everything the car does, it does through four small contact patches. The tyre grips, the rim holds it, the disc and caliper slow it down.',
    how: 'Press the pedal and fluid pressure squeezes the caliper’s pads onto the spinning disc. Friction turns motion into heat. The sidewall carries the size: 205/55 R16 means 205 mm wide, a sidewall 55% as tall as that, on a 16 inch rim.',
    expert:
      'Grip is more than friction. Rubber flows into the tiny texture of the road and deforms around it, which is why tyres grip better warm, and why soft compounds stick harder but wear faster.',
  },

  {
    id: 'rear',
    labels: ['taillamps', 'boot', 'bumperR'],
    length: 1.2,
    selects: ['boot'],
    title: 'The back is about being seen and loading up.',
    glance:
      'Tail lamps and brake lights, the boot or tailgate, and a rear bumper. On a fuel car, the exhaust ends here.',
    how: 'The shape of the tail changes drag more than the nose does. A sharp edge at the back lets air leave cleanly, which is why so many efficient cars end in a flat, cut-off panel.',
    expert:
      'LED brake lights reach full brightness about 0.2 seconds faster than bulbs. At motorway speed that is roughly five metres of extra warning for the driver behind.',
  },

  {
    id: 'dash',
    labels: ['dashboard', 'cluster'],
    length: 1.3,
    title: 'Inside, everything faces the driver.',
    glance:
      'Lift the roof and glass away and look in. The dashboard holds the instruments and the vents, and hides airbags and wiring behind them.',
    how: 'About a third of the world drives on the left, so most cars are built in two mirror images. The steering, pedals and cluster move across; the screen and controls in the middle stay put.',
    expert:
      'Behind the trim, a steel cross-car beam spans the cabin. The steering column, dashboard and airbags all hang from it, and it stiffens the body in a side impact.',
  },

  {
    id: 'controls',
    labels: ['steering', 'pedals', 'selector'],
    length: 1.2,
    title: 'Three ways to talk to the car.',
    glance:
      'Steer with the wheel, choose speed with the pedals, choose gears with the paddles behind the rim. Everything else is a refinement.',
    how: 'Manual cars have three pedals: clutch, brake and accelerator. Automatics and electric cars drop the clutch, and many electric cars barely need the brake pedal, slowing with the motor instead.',
    expert:
      'Most controls are now electric, not mechanical. The accelerator is a position sensor rather than a cable, and in steer-by-wire cars the wheel has no shaft to the road wheels at all.',
  },

  {
    id: 'seats',
    labels: ['seatF', 'seatR'],
    length: 1.2,
    title: 'Seats are safety equipment.',
    glance:
      'The seat, belt and airbags work as one system. They hold you in place while the structure around you absorbs the crash.',
    how: 'An airbag fills in about 30 milliseconds, quicker than a blink, and starts to vent as you hit it, so it cushions you rather than bouncing you back.',
    expert:
      'Pretensioners pull the belt tight at the first instant of a crash. Load limiters then let it give a little, keeping the force on your chest below what ribs can take.',
  },

  {
    id: 'xray',
    labels: ['engine', 'gearbox', 'radiator', 'tank', 'suspension', 'exhaust', 'rack'],
    length: 1.3,
    title: 'Under the skin, the organs.',
    glance:
      'Turn the body to glass. Engine up front, gearbox beside it, shafts to the wheels, a spring at each corner and the tank under the rear seat.',
    how: 'Each organ has one job: make power, change its speed, carry it to the wheels, keep the tyres on the road, and get rid of heat and spent gas.',
    expert:
      'Where the heavy parts sit decides how the car feels. An engine ahead of the front axle makes a car push wide in corners. Mid-engined cars put the mass between the axles for balance.',
  },

  {
    id: 'engine',
    length: 3.2,
    control: 'strokes',
    title: 'Suck, squeeze, bang, blow.',
    glance:
      'Scroll to turn the crankshaft. Each cylinder repeats four strokes, and in a four-cylinder engine one of them is always on its power stroke.',
    how: 'Intake: the piston drops and draws in air and fuel. Compression: it rises and squeezes the mix to about a tenth of its volume. Power: a spark lights it and the pressure drives the piston down. Exhaust: it rises again and pushes the burnt gas out.',
    expert:
      'One full cycle takes two turns of the crank, so the camshaft that opens the valves turns at half crank speed. The firing order here is 1, 3, 4, 2, which spreads the pushes evenly along the crank.',
  },

  {
    id: 'drive',
    labels: ['gearbox', 'diff', 'shafts'],
    length: 1.5,
    control: 'layout',
    title: 'Follow the power.',
    glance:
      'From the engine, power runs through the gearbox, then a differential and shafts to the driven wheels. Pick a layout.',
    how: 'Gears trade speed for force. Low gears multiply the engine’s twist to get you moving; high gears let it turn slowly at speed. The differential lets the outer wheel spin faster than the inner one in a corner.',
    expert:
      'Front drive packs engine, gearbox and differential into one block ahead of the cabin and frees floor space. Rear drive splits the jobs, steering at the front and pushing at the back, which is why performance cars favour it.',
  },

  {
    id: 'ev',
    labels: ['battery', 'motor', 'inverter'],
    length: 1.5,
    control: 'regen',
    title: 'Same body, different heart.',
    glance:
      'Take out the engine, tank and exhaust. A battery spreads across the floor and a motor sits on the axle. Far fewer moving parts.',
    how: 'The battery stores direct current. The inverter turns it into alternating current timed to spin the motor. Lift off the pedal and the motor works as a generator, sending energy back as it slows the car.',
    expert:
      'An electric motor gives full twist from standstill and spins happily past 15,000 rpm, so most electric cars need a single gear. The heavy battery sits in the floor, lowering the centre of gravity more than any sports car trick.',
  },

  {
    id: 'explode',
    labels: ['bonnet', 'glass', 'roof', 'doors', 'boot', 'wheels', 'engine'],
    length: 2.1,
    title: 'Every part, laid out.',
    glance:
      'The whole car, taken apart along its seams. Panels lift away, the wheels slide out and the engine rises out of the nose. What is left is the cabin and the floor it all bolts to.',
    how: 'Most outer panels are bolted or bonded to a welded shell called the body in white. The shell carries the loads; the panels keep the weather out and the air flowing smoothly.',
    expert:
      'A typical steel body is held together by several thousand spot welds, with structural adhesive and rivets on newer aluminium-intensive designs. Bolt-on panels like doors and bonnets are what make repairs affordable.',
  },

  {
    id: 'finale',
    length: 1,
    finale: true,
    title: 'Now drive it.',
    glance:
      'You know the machine. Take it out on the road: outrun the police, thread the traffic and see how far you get.',
  },
];

/** The last beat that is part of the tour proper, used for "3 / 12". */
export const LAST_TOUR_BEAT = beats.length - 2;

/** The word drawn behind the car on each beat. */
export const beatWords: Record<BeatId, string> = {
  hero: 'Redline',
  front: 'Front',
  side: 'Profile',
  wheel: 'Wheel',
  rear: 'Rear',
  dash: 'Cabin',
  controls: 'Controls',
  seats: 'Seats',
  xray: 'X-ray',
  engine: 'Engine',
  drive: 'Drive',
  ev: 'Electric',
  explode: 'Parts',
  finale: 'Redline',
};

/** The header nav. Each entry jumps to a beat and lights up across a range. */
export const chapters: ReadonlyArray<readonly [label: string, beat: BeatId]> = [
  ['Exterior', 'front'],
  ['Cabin', 'dash'],
  ['Mechanics', 'xray'],
  ['Electric', 'ev'],
  ['Exploded', 'explode'],
];

export const beatIndex = (id: BeatId): number => beats.findIndex((beat) => beat.id === id);
