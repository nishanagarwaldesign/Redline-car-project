import type { Chase, CrashReason } from './chase';

/** What the game-over plate says, by how the run ended. */
const ENDINGS: Record<CrashReason | 'default', [string, string]> = {
  wreck: [
    'Wrecked.',
    'Too many knocks. Every scrape and side swipe adds damage; at 100% the car is done. Give traffic and the kerbs more room.',
  ],
  traffic: [
    'Crashed.',
    'You drove into slower traffic too fast. Change lanes earlier, or brake with the down arrow to match its speed.',
  ],
  police: [
    'Busted.',
    'A police car came up behind you in your lane. When a lane flashes red, steer out of it before the car arrives.',
  ],
  barrier: [
    'Crashed.',
    'You hit a roadworks barrier. Barriers do not move, so pick another lane early.',
  ],
  default: [
    'Crashed.',
    'You ran into slower traffic. Change lanes, or brake with the down arrow to buy time.',
  ],
};

/**
 * The overlay over the chase: the readouts, the countdown, the police
 * warning and the game-over plate.
 *
 * Every write is guarded by a comparison with what is already on screen.
 * The readouts change several times a second at speed, and a page this busy
 * cannot afford a layout for every frame that did not actually change.
 */
export class GameHud {
  private readonly root = document.querySelector<HTMLElement>('#game')!;
  private readonly score = document.querySelector<HTMLElement>('#gScore')!;
  private readonly best = document.querySelector<HTMLElement>('#gBest')!;
  private readonly speed = document.querySelector<HTMLElement>('#gSpeed')!;
  private readonly damageWrap = document.querySelector<HTMLElement>('#gDmgW')!;
  private readonly damageBar = document.querySelector<HTMLElement>('#gDmg')!;
  private readonly damageValue = document.querySelector<HTMLElement>('#gDmgV')!;
  private readonly count = document.querySelector<HTMLElement>('#gCount')!;
  private readonly warn = document.querySelector<HTMLElement>('#gWarn')!;
  private readonly flash = document.querySelector<HTMLElement>('#gFlash')!;
  private readonly toast = document.querySelector<HTMLElement>('#gToast')!;
  private readonly over = document.querySelector<HTMLElement>('#gOver')!;
  private readonly title = document.querySelector<HTMLElement>('#gTitle')!;
  private readonly why = document.querySelector<HTMLElement>('#gWhy')!;
  private readonly line = document.querySelector<HTMLElement>('#gLine')!;
  private readonly again = document.querySelector<HTMLButtonElement>('#gAgain')!;

  /** The last value written to each readout. */
  private shownScore = -1;
  private shownDamage = -1;
  private shownSpeed = -1;
  private shownCount = '';
  private shownWarnClose: boolean | null = null;

  private toastTimer = 0;

  /** Shows or hides the whole overlay. */
  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    document.body.classList.toggle('playing', visible);
    if (visible) this.over.hidden = true;
  }

  /**
   * Whether the full key list shows.
   *
   * The first time anyone plays they get the whole thing; after that it
   * collapses to a single Exit link, because by then they know.
   */
  setFirstRun(first: boolean): void {
    this.root.classList.toggle('first', first);
  }

  /** The score, best, speed and damage readouts. */
  update(chase: Chase, imperial: boolean, onCountdown: () => void): void {
    const score = chase.state === 'over' ? chase.final : chase.score;

    const damage = Math.round(chase.damage);
    if (damage !== this.shownDamage) {
      this.damageBar.style.transform = `scaleX(${damage / 100})`;
      this.damageValue.textContent = `${damage}%`;
      this.damageWrap.classList.toggle('hot', damage > 65);
      this.shownDamage = damage;
    }

    if (score !== this.shownScore) {
      this.score.textContent = score.toLocaleString();
      this.best.textContent = Math.max(chase.best, score).toLocaleString();
      this.shownScore = score;
    }

    const shown = Math.round(chase.speed * 3.6 * (imperial ? 0.621371 : 1));
    if (shown !== this.shownSpeed) {
      this.speed.textContent = String(shown);
      const unit = document.querySelector<HTMLElement>('#gUnit');
      if (unit) unit.textContent = imperial ? 'mph' : 'km/h';
      this.shownSpeed = shown;
    }

    // Three, two, one, Go -- then nothing.
    const countdown =
      chase.state === 'play' && chase.t < 0
        ? String(Math.ceil(-chase.t / 0.8))
        : chase.state === 'play' && chase.t < 0.7
          ? 'Go'
          : '';
    if (countdown !== this.shownCount) {
      this.count.textContent = countdown;
      this.count.hidden = !countdown;
      if (countdown) onCountdown();
      this.shownCount = countdown;
    }
  }

  /**
   * The police warning. Two wordings: one for a car coming up your lane,
   * one for a car passing in another.
   */
  setWarning(chase: Chase, onSiren: () => void): void {
    const showing = chase.warning !== null && chase.state === 'play';
    if (this.warn.hidden === showing) this.warn.hidden = !showing;
    if (!showing || !chase.warning) return;

    const close = Math.abs(chase.warning.z - chase.pz) < 1.9;
    if (close !== this.shownWarnClose) {
      this.warn.textContent = close
        ? 'Police behind you. Change lane now'
        : 'Police passing. Stay out of the red lane';
      this.warn.classList.toggle('calm', !close);
      this.shownWarnClose = close;
    }
    onSiren();
  }

  /**
   * The game-over plate, which waits out the spin rather than appearing the
   * instant the car is hit.
   */
  showEndingIfDue(chase: Chase): void {
    if (chase.state !== 'over' || !this.over.hidden || chase.crashT <= 1.15) return;

    this.over.hidden = false;
    const [title, why] = ENDINGS[(chase.reason || 'default') as keyof typeof ENDINGS] ?? ENDINGS.default;
    this.title.textContent = title;
    this.why.textContent = why;
    this.line.textContent = chase.newBest
      ? `${chase.final.toLocaleString()} m, a new best`
      : `${chase.final.toLocaleString()} m. Best ${chase.best.toLocaleString()} m`;
    this.again.focus({ preventScroll: true });
  }

  /** A white blink on impact, in proportion to how hard it was. */
  blink(strength: number): void {
    this.flash.style.transition = 'none';
    this.flash.style.opacity = String(Math.min(0.55, strength * 0.5));
    requestAnimationFrame(() => {
      this.flash.style.transition = 'opacity .5s';
      this.flash.style.opacity = '0';
    });
  }

  /** The near-miss message, which rises and fades. */
  say(message: string): void {
    this.toast.textContent = message;
    this.toast.hidden = false;
    this.toast.classList.remove('go');
    // Forces a reflow, so removing and re-adding the class restarts the
    // animation rather than being coalesced into no change at all.
    void this.toast.offsetWidth;
    this.toast.classList.add('go');

    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toast.hidden = true;
    }, 1100) as unknown as number;
  }

  /** Forgets every readout, so the next run writes them all afresh. */
  reset(): void {
    this.shownScore = -1;
    this.shownDamage = -1;
    this.shownSpeed = -1;
    this.shownCount = '';
    this.shownWarnClose = null;
  }
}
