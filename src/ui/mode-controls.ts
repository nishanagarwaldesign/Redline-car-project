import type { HeldModes } from '../car/car-state';

/**
 * The Explode and X-ray buttons, and Reset.
 *
 * These pin a mode on regardless of the beat, which is how someone can
 * explode the car while reading about the pillars. Reset appears only when
 * there is something to undo: a held mode, a turned camera, or a pinned
 * caption.
 *
 * The original also had an auto-rotate button; it shipped hidden behind
 * `display:none !important`, so it is not reproduced.
 */
export class ModeControls {
  private readonly buttons = new Map<keyof HeldModes, HTMLButtonElement>();
  private readonly resetButton: HTMLButtonElement | null;
  private resetShown = false;

  constructor(
    private readonly held: HeldModes,
    private readonly onReset: () => void,
  ) {
    for (const mode of ['explode', 'xray'] as const) {
      const button = document.querySelector<HTMLButtonElement>(`[data-ctl="${mode}"]`);
      if (!button) continue;
      this.buttons.set(mode, button);
      button.addEventListener('click', () => {
        this.held[mode] = !this.held[mode];
        button.setAttribute('aria-pressed', String(this.held[mode]));
      });
    }

    this.resetButton = document.querySelector('[data-ctl="reset"]');
    this.resetButton?.addEventListener('click', () => {
      for (const [mode, button] of this.buttons) {
        this.held[mode] = false;
        button.setAttribute('aria-pressed', 'false');
      }
      this.onReset();
    });
  }

  /** Shows Reset only when it would do something. */
  update(cameraMoved: boolean, hasSelection: boolean): void {
    const useful = this.held.explode || this.held.xray || cameraMoved || hasSelection;
    if (useful === this.resetShown || !this.resetButton) return;
    this.resetButton.hidden = !useful;
    this.resetShown = useful;
  }
}
