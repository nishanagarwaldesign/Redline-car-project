/**
 * The interactive blocks a few cards carry. The markup is built here so the
 * card layout is complete; the behaviour behind each one belongs to the beat
 * that uses it and is wired up with that beat's mechanics.
 */
const STROKES = ['Intake', 'Compression', 'Power', 'Exhaust'] as const;

export const controlMarkup: Record<'strokes' | 'layout' | 'regen', string> = {
  /** The four-stroke readout on the engine beat, driven by scroll. */
  strokes: `<div class="strokes"><div class="cycle" id="cycle">${STROKES.map(
    (name, i) => `<span data-s="${i}">${name}</span>`,
  ).join('')}<i id="cycleMark"></i></div><div class="cyls" id="cyls">${[1, 2, 3, 4]
    .map((n) => `<div><b>Cylinder ${n}</b><span>Intake</span></div>`)
    .join('')}</div><p class="note" id="crank">Crank at 0°</p></div>`,

  /** Drivetrain layout switch on the drive beat. */
  layout:
    '<div class="row" role="group" aria-label="Drive layout">' +
    '<button class="chip" data-layout="fwd" aria-pressed="true">Front-wheel drive</button>' +
    '<button class="chip" data-layout="rwd" aria-pressed="false">Rear-wheel drive</button>' +
    '<button class="chip" data-layout="awd" aria-pressed="false">All-wheel drive</button></div>',

  /** Regenerative braking toggle on the electric beat. */
  regen:
    '<div class="row"><button type="button" class="chip" id="regen" aria-pressed="false">Show regenerative braking</button></div>' +
    '<p class="note" id="regenNote">Energy flows from the battery to the rear wheels.</p>',
};
