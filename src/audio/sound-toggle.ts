import type { GarageAudio } from './garage-audio';

/**
 * The header's sound button, and the click that every other control makes.
 *
 * Sound is on by default, so the button reads "Sound on" from the first
 * paint even though no audio context exists yet -- it describes what will
 * happen, not what is playing. Nothing can actually sound until a gesture,
 * which is why the first pointer down anywhere on the page quietly brings
 * the context up.
 */
export function wireSound(audio: GarageAudio): void {
  const buttons = document.querySelectorAll<HTMLElement>('[data-sound]');

  const sync = (on: boolean): void => {
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(on));
      const label = button.querySelector('span');
      if (label) label.textContent = on ? 'Sound on' : 'Sound off';
    }
  };

  for (const button of buttons) {
    button.addEventListener('click', async () => {
      const on = await audio.toggle();
      sync(on);
      // Confirm the unmute audibly. Muting, of course, cannot.
      if (on) audio.click();
    });
  }

  sync(audio.on);

  // The browser will not start audio outside a gesture, so take the first
  // one the page gets, whatever it was for.
  addEventListener('pointerdown', () => void audio.ensure(), { once: true });

  // One delegated click for the whole interface. The sound button is
  // excluded because its own handler already answers it.
  document.addEventListener('click', (event) => {
    const target = event.target as Element | null;
    if (target?.closest('button:not([data-sound]), .tag, #chapters a')) audio.click();
  });
}
