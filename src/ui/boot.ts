/**
 * The garage door over the page, and the plate on it.
 *
 * The shutter is the loading screen -- there is no poster image of the car,
 * because a closed garage is a better answer to "why can I not see it yet"
 * than a photograph of the thing that is about to arrive. The plate carries
 * the download as a percentage, and the button under it stays disabled until
 * the model is actually in the scene, so pressing it never opens on an
 * empty garage.
 *
 * The shutter's rise is a CSS animation rather than script: it is 2.7s of
 * uneven travel, stuttering as it breaks free and then running smoothly, and
 * a keyframe list says that far more clearly than a tween would.
 */
export class BootOverlay {
  private readonly bar = document.querySelector<HTMLElement>('#bootBar');
  private readonly message = document.querySelector<HTMLElement>('#bootMsg');
  private readonly button = document.querySelector<HTMLButtonElement>('#openGarage');

  /** Whether the shutter has been released. */
  private opened = false;

  constructor(private readonly onOpen: () => void | Promise<void>) {
    this.button?.addEventListener('click', () => void this.open());
  }

  /** 0-1, from the model download. */
  setProgress(fraction: number): void {
    if (this.bar) this.bar.style.transform = `scaleX(${fraction})`;
    if (this.message) {
      this.message.textContent = `Opening the garage ${Math.round(fraction * 100)}%`;
    }
  }

  /** The model is in: arm the button and put focus on it. */
  ready(): void {
    if (this.message) this.message.textContent = 'Ready';
    if (!this.button) return;
    this.button.disabled = false;
    // Without preventScroll the focus ring would scroll the locked page.
    this.button.focus({ preventScroll: true });
  }

  failed(): void {
    if (this.message) {
      this.message.textContent = 'The model could not load. Please refresh the page.';
    }
  }

  private async open(): Promise<void> {
    if (this.opened) return;
    this.opened = true;
    await this.onOpen();
    // Drives every boot animation in the stylesheet, including the
    // shutter's rise and the drum rolling up behind it.
    document.body.classList.add('ready');
  }
}
