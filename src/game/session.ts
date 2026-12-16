import { Vector3, type Scene } from 'three';

import type { GarageAudio } from '../audio/garage-audio';
import type { CarModel } from '../car/car-model';
import { Dents } from '../car/dents';
import { Chase, type ChaseEvent } from './chase';
import { DriveControls } from './input';
import { GameHud } from './hud';

const PLAYED_KEY = 'redline-played';
const VIEW_KEY = 'redline-view';

/**
 * Everything that joins the chase to the rest of the page: the lifecycle,
 * the controls, the overlay, and turning what happens on the road into
 * sound and dents in the real car.
 *
 * The chase itself knows nothing about any of this. It is handed a frame
 * and a steering input and gives back a list of things that happened.
 */
export class ChaseSession {
  readonly chase: Chase;
  readonly controls = new DriveControls();
  readonly hud = new GameHud();

  /** The 3D view, as against looking straight down. Remembered. */
  perspective = false;
  /** 0-1, eased: switching view is a move, not a cut. */
  perspectiveMix = 0;

  private dents: Dents | null = null;
  private lastSiren = 0;

  constructor(
    scene: Scene,
    private readonly canvas: HTMLCanvasElement,
    private readonly audio: GarageAudio,
    private readonly hooks: {
      /** Called when the chase starts, so the page can stop its scroll. */
      onStart(): void;
      /** Called when it ends, so the page can start it again. */
      onStop(): void;
      /** How far into the finale the page is. */
      finale(): number;
    },
  ) {
    this.chase = new Chase(scene);

    try {
      this.perspective = localStorage.getItem(VIEW_KEY) === '3d';
    } catch {
      // Private browsing: the default view it is.
    }
    this.syncViewButtons();
    this.wire();
  }

  /** The model has arrived; dents can be made in it. */
  attachCar(car: CarModel): void {
    this.dents = new Dents(car.surfaces);
  }

  get playing(): boolean {
    return this.chase.state !== 'idle';
  }

  // ------------------------------------------------------------ lifecycle

  start(): void {
    if (this.chase.state === 'play') return;

    let playedBefore = false;
    try {
      playedBefore = !!localStorage.getItem(PLAYED_KEY);
      localStorage.setItem(PLAYED_KEY, '1');
    } catch {
      // Then every run is someone's first, which is the safe way round.
    }

    // The how-to-play panel on the card has served its purpose.
    const how = document.querySelector<HTMLDetailsElement>('.howd');
    if (how) how.open = false;

    this.dents?.clear();
    this.chase.start();
    this.hud.reset();
    this.hud.setFirstRun(!playedBefore);
    this.hud.setVisible(true);
    this.hooks.onStart();

    void this.audio.ensure();
    this.audio.click();
  }

  stop(): void {
    this.chase.stop();
    this.dents?.clear();
    this.hud.setVisible(false);
    this.controls.releaseAll();
    this.hooks.onStop();
  }

  // --------------------------------------------------------------- wiring

  private wire(): void {
    document.querySelector('#play')?.addEventListener('click', () => this.start());
    document.querySelector('#gAgain')?.addEventListener('click', () => this.start());
    document.querySelector('#gExit')?.addEventListener('click', () => this.stop());
    document.querySelector('#gQuit')?.addEventListener('click', () => this.stop());

    addEventListener('click', (event) => {
      const button = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-view]');
      if (!button) return;
      this.setPerspective(button.dataset.view === '3d');
      this.audio.click();
    });

    // On a touch screen there are no keys: holding a half of the canvas
    // steers that way, and the throttle looks after itself.
    this.canvas.addEventListener('pointerdown', (event) => {
      if (this.chase.state === 'play') this.controls.steerByTouch(event.clientX);
    });

    addEventListener('keydown', (event) => this.onKeyDown(event));
    addEventListener('keyup', (event) => this.controls.release(event.key.toLowerCase()));
    addEventListener('blur', () => this.controls.releaseAll());
    addEventListener('pointerup', () => this.controls.endTouch());
  }

  /**
   * The keyboard.
   *
   * Space and Enter start a run, but only from the finale and only when the
   * focus is not already on a button -- otherwise pressing Enter on "Play
   * again" would both activate it and start a second run.
   */
  private onKeyDown(event: KeyboardEvent): void {
    const key = event.key.toLowerCase();
    const atFinale = this.hooks.finale() > 0.97;
    if (this.chase.state === 'idle' && !atFinale) return;

    if (key === ' ' || key === 'enter') {
      if (this.chase.state !== 'play' && atFinale && !(event.target as Element)?.closest?.('button')) {
        event.preventDefault();
        this.start();
      } else if (this.chase.state === 'play') {
        // Space would otherwise page the document down behind the chase.
        event.preventDefault();
      }
    }

    if (key === 'escape' && this.chase.state !== 'idle') this.stop();
    if (key === 'v' || key === 'c') this.setPerspective(!this.perspective);

    if (this.chase.state === 'play' && this.controls.press(key)) event.preventDefault();
  }

  private setPerspective(on: boolean): void {
    this.perspective = on;
    try {
      localStorage.setItem(VIEW_KEY, on ? '3d' : 'top');
    } catch {
      // The view simply does not persist.
    }
    this.syncViewButtons();
  }

  private syncViewButtons(): void {
    for (const button of document.querySelectorAll<HTMLElement>('[data-view]')) {
      button.setAttribute('aria-pressed', String((button.dataset.view === '3d') === this.perspective));
    }
  }

  // ---------------------------------------------------------------- frame

  /**
   * One frame of the chase.
   *
   * @param presence How far into the finale the page is, 0-1.
   */
  update(dt: number, presence: number, elapsed: number, imperial: boolean): void {
    const input = this.chase.state === 'play' ? this.controls.sample() : { x: 0, y: 0 };
    this.chase.update(dt, input, presence);
    this.chase.group.visible = presence > 0.01;
    this.chase.road.uniforms.uO.value = presence;

    if (this.chase.state === 'idle') return;

    this.hud.update(this.chase, imperial, () => this.audio.tick());
    this.hud.setWarning(this.chase, () => {
      // Rate limited: the warning is set every frame a car is behind.
      if (elapsed - this.lastSiren > 0.45) {
        this.lastSiren = elapsed;
        this.audio.siren();
      }
    });
    this.hud.showEndingIfDue(this.chase);
  }

  /**
   * Turns this frame's events into sound, dents and screen flashes.
   *
   * Takes the car's own transform, because an impact is reported in the
   * chase's flat coordinates and the dent has to land on the bodywork
   * wherever the car has rolled and yawed to.
   */
  react(toWorld: (local: Vector3) => Vector3): void {
    for (const event of this.chase.events) {
      this.reactTo(event, toWorld);
    }
  }

  private reactTo(event: ChaseEvent, toWorld: (local: Vector3) => Vector3): void {
    // The car's centre, which dented metal is pushed towards.
    const centre = toWorld(new Vector3(0, 0.5, 0));

    switch (event.type) {
      case 'hit': {
        const at = toWorld(new Vector3(event.x, 0.55, event.z));
        this.dents?.add(at, 0.55 + event.power * 0.5, 0.05 + event.power * 0.13, centre);
        this.audio.thud(event.power);
        this.hud.blink(0.25 + event.power * 0.4);
        break;
      }
      case 'crash': {
        const at = toWorld(new Vector3(event.x, 0.55, event.z));
        this.dents?.add(at, 1.15, 0.2, centre);
        // A second, shallower dent higher up, so the whole flank caves in
        // rather than one neat crater appearing.
        this.dents?.add(toWorld(new Vector3(event.x * 0.7, 0.8, event.z * 0.6)), 0.8, 0.1, centre);
        this.audio.crash();
        this.audio.thud(1);
        this.hud.blink(1);
        break;
      }
      case 'scrape':
        // Only sometimes: a continuous scrape would otherwise chew the
        // whole panel away in a second.
        if (Math.random() < 0.35) {
          this.dents?.add(toWorld(new Vector3(event.x, 0.55, event.z)), 0.35, 0.025, centre);
        }
        this.audio.scrape();
        break;
      case 'squeal':
        this.audio.squeal();
        break;
      case 'near':
        this.audio.near();
        this.hud.say('Close call +50');
        break;
      case 'shift':
        this.audio.shift();
        break;
    }
  }
}
