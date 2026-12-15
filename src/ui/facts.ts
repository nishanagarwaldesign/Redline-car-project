import type { CarDimensions } from '../car/car-model';

/**
 * The strip along the foot of the hero. Every number is measured off the
 * loaded model rather than written down, so it cannot drift from what is on
 * screen.
 *
 * The original also had an imperial toggle; it shipped hidden behind
 * `display:none !important`, so only metric is built here.
 */
const metres = (value: number): string => `${value.toFixed(2)} m`;

export function renderFacts(element: HTMLElement, dimensions: CarDimensions): void {
  const rows: Array<[string, string]> = [
    ['Length', metres(dimensions.length)],
    ['Width', metres(dimensions.width)],
    ['Height', metres(dimensions.height)],
    ['Wheelbase', metres(dimensions.wheelbase)],
    ['Seats', '2+2'],
    ['Engine', 'Front'],
  ];

  element.innerHTML = rows
    .map(([label, value]) => `<div><span>${label}</span><b>${value}</b></div>`)
    .join('');
}
