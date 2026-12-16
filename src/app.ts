import { Vector3 } from 'three';

import { GarageAudio } from './audio/garage-audio';
import { wireSound } from './audio/sound-toggle';
import { CarModel } from './car/car-model';
import { applyCarModes } from './car/car-modes';
import { Headlamps } from './car/headlamps';
import { LampHalos } from './car/lamp-halos';
import { CarStateTracker, type HeldModes } from './car/car-state';
import { Crank } from './car/organs/crank';
import { GENERATED_PARTS } from './content/glossary';
import { OrbitDrag } from './input/orbit-drag';
import { Picker } from './input/picking';
import { Organs } from './car/organs/organs';
import type { DriveLayout } from './car/organs/drivetrain';
import { beats, beatWords } from './content/beats';
import { clamp, damp } from './lib/math';
import { prefersReducedMotion } from './lib/preferences';
import { cameraPath, clampElevation } from './scene/camera-path';
import { aimAtEngine, createFramings, HERO_X } from './scene/framings';
import { sizeContactShadow } from './scene/ground';
import { idleSway } from './scene/idle-sway';
import { DimensionLines } from './scene/dimensions';
import { applyLightsUp, BootRamp } from './scene/lights-up';
import { RoadSpeed, WheelRoll } from './scene/road-speed';
import { renderFrame, startRenderLoop } from './scene/render-loop';
import { createRenderer } from './scene/renderer';
import { Stage } from './scene/stage';
import { Wordmark } from './scene/wordmark';
import { ChaseSession } from './game/session';
import { createSmoothScroll, SCROLL_DURATION, scrollToOffset } from './scroll/smooth-scroll';
import { buildStory, sectionTop, Timeline } from './scroll/timeline';
import { BootOverlay } from './ui/boot';
import { Cards } from './ui/cards';
import { Chapters } from './ui/chapters';
import { Caption } from './ui/caption';
import { EngineReadout } from './ui/engine-readout';
import { Labels } from './ui/labels';
import { ModeControls } from './ui/mode-controls';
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

/** Scratch vectors for the chase camera, so no frame allocates. */
const CHASE_EYE = new Vector3();
const CHASE_AIM = new Vector3();
const CHASE_TO = new Vector3();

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
  const hud = select<HTMLElement>('#hud');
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

  // On the finale card, below the chase: the way back to the top.
  document
    .querySelector<HTMLButtonElement>('#again')
    ?.addEventListener('click', () => scrollToOffset(lenis, 0, SCROLL_DURATION.restart));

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
  const audio = new GarageAudio();
  wireSound(audio);

  const road = new RoadSpeed();
  const wheels = new WheelRoll();
  const headlamps = new Headlamps();
  /** Built with the model, from the headlights' own bounds. */
  let halos: LampHalos | null = null;

  // The boot sequence. The ramp is read every frame from the moment the
  // shutter is released; its cues fire the sounds and, at the end, hand the
  // page over to the scroll.
  const bootRamp = new BootRamp({
    starter: () => audio.starter(),
    lightOn: () => audio.lightOn(),
    rise: () => audio.rise(),
    handOver: () => {
      document.body.classList.add('lit');
      // The page only becomes scrollable here, so the sections could not be
      // measured before now.
      timeline.measure();
    },
  });

  const boot = new BootOverlay(async () => {
    // The click is the gesture the browser wants, so this is the one moment
    // the audio context can be started.
    await audio.ensure();
    audio.shutter(2.7);
    bootRamp.release(prefersReducedMotion);
  });

  /** True once the lights have finished coming up. */
  let litSettled = false;

  /** Last frame's finale fraction, for anything outside the loop. */
  let lastFinale = 0;
  /** Where the chase camera is tracking across the road. */
  let chaseZ = 0;

  // The chase. Its world is in the same scene as the car, hidden until the
  // finale brings it up out of the floor.
  const chase = new ChaseSession(stage.scene, canvas, audio, {
    onStart: () => {
      lenis.stop();
      drag.suspended = true;
      drag.reset();
      caption.hide();
    },
    onStop: () => {
      lenis.start();
      drag.suspended = false;
    },
    finale: () => lastFinale,
  });

  const carState = new CarStateTracker();
  const held: HeldModes = { xray: false, explode: false };
  const crank = new Crank();
  const engineReadout = new EngineReadout();

  /** Both built once the model has been measured. */
  let organs: Organs | null = null;
  let dimensionLines: DimensionLines | null = null;

  /** The beat the length and height are called out on. */
  const SIDE_BEAT = beats.findIndex((beat) => beat.id === 'side');

  // Hovering a label lights the part; clicking one pins the caption.
  let hovered: string | null = null;
  const caption = new Caption(() => {
    caption.hide();
    syncHighlight();
  });

  const labels = new Labels(
    select<HTMLElement>('#labels'),
    (key) => {
      hovered = key;
      syncHighlight();
    },
    (key) => {
      caption.show(key);
      syncHighlight();
    },
  );

  const syncHighlight = () => {
    const active = new Set<string>();
    if (hovered) active.add(hovered);
    if (caption.selected) active.add(caption.selected);
    labels.setActive(active);
    if (organs) organs.highlighted = hovered ?? caption.selected;
  };

  const picker = new Picker(stage.carGroup);
  const drag = new OrbitDrag(canvas, (event) => {
    const key = picker.pick(event.clientX, event.clientY, stage.camera);
    if (key) caption.show(key);
    else caption.hide();
    syncHighlight();
  });

  const controls = new ModeControls(held, () => {
    drag.reset();
    caption.hide();
    syncHighlight();
  });

  /** Beat the camera offsets were last cleared on. */
  let lastBeat = -1;

  /**
   * Previous frame's readings. The mode levels drive the cues that fire on a
   * crossing; the other two are differentiated into the engine's revs, so
   * that turning the crank by scroll is what makes it rev.
   */
  const previous = { explode: 0, xray: 0, intoTour: 0, crank: 0 };

  const frame = (dt: number, elapsed: number) => {
    fps?.(dt);
    lenis.raf(performance.now());

    // The garage, first: everything below is drawn by whatever light it has
    // reached.
    const lights = bootRamp.sample();
    if (!litSettled) {
      litSettled = applyLightsUp(stage.scene, stage.lighting, stage.ground, lights);
    }

    const state = timeline.update(dt);
    const modes = carState.update(state, held, dt);
    drag.update(dt);

    // Moving to another beat clears a hand-turned camera and any pinned
    // caption, so each beat starts from its own framing.
    if (state.nearest !== lastBeat) {
      if (lastBeat >= 0) {
        drag.reset();
        caption.hide();
        syncHighlight();
        audio.tick();
      }
      lastBeat = state.nearest;
    }

    // The car slides from its hero offset back to the origin as the tour
    // starts, so the beats that follow are all framed on a centred car.
    //
    // Held at the origin until the model is in: the model measures and
    // centres itself against its own world position, and it is invisible
    // until then anyway, so moving the group first would bake this offset
    // into every dimension the diagram is laid out from.
    const onHero = state.position < 1;
    const intoTour = clamp(state.position);
    stage.carGroup.position.x = !car.ready ? 0 : onHero ? HERO_X * (1 - intoTour) : 0;

    // The lamps come on as soon as the tour starts, and go off again if you
    // scroll back to the hero.
    const lampsOn = state.position > 0.01;
    headlamps.update(lampsOn, elapsed, dt);

    // While the car sits on the hero with its engine running it idles: a
    // barely visible shake, and a lean as it pulls away.
    const still = prefersReducedMotion;
    stage.carGroup.position.y =
      lampsOn && onHero && !still ? Math.sin(elapsed * 75) * 0.0014 * (1 - intoTour) : 0;
    stage.carGroup.rotation.z =
      onHero && !still ? -Math.sin(intoTour * Math.PI) * 0.012 * (intoTour < 0.5 ? 1 : -0.6) : 0;

    // How fast the page is being scrolled, read as road speed, and
    // everything that follows from it.
    road.update(dt, car.dimensions?.wheelRadius ?? 0.38, modes.explode);

    // Only once the model is in: until then the car is held at the origin
    // rather than at its hero offset, and feeding that difference to the
    // wheels would roll them backwards as the car took its place.
    if (car.ready) {
      car.spin(
        wheels.update(
          stage.carGroup.position.x,
          HERO_X,
          car.dimensions?.wheelRadius ?? 0.38,
          road.roll,
          dt,
        ),
      );
      car.steer(-drag.pointerX * 0.3 * (1 - modes.explode) * (1 - modes.xray));
    }

    stage.ground.uniforms.uOff.value = road.distance;
    stage.ground.uniforms.uGrid.value =
      (0.06 + 0.1 * clamp(road.speed / 120)) * (1 - modes.xray * 0.6) * (1 - state.finale);

    // The boot's own lamp level and the car's own are whichever is brighter.
    const lampLevel = Math.max(headlamps.level, lights.lamps);
    applyCarModes(
      car,
      { state: modes, selected: null, lights: lampLevel, signal: headlamps.signal },
      dt,
    );
    halos?.update(
      lampLevel,
      lights.lit,
      // How dark the scene still is. The flood counts for half, because it
      // lights the room without lighting the car.
      1 - Math.max(lights.lit, lights.flood * 0.5),
      modes.xray,
      modes.explode,
      car.ready ? 1 : 0,
    );

    let crankAngle = crank.angle;
    if (organs) {
      // Posed before the camera reads its position, so the engine beat keeps
      // the engine framed as a layout change slides and turns it.
      organs.update(modes, dt, elapsed);
      aimAtEngine(framings, organs.enginePosition);

      crankAngle = crank.update(state, modes, dt);
      const strokes = organs.turnEngine(crankAngle, modes.engine);
      if (beats[state.nearest].id === 'engine') engineReadout.update(crankAngle, strokes);
    }

    // The chase. Updated before the camera, which has to read where the
    // car has slid and spun to.
    lastFinale = state.finale;
    chase.update(dt, state.finale, elapsed, false);
    chase.perspectiveMix = damp(chase.perspectiveMix, chase.perspective ? 1 : 0, 3.2, dt);

    // The player's car is the real car: it slides across the road, yaws,
    // rolls, pitches and hops, all on the group the tour already uses.
    const game = state.finale;
    stage.carGroup.rotation.order = 'YXZ';
    if (game > 0.01) {
      stage.carGroup.position.z = chase.chase.pz * game;
      stage.carGroup.rotation.y =
        -(chase.chase.psi + chase.chase.crashYaw) * game;
      stage.carGroup.rotation.x = chase.chase.roll * game;
      stage.carGroup.position.y += chase.chase.hop * game;
      // On the road the wheels are driven by road speed, not by scroll.
      road.roll += ((chase.chase.speed * dt) / (car.dimensions?.wheelRadius ?? 0.38)) * game;
    } else {
      stage.carGroup.position.z = 0;
      stage.carGroup.rotation.x = 0;
      stage.carGroup.rotation.y = 0;
    }
    // Leaning into the scroll on the page, and into the throttle on the
    // road. One or the other, never both.
    stage.carGroup.rotation.z +=
      clamp(road.acceleration * 1.2e-4, -0.02, 0.02) * (1 - game) + chase.chase.pitch * game;
    stage.ground.contact.position.z = stage.carGroup.position.z;

    // The sun travels with the car, so its shadow is not left behind at
    // the origin once the road has carried it sideways.
    stage.lighting.key.position.set(4, 8, 5 + stage.carGroup.position.z);
    stage.lighting.key.target.position.set(0, 0, stage.carGroup.position.z);

    // Impacts become sound, a white blink and dents in the bodywork.
    chase.react((local) => stage.carGroup.localToWorld(local.clone()));

    // How fast the reader is turning the hero away, and the crank over.
    const heroRate = Math.abs(intoTour - previous.intoTour) / Math.max(dt, 0.001);
    const crankRate = Math.abs(crankAngle - previous.crank) / Math.max(dt, 0.001);
    previous.intoTour = intoTour;
    previous.crank = crankAngle;

    const { orbit, target } = cameraPath(state, framings, held.explode);
    // Drag and pointer lean are added to the beat's own orbit, so turning
    // the car by hand never fights the scroll.
    orbit.theta +=
      drag.azimuth + idleSway(elapsed, state.heroness) +
      drag.pointerX * (0.35 + 0.4 * state.heroness);
    orbit.phi -= drag.elevation + drag.pointerY * 0.12;
    clampElevation(orbit);
    stage.aim(orbit, target, dt);

    // Scrolling fast shakes the camera a little, the way a long lens does in
    // a chase car.
    if (!still && road.speed > 40) {
      stage.camera.position.y += Math.sin(elapsed * 47) * 0.004 * (road.speed / 260);
    }

    // The chase's own camera. The default is straight down -- the clearest
    // way to read four lanes of traffic -- and the 3D view drops to a low
    // chase position behind and to the side. Eased between, and only to the
    // extent the finale has arrived.
    if (game > 0.01 && chase.perspectiveMix > 0.001) {
      const into = chase.perspectiveMix * game * game;
      const mix = into * into * (3 - 2 * into);
      // Follows where the car has slid to, lagging and leading the yaw so
      // the camera looks into the corner rather than at the car's flank.
      chaseZ = damp(
        chaseZ,
        stage.carGroup.position.z - (chase.chase.psi + chase.chase.crashYaw * 0.15) * 3,
        3.2,
        dt,
      );
      stage.camera.position.lerp(CHASE_EYE.set(-11.5, 8.6, chaseZ * 0.8), mix);
      stage.camera.up.set(0, 1, 0);
      stage.camera.lookAt(CHASE_AIM.copy(stage.aimPoint).lerp(CHASE_TO.set(9, 0.4, chaseZ * 0.6), mix));
    }

    // Impacts shake the whole frame.
    if (game > 0.01 && chase.chase.shake > 0.002 && !still) {
      const amount = chase.chase.shake * chase.chase.shake * 0.32 * game;
      stage.camera.position.x += (Math.random() - 0.5) * amount;
      stage.camera.position.y += (Math.random() - 0.5) * amount;
      stage.camera.position.z += (Math.random() - 0.5) * amount;
    }

    // Until the garage sequence has run, the camera is held low and square
    // in front of the car -- the view from the doorway -- and then walks out
    // to the hero's framing over two and a half seconds.
    if (lights.camera < 1) {
      const from = new Vector3(HERO_X + (car.dimensions?.length ?? 4.36) * 1.62, 0.58, 0);
      const at = new Vector3(HERO_X + 0.2, 0.5, 0);
      stage.camera.position.copy(from.lerp(stage.camera.position, lights.camera));
      stage.camera.lookAt(at.lerp(stage.aimPoint, lights.camera));
    }

    // Speed widens the lens, which is most of why fast scrolling feels fast.
    stage.camera.fov = Math.min(
      72,
      stage.baseFov +
        Math.min(9, road.speed * 0.045) +
        chase.perspectiveMix * game * (16 + chase.chase.speed * 0.12),
    );
    stage.applyViewOffset(state.heroness, game);

    // The wordmark comes up with the lights, and halves in x-ray so it does
    // not read through the glass body.
    placeWordmark(stage, wordmark, orbit.radius, state, lights.lit * (1 - modes.xray * 0.5));

    hero.style.opacity = String(state.heroness);
    hero.style.setProperty('--r', (-(1 - state.heroness)).toFixed(3));
    hero.style.visibility = state.heroness > 0.01 ? 'visible' : 'hidden';
    hero.inert = state.heroness < 0.5;

    // The model controls belong to the tour, not to the hero: they arrive
    // as the headline leaves, and go again at the finale. The fade is four
    // times faster than the hero's, so they are not both half-there at once.
    hud.style.opacity = String(clamp(1 - state.heroness * 4) * (1 - state.finale));
    hud.style.visibility =
      state.heroness > 0.24 || state.finale > 0.95 ? 'hidden' : 'visible';

    if (DEBUG) {
      (window as unknown as Record<string, unknown>).__redline = {
        state,
        orbit: { radius: orbit.radius, phi: orbit.phi, theta: orbit.theta },
        target: target.toArray(),
        camera: stage.camera.position.toArray(),
        fov: stage.camera.fov,
        dims: car.dimensions,
        // The scene objects, so a browser console can inspect the graph.
        stage,
        car,
        organs,
        // Resolved label anchors, for checking which parts can be labelled.
        anchors: Object.fromEntries(
          [...new Set(beats.flatMap((b) => b.labels ?? []))].map((key) => [
            key,
            resolveAnchor(key)?.toArray().map((v) => +v.toFixed(2)) ?? null,
          ]),
        ),
      };
    }

    // The measurements belong to the profile view and to nothing else: they
    // fade in as it arrives and go the moment the car stops being a shape.
    dimensionLines?.setOpacity(
      clamp(1.6 - Math.abs(state.position - SIDE_BEAT) * 3.2) *
        (1 - modes.explode) *
        (1 - modes.xray),
    );

    cards.update(state, stage.isNarrow);
    chapters.update(state);
    ticks.update(state);
    controls.update(drag.moved, caption.selected !== null);

    labels.update(state, stage.camera, resolveAnchor, stage.isNarrow, cardBounds(state));

    // Crossings, not levels: these fire once as the car comes apart or the
    // body turns to glass.
    if (modes.explode > 0.5 !== previous.explode > 0.5) audio.whoosh(modes.explode > 0.5);
    if (modes.xray > 0.5 !== previous.xray > 0.5) audio.shimmer(modes.xray > 0.5);
    previous.explode = modes.explode;
    previous.xray = modes.xray;

    audio.update({
      dt,
      // The engine is running once the boot has started it, or once the
      // lamps are on, and stops on the finale.
      engineOn: lampsOn || lights.engineRunning,
      rpm: engineRpm(state, modes, road.speed, lights.rpm, heroRate, crankRate, chase),
      // The petrol engine gives way to the motor, and both duck as the car
      // comes apart.
      engineVol: (1 - modes.ev) * (1 - modes.explode * 0.6),
      evVol: modes.ev,
      evSpeed: Math.max(modes.flow * (organs?.regen ? 0.35 : 0.7), road.speed / 260),
      signal: headlamps.signal,
      room: 1,
    });

    renderFrame(renderer, stage, wordmark, {
      narrow: stage.isNarrow,
      hideInMirror: dimensionLines ? [dimensionLines.root] : undefined,
      xray: modes.xray,
      explode: modes.explode,
      game: state.finale,
      shadowKey:
        `${car.ready ? 1 : 0}|${stage.carGroup.position.x.toFixed(3)}|${state.position.toFixed(2)}` +
        `|${modes.explode.toFixed(3)}|${modes.xray.toFixed(2)}|${modes.cabin.toFixed(2)}` +
        `|${chase.playing ? elapsed.toFixed(2) : stage.carGroup.position.z.toFixed(2)}`,
    });
  };

  /**
   * Where a label should point. Organs that the model does not have come
   * from the generated diagram; everything else from the model itself, so
   * the label travels with its panel when the car explodes.
   */
  function resolveAnchor(key: string): Vector3 | null {
    if (organs) {
      const layout = organs.layoutAnchors()[key];
      if (layout) return layout;

      if (GENERATED_PARTS.has(key)) {
        if (key === 'engine') {
          // The engine's own label follows it, and rides on top of it as it
          // grows on the engine beat.
          return organs.enginePosition
            .clone()
            .add(new Vector3(0, 0.36 * organs.engineScale, 0));
        }
        return organs.anchors[key] ?? null;
      }
    }
    return car.anchorOf(key);
  }

  /** The copy card's footprint, so labels keep clear of the text. */
  function cardBounds(state: { nearest: number }) {
    const card = document.querySelectorAll<HTMLElement>('#cards .card')[state.nearest - 1];
    const text = card?.firstElementChild as HTMLElement | undefined;
    if (!text) return null;
    const box = text.getBoundingClientRect();
    return { x0: 0, y0: 0, x1: box.right + 16, y1: box.bottom + 14 };
  }

  const stopLoop = startRenderLoop(frame);
  addEventListener('pagehide', stopLoop, { once: true });

  // Everything above runs before the model is requested, so the page paints,
  // the lights are already set up, and the 3.2 MB arrives into a live scene
  // behind a closed garage door.
  try {
    await car.load('/model/car.glb', (fraction) => boot.setProgress(fraction));
  } catch {
    boot.failed();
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
  halos = new LampHalos(car.root, car.boxOf('BodyHeadlights'));

  // On the car's group rather than on the car itself, so the annotation
  // stays square to the floor while the body is taken apart.
  dimensionLines = new DimensionLines(dimensions);
  dimensionLines.attachTo(stage.carGroup);

  chase.attachCar(car);
  sizeContactShadow(stage.ground, dimensions.length, NOMINAL_WIDTH);

  renderFacts(select<HTMLElement>('#facts'), dimensions);

  // The lights stay down and the page stays locked: from here it is the
  // visitor's move.
  boot.ready();
}

/**
 * What the engine should be doing, in rpm.
 *
 * The engine answers to the reader rather than to a clock. On the hero it
 * revs to how fast you are pulling away; on the engine beat it revs to how
 * fast you are turning the crank, which is the whole point of that beat; on
 * the drivetrain beats it holds a working 1500 because power has to be
 * coming from somewhere. Underneath all of that, scrolling itself sets a
 * floor, so the engine is never quieter than the car is fast.
 */
function engineRpm(
  state: { position: number; nearest: number; finale: number },
  modes: { flow: number },
  roadSpeed: number,
  bootRpm: number,
  heroRate: number,
  crankRate: number,
  chase: ChaseSession,
): number {
  // In the chase the engine is being driven, so it answers to the throttle
  // and nothing else.
  if (state.finale > 0.5 && chase.playing) return chase.chase.rpm;

  let rpm = 900;

  if (state.position < 1) rpm = 950 + Math.min(5200, heroRate * 2600);
  else if (beats[state.nearest].id === 'engine') rpm = 950 + Math.min(5200, crankRate * 6);
  else if (modes.flow > 0.3) rpm = 1500;

  return Math.max(
    rpm,
    900 + roadSpeed * 24,
    bootRpm,
    // On the finale beat the car is idling on the road, not parked.
    state.finale > 0.5 ? 1200 + chase.chase.speed * 75 : 0,
  );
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
