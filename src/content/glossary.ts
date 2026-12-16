/**
 * Every part the site can name, with the one line it says about it.
 *
 * The same entry feeds three things: the label floating beside the part,
 * the caption panel when it is clicked, and the pick target's accessible
 * name. One source, so they cannot disagree.
 */
export interface GlossaryEntry {
  readonly name: string;
  readonly line: string;
}

export const glossary: Record<string, GlossaryEntry> = {
  headlamps: { name: 'Headlamps', line: 'Light the road and mark the car’s width.' },
  grille: { name: 'Grille', line: 'Feeds cooling air to the radiator.' },
  bonnet: { name: 'Bonnet', line: 'On this car the whole front clip lifts as one piece.' },
  bumperF: { name: 'Front bumper', line: 'A plastic cover over a metal crash beam.' },
  pillarA: { name: 'A pillar', line: 'Frames the windscreen and carries roof loads.' },
  pillarB: { name: 'B pillar', line: 'Ties floor to roof between the doors.' },
  pillarC: { name: 'C pillar', line: 'Closes the cabin behind the rear seats.' },
  mirror: { name: 'Side mirror', line: 'Rear view, often with a camera and indicator.' },
  door: { name: 'Doors', line: 'A steel shell with a side-impact beam inside.' },
  tyre: { name: 'Tyre', line: 'Grips the road through a palm-sized patch.' },
  rim: { name: 'Rim', line: 'Holds the tyre and lets air reach the brakes.' },
  disc: { name: 'Brake disc', line: 'Spins with the wheel and turns speed into heat.' },
  caliper: { name: 'Caliper', line: 'Clamps the pads onto the disc when you brake.' },
  taillamps: { name: 'Tail lamps', line: 'Position, brake and indicator lights in one unit.' },
  boot: { name: 'Rear hatch', line: 'Lifts with the rear glass to reach the load space.' },
  bumperR: { name: 'Rear bumper', line: 'Takes low-speed knocks and hides parking sensors.' },
  exhaustTip: { name: 'Exhaust tip', line: 'Where cleaned exhaust gas leaves the car.' },
  dashboard: { name: 'Dashboard', line: 'Holds vents, airbags, wiring and the cross-car beam.' },
  cluster: { name: 'Instrument cluster', line: 'Speed, revs, range and warnings for the driver.' },
  screen: { name: 'Infotainment screen', line: 'Navigation, media, climate and settings.' },
  steering: { name: 'Steering wheel', line: 'Turns the front wheels through the steering rack.' },
  pedals: { name: 'Pedals', line: 'Accelerator, brake and, in manuals, the clutch.' },
  selector: { name: 'Shift paddles', line: 'Change gear without letting go of the wheel.' },
  seatF: { name: 'Front seats', line: 'Adjustable frames with built-in head restraints.' },
  seatR: { name: 'Rear seats', line: 'A bench or split seats that fold for cargo.' },
  airbags: { name: 'Airbags', line: 'Fill in about 30 ms to cushion the occupants.' },
  engine: { name: 'Engine', line: 'Turns fuel into rotation; about a third becomes motion.' },
  gearbox: { name: 'Gearbox', line: 'Trades engine speed for force at the wheels.' },
  radiator: { name: 'Radiator', line: 'Sheds engine heat into the passing air.' },
  tank: { name: 'Fuel tank', line: 'Typically holds 40 to 80 litres.' },
  suspension: { name: 'Springs and dampers', line: 'Springs carry the weight, dampers stop the bounce.' },
  exhaust: { name: 'Exhaust', line: 'Carries gas through a catalyst and silencer.' },
  rack: { name: 'Steering rack', line: 'Turns the wheel’s rotation into a sideways push.' },
  diff: { name: 'Differential', line: 'Lets left and right wheels turn at different speeds.' },
  shafts: { name: 'Drive shafts', line: 'Carry the turning force out to the wheels.' },
  battery: { name: 'Battery pack', line: 'Thousands of cells stored flat in the floor.' },
  motor: { name: 'Electric motor', line: 'Turns electric current straight into rotation.' },
  inverter: { name: 'Inverter', line: 'Converts battery DC into timed AC for the motor.' },
  roof: { name: 'Roof panel', line: 'Spans the cabin between the pillars and rails.' },
  glass: { name: 'Glass', line: 'Laminated windscreen, toughened side and rear glass.' },
  fenders: { name: 'Wings and quarters', line: 'Panels that wrap the wheel arches.' },
  doors: { name: 'Doors', line: 'Hinged frames with glass, locks and impact beams.' },
  body: { name: 'Body shell', line: 'The welded structure that carries every load.' },
  floor: { name: 'Floor pan', line: 'Ties the sills, tunnel and crossmembers together.' },
  wheels: { name: 'Wheel assemblies', line: 'Tyre, rim, hub and brake as one unit.' },
};

/**
 * Parts whose anchor comes from the generated organs rather than from the
 * imported model, because the model has no such part to hang a label on.
 */
export const GENERATED_PARTS: ReadonlySet<string> = new Set([
  'engine', 'gearbox', 'radiator', 'tank', 'suspension', 'exhaust',
  'rack', 'diff', 'shafts', 'battery', 'motor', 'inverter',
]);
