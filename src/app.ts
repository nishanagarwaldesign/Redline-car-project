import { Vector3 } from 'three';

import { CarModel } from './car/car-model';
import { applyCarModes } from './car/car-modes';
import { CarStateTracker, type HeldModes } from './car/car-state';
import { Crank } from './car/organs/crank';
import { Organs } from './car/organs/organs';
import type { DriveLayout } from './car/organs/drivetrain';
import { beats, beatWords } from './content/beats';
import { clamp } from './lib/math';
import { prefersReducedMotion } from './lib/preferences';
import { cameraPath, clampElevation } from './scene/camera-path';
import { aimAtEngine, createFramings, HERO_X } from './scene/framings';
import { applyLitGround, sizeContactShadow } from './scene/ground';
import { idleSway } from './scene/idle-sway';
import { applyLitState } from './scene/lighting';
import { renderFrame, startRenderLoop } from './scene/render-loop';
import { createRenderer } from './scene/renderer';
import { Stage } from './scene/stage';
import { Wordmark } from './scene/wordmark';
import { createSmoothScroll, SCROLL_DURATION, scrollToOffset } from './scroll/smooth-scroll';
import { buildStory, sectionTop, Timeline } from './scroll/timeline';
import { Cards } from './ui/cards';
import { Chapters } from './ui/chapters';
import { EngineReadout } from './ui/engine-readout';
import { renderFacts } from './ui/facts';
import { createFpsMeter } from './ui/fps-meter';
import { splitHeadline } from './ui/headline';
import { Ticks } from './ui/ticks';

/**
 * The car's design width. The facts strip shows the 2.22 m measured across
 * the body panels; this slightly wider figure is what the floor shadow and
 * the diagrams are drawn to, and is carried over from the original.
 */
const NOMINAL_WIDTH = 2.28;

/** Underbody height above the road, which the organs are laid out against. */
const GROUND_CLEARANCE = 0.12;

/** ?debug=1 publishes the frame's camera state for comparison work. */
const DEBUG =
  typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');

const select = <T extends Element>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
};

async function main(): Promise<void> {
  const canvas = select<HTMLCanvasElement>('#scene');
  const renderer = createRenderer(canvas);
  const stage = new Stage(renderer);
  const wordmark = new Wordmark(renderer, stage.camera);

  const hero = select<HTMLElement>('#hero');
  splitHeadline(select<HTMLElement>('#hero h1'));

  const car = new CarModel();
  stage.carGroup.add(car.root);
  stage.carGroup.position.x = HERO_X;

  // The scroll track, and everything that reads from it.
  const story = select<HTMLElement>('#story');
  buildStory(story);

  const lenis = createSmoothScroll();
  const timeline = new Timeline(story, prefersReducedMotion);
  const cards = new Cards(select<HTMLElement>('#cards'));
  const ticks = new Ticks(select<HTMLElement>('#ticks'));

  const jumpTo = (beat: number, duration: number) =>
    // Two pixels in, so the beat is unambiguously entered rather than
    // landing exactly on the boundary between two sections.
    scrollToOffset(lenis, sectionTop(story, beat) + 2, duration);

  const chapters = new Chapters(select<HTMLElement>('#chapters'), (beat) =>
    jumpTo(beat, SCROLL_DURATION.chapter),
  );

  select<HTMLButtonElement>('#startTour').onclick = () => jumpTo(1, SCROLL_DURATION.tour);

  addEventListener('resize', () => {
    stage.resize();
    timeline.measure();
  });

  let framings = createFramings({
    length: 4.36,
    width: 2.22,
    height: 1.15,
    wheelbase: 2.8,
    wheelRadius: 0.38,
    frontOverhang: 0.78,
    frontAxleX: 1.4,
    rearAxleX: -1.4,
    trackHalf: 0.9,
  });
  stage.snapAim(framings.hero.target);

  const fps = createFpsMeter();
  const carState = new CarStateTracker();
  const held: HeldModes = { xray: false, explode: false };
  const crank = new Crank();
  const engineReadout = new EngineReadout();

  /** Built once the model has been measured. */
  let organs: Organs | null = null;

  const frame = (dt: number, elapsed: number) => {
    fps?.(dt);
    lenis.raf(performance.now());

    const state = timeline.update(dt);
    const modes = carState.update(state, held, dt);

    // The car slides from its hero offset back to the origin as the tour
    // starts, so the beats that follow are all framed on a centred car.
    stage.carGroup.position.x = state.position < 1 ? HERO_X * (1 - clamp(state.position)) : 0;

    applyCarModes(car, { state: modes, selected: null, lights: 0, signal: 0 }, dt);

    if (organs) {
      // Posed before the camera reads its position, so the engine beat keeps
      // the engine framed as a layout change slides and turns it.
      organs.update(modes, dt, elapsed);
      aimAtEngine(framings, organs.enginePosition);

      const angle = crank.update(state, modes, dt);
      const strokes = organs.turnEngine(angle, modes.engine);
      if (beats[state.nearest].id === 'engine') engineReadout.update(angle, strokes);
    }

    const { orbit, target } = cameraPath(state, framings, held.explode);
    orbit.theta += idleSway(elapsed, state.heroness);
    clampElevation(orbit);
    stage.aim(orbit, target, dt);
    stage.applyViewOffset(state.heroness);

    placeWordmark(stage, wordmark, orbit.radius, state, car.ready ? 1 : 0);

    hero.style.opacity = String(state.heroness);
    hero.style.setProperty('--r', (-(1 - state.heroness)).toFixed(3));
    hero.style.visibility = state.heroness > 0.01 ? 'visible' : 'hidden';
    hero.inert = state.heroness < 0.5;

    if (DEBUG) {
      (window as unknown as Record<string, unknown>).__redline = {
        state,
        orbit: { radius: orbit.radius, phi: orbit.phi, theta: orbit.theta },
        target: target.toArray(),
        camera: stage.camera.position.toArray(),
        fov: stage.camera.fov,
        dims: car.dimensions,
      };
    }

    cards.update(state, stage.isNarrow);
    chapters.update(state);
    ticks.update(state);

    renderFrame(renderer, stage, wordmark, {
      narrow: stage.isNarrow,
      xray: modes.xray,
      explode: modes.explode,
      game: state.finale,
      shadowKey:
        `${car.ready ? 1 : 0}|${stage.carGroup.position.x.toFixed(3)}|${state.position.toFixed(2)}` +
        `|${modes.explode.toFixed(3)}|${modes.xray.toFixed(2)}|${modes.cabin.toFixed(2)}`,
    });
  };

  const stopLoop = startRenderLoop(frame);
  addEventListener('pagehide', stopLoop, { once: true });

  // Everything above runs before the model is requested, so the page paints,
  // the lights are already set up, and the 3.2 MB arrives into a live scene.
  const progress = select<HTMLElement>('#bootMsg');
  try {
    await car.load('/model/car.glb', (fraction) => {
      progress.textContent = `Opening the garage ${Math.round(fraction * 100)}%`;
    });
  } catch {
    progress.textContent = 'The model could not load. Please refresh the page.';
    return;
  }

  const dimensions = car.dimensions!;

  organs = new Organs({
    length: dimensions.length,
    width: NOMINAL_WIDTH,
    wheelRadius: dimensions.wheelRadius,
    groundClearance: GROUND_CLEARANCE,
    drivelineHeight: GROUND_CLEARANCE + 0.22,
    frontAxleX: dimensions.frontAxleX,
    rearAxleX: dimensions.rearAxleX,
    trackHalf: dimensions.trackHalf,
    tailpipe: new Vector3(-dimensions.length / 2 + 0.1, GROUND_CLEARANCE + 0.07, -0.45),
  });
  car.root.add(organs.root);

  framings = createFramings(dimensions);
  wireCardControls(organs);

  car.root.visible = true;
  sizeContactShadow(stage.ground, dimensions.length, NOMINAL_WIDTH);
  applyLitState(stage.scene, stage.lighting);
  applyLitGround(stage.ground);

  renderFacts(select<HTMLElement>('#facts'), dimensions);
  progress.textContent = 'Ready';
  document.body.classList.add('lit');
  timeline.measure();
}

/**
 * The wordmark planes are parented to the camera, so they are placed in
 * camera space: pushed out behind the car, then scaled to the width the
 * viewport covers at that distance so the word always spans the screen.
 *
 * Two planes, cross-fading: the outgoing beat's word slides left as the
 * incoming one arrives from the right.
 */
function placeWordmark(
  stage: Stage,
  wordmark: Wordmark,
  radius: number,
  state: { heroness: number; blend: number; from: number; to: number; finale: number },
  opacity: number,
): void {
  const distance = radius + 5;
  const visibleHeight = 2 * distance * Math.tan((stage.camera.fov * Math.PI) / 360);
  const visibleWidth = visibleHeight * stage.camera.aspect;

  // Sits low and left on the hero, where the headline owns the top-left,
  // and rises to centre as the tour starts.
  const y =
    visibleHeight *
    (stage.isNarrow ? 0.16 - 0.1 * state.heroness : 0.1 - 0.13 * state.heroness);

  const place = (
    plane: Wordmark['planes'][number],
    word: string,
    x: number,
    fade: number,
  ): void => {
    const texture = wordmark.texture(word);
    if (plane.material.map !== texture) {
      plane.material.map = texture;
      plane.material.needsUpdate = true;
    }

    plane.position.set(x * visibleWidth, y, -distance);
    plane.scale.setScalar(visibleWidth * (stage.isNarrow ? 0.96 : 0.9));
    plane.material.opacity = fade * opacity * (1 - state.finale);
    plane.visible = plane.material.opacity > 0.01;
  };

  const [outgoing, incoming] = wordmark.planes;

  place(
    outgoing,
    beatWords[beats[state.from].id],
    -state.blend * 1.05 - (stage.isWide ? 0.09 * state.heroness : 0),
    1 - state.blend * 0.6,
  );
  place(
    incoming,
    beatWords[beats[state.to].id],
    (1 - state.blend) * 1.05,
    state.to > state.from ? 0.4 + state.blend * 0.6 : 0,
  );
}

/**
 * The three interactive blocks on the cards. They are wired here rather than
 * in the card markup, because each one drives the mechanics directly.
 */
function wireCardControls(organs: Organs): void {
  const cards = document.querySelector('#cards');
  if (!cards) return;

  cards.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;

    const layout = target.closest<HTMLElement>('[data-layout]');
    if (layout) {
      organs.setLayout(layout.dataset.layout as DriveLayout);
      for (const chip of cards.querySelectorAll('[data-layout]')) {
        chip.setAttribute('aria-pressed', String(chip === layout));
      }
    }

    if (target.closest('#regen')) {
      organs.regen = !organs.regen;
      document.querySelector('#regen')?.setAttribute('aria-pressed', String(organs.regen));
      const note = document.querySelector('#regenNote');
      if (note) {
        note.textContent = organs.regen
          ? 'Lifting off, the motor becomes a generator and energy flows back to the battery.'
          : 'Energy flows from the battery to the rear wheels.';
      }
    }
  });
}

main().catch((error) => {
  console.error(error);
});
