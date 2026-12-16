import {
  AdditiveBlending,
  Box3,
  CanvasTexture,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Object3D,
} from 'three';

/**
 * The glow around the headlamps.
 *
 * The lamps themselves are emissive geometry, which gives a bright surface
 * but no light in the air around it. These two additive sprites add that:
 * they flare as the lamps strike in the dark garage, and all but disappear
 * once the studio lights are up, where a visible bloom would only read as a
 * rendering mistake.
 */
export class LampHalos {
  private readonly sprites: Sprite[] = [];

  /**
   * Builds the pair from the headlights' own bounds, so they sit on the
   * lamps whatever the model's proportions are. Does nothing, harmlessly,
   * if the model has no headlight node.
   */
  constructor(root: Object3D, headlights: Box3 | null) {
    if (!headlights) return;

    const texture = new CanvasTexture(createGlowCanvas());

    for (const side of [1, -1]) {
      const sprite = new Sprite(
        new SpriteMaterial({
          map: texture,
          transparent: true,
          depthWrite: false,
          opacity: 0,
          blending: AdditiveBlending,
        }),
      );

      // Just in front of the lamp face, on the lamp's own centre line.
      const at = new Vector3(
        headlights.max.x - 0.12,
        (headlights.min.y + headlights.max.y) / 2,
        side * headlights.max.z * 0.72,
      );
      root.worldToLocal(at);
      sprite.position.copy(at);
      sprite.scale.setScalar(0.5);
      // Over everything, including the glass body in x-ray.
      sprite.renderOrder = 8;

      root.add(sprite);
      this.sprites.push(sprite);
    }
  }

  /**
   * @param lamps     Headlamp level, 0-1.
   * @param lit       How far up the studio lights are, 0-1.
   * @param dark      How dark the scene is, 0-1. Spreads the glow in the
   *                  garage: a beam is only visible in the air when there is
   *                  something for it to be brighter than.
   * @param xray      Lamps go out in x-ray.
   * @param explode   And while the car is in pieces.
   * @param alpha     The model's own fade-in.
   */
  update(
    lamps: number,
    lit: number,
    dark: number,
    xray: number,
    explode: number,
    alpha: number,
  ): void {
    for (const sprite of this.sprites) {
      sprite.material.opacity =
        lamps * 0.95 * (1 - xray) * alpha * (1 - explode) * (1 - 0.93 * lit);
      sprite.visible = sprite.material.opacity > 0.01;
      sprite.scale.setScalar((0.35 + 0.25 * lamps) * (1 + 2.4 * dark));
    }
  }
}

/** A 64px radial gradient: hot white core, red falling off to nothing. */
function createGlowCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;

  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,235,225,1)');
  gradient.addColorStop(0.12, 'rgba(255,70,45,.9)');
  gradient.addColorStop(0.4, 'rgba(235,15,5,.28)');
  gradient.addColorStop(1, 'rgba(225,6,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);

  return canvas;
}
