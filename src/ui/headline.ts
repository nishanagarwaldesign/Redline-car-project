/**
 * Splits the hero headline into one clipping box per word so the words can
 * rise into place in sequence when the lights come up. Done in script rather
 * than in the markup so the headline stays one readable sentence in the HTML
 * and for anything that does not run JavaScript.
 */
export function splitHeadline(heading: HTMLElement): void {
  heading.innerHTML = heading
    .textContent!.split(' ')
    .map(
      (word, i) =>
        `<span class="w" style="transition-delay:${0.25 + i * 0.045}s"><span>${word}</span></span>`,
    )
    .join(' ');
}
