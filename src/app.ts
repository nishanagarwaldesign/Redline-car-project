import { Vector3 } from 'three';

import { CarModel } from './car/car-model';
import { applyLitGround, sizeContactShadow } from './scene/ground';
import { idleSway } from './scene/idle-sway';
import { renderFrame, startRenderLoop } from './scene/render-loop';
import { createRenderer } from './scene/renderer';
import { applyLitState } from './scene/lighting';
import { Stage, type Framing } from './scene/stage';
import { Wordmark } from './scene/wordmark';
import { renderFacts } from './ui/facts';
import { createFpsMeter } from './ui/fps-meter';
import { splitHeadline } from './ui/headline';

/**
 * Where the car sits in the hero. Pulled left of the origin so the headline
 * in the top-left has clear space and the car's nose still reads.
 */
const HERO_X = -2.2;

/** The word shown behind the car in the hero. */
const HERO_WORD = 'Redline';

/**
 * The car's design width. The facts strip shows the 2.22 m measured across
 * the body panels; this slightly wider figure is what the floor shadow and
 * the diagrams are drawn to, and is carried over from the original.
 */
const NOMINAL_WIDTH = 2.28;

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

  splitHeadline(select<HTMLElement>('#hero h1'));

  const car = new CarModel();
  stage.carGroup.add(car.root);
  // In the hero the whole car is held left of the origin, and the camera
  // targets the same point, so it is the composition that shifts rather than
  // the camera aiming off-centre. It slides back to 0 as the tour starts.
  stage.carGroup.position.x = HERO_X;

  addEventListener('resize', () => stage.resize());

  // The hero framing. Radius depends on the car's length, so it is only
  // complete once the model has been measured; until then the camera sits at
  // a sensible default so the floor is composed correctly on the first frame.
  let framing: Framing = {
    target: new Vector3(HERO_X, 0.55, 0),
    radius: 8.7,
    azimuth: 0.78,
    elevation: 0.12,
  };

  // 1 while the hero is on screen. The scroll timeline will drive this down
  // as the tour starts; until then the page does not scroll.
  const heroness = 1;
  const fps = createFpsMeter();

  const frame = (dt: number, elapsed: number) => {
    fps?.(dt);

    stage.apply(framing, idleSway(elapsed, heroness));
    stage.applyViewOffset(heroness);

    placeWordmark(stage, wordmark, framing.radius, heroness, car.ready ? 1 : 0);

    renderFrame(renderer, stage, wordmark, {
      narrow: stage.isNarrow,
      xray: 0,
      explode: 0,
      game: 0,
      // Nothing that casts a shadow moves on the hero, so this changes once:
      // when the car arrives. Later beats add the state they animate.
      shadowKey: `${car.ready ? 1 : 0}|${stage.carGroup.position.x.toFixed(3)}`,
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
  framing = { ...framing, radius: dimensions.length * 2 };

  car.root.visible = true;
  sizeContactShadow(stage.ground, dimensions.length, NOMINAL_WIDTH);
  applyLitState(stage.scene, stage.lighting);
  applyLitGround(stage.ground);

  renderFacts(select<HTMLElement>('#facts'), dimensions);
  progress.textContent = 'Ready';
  document.body.classList.add('lit');
}

/**
 * The wordmark planes are parented to the camera, so they are placed in
 * camera space: pushed out behind the car, then scaled to the width the
 * viewport covers at that distance so the word always spans the screen.
 */
function placeWordmark(
  stage: Stage,
  wordmark: Wordmark,
  radius: number,
  heroness: number,
  opacity: number,
): void {
  const distance = radius + 5;
  const visibleHeight = 2 * distance * Math.tan((stage.camera.fov * Math.PI) / 360);
  const visibleWidth = visibleHeight * stage.camera.aspect;

  const [front, back] = wordmark.planes;

  const texture = wordmark.texture(HERO_WORD);
  if (front.material.map !== texture) {
    front.material.map = texture;
    front.material.needsUpdate = true;
  }

  // Sits a little low and left on the hero, where the headline occupies the
  // top-left, and rises to centre as the tour starts.
  front.position.set(
    -(stage.isWide ? 0.09 * heroness : 0) * visibleWidth,
    visibleHeight * (stage.isNarrow ? 0.16 - 0.1 * heroness : 0.1 - 0.13 * heroness),
    -distance,
  );
  front.scale.setScalar(visibleWidth * (stage.isNarrow ? 0.96 : 0.9));
  front.material.opacity = opacity;
  front.visible = opacity > 0.01;

  back.visible = false;
}

main().catch((error) => {
  console.error(error);
});
