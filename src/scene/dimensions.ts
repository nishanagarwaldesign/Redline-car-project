import {
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  LineBasicMaterial,
  LineSegments,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Material,
  type Object3D,
  type SRGBColorSpace,
} from 'three';

import type { CarDimensions } from '../car/car-model';

/** Extension line length either side of each measurement. */
const TICK = 0.09;
/** Just clear of the floor, so the ground line is not in a depth fight. */
const LIFT = 0.012;

/**
 * The drawing-board annotations on the profile beat: the car's length along
 * the floor and its height up the nose, each with a measured figure on a
 * white tag.
 *
 * Both figures come from the model's own bounds rather than from a table, so
 * they cannot disagree with the facts strip. Everything here draws with
 * depth testing off, so the lines stay on top of the body they are measuring
 * rather than disappearing into it.
 */
export class DimensionLines {
  readonly root = new Group();
  /** Every material, so the whole annotation can fade as one. */
  private readonly materials: { material: Material; base: number }[] = [];

  constructor(dimensions: CarDimensions) {
    const { length, height } = dimensions;
    // Half a metre outboard of the body, so the line clears the wheels.
    const side = dimensions.width / 2 + 0.5;

    const lineMaterial = new LineBasicMaterial({
      color: new Color('#0b0c0e'),
      transparent: true,
      depthTest: false,
    });
    this.materials.push({ material: lineMaterial, base: 0.55 });

    const segments = (points: [number, number, number][]): void => {
      const geometry = new BufferGeometry().setFromPoints(
        points.map(([x, y, z]) => new Vector3(x, y, z)),
      );
      const line = new LineSegments(geometry, lineMaterial);
      line.renderOrder = 6;
      this.root.add(line);
    };

    // Length, on the floor outboard of the car.
    segments([
      [-length / 2, LIFT, side],
      [length / 2, LIFT, side],
      [-length / 2, LIFT, side - TICK],
      [-length / 2, LIFT, side + TICK],
      [length / 2, LIFT, side - TICK],
      [length / 2, LIFT, side + TICK],
    ]);

    // Height, standing off the nose.
    const ahead = length / 2 + 0.4;
    segments([
      [ahead, 0, 0],
      [ahead, height, 0],
      [ahead - TICK, 0, 0],
      [ahead + TICK, 0, 0],
      [ahead - TICK, height, 0],
      [ahead + TICK, height, 0],
    ]);

    this.tag(`${length.toFixed(2)} m`, [0, LIFT, side]);
    this.tag(`${height.toFixed(2)} m`, [ahead, height / 2, 0]);

    this.root.visible = false;
  }

  /** One figure, painted into a canvas and hung as a camera-facing sprite. */
  private tag(text: string, at: [number, number, number]): void {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;

    const context = canvas.getContext('2d')!;
    context.font = '500 30px Geist, "Helvetica Neue", Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';

    // A white plate just wider than the text, so the figure stays legible
    // over the car as well as over the floor.
    const plate = context.measureText(text).width + 26;
    context.fillStyle = '#fff';
    context.fillRect(128 - plate / 2, 10, plate, 44);
    context.fillStyle = '#0b0c0e';
    context.fillText(text, 128, 33);

    const texture = new CanvasTexture(canvas);
    texture.colorSpace = 'srgb' as typeof SRGBColorSpace;

    const material = new SpriteMaterial({ map: texture, transparent: true, depthTest: false });
    this.materials.push({ material, base: 1 });

    const sprite = new Sprite(material);
    sprite.scale.set(0.92, 0.23, 1);
    sprite.position.set(...at);
    sprite.renderOrder = 7;
    this.root.add(sprite);
  }

  /** Fades the whole annotation. Hidden outright below a visible threshold. */
  setOpacity(opacity: number): void {
    this.root.visible = opacity > 0.01;
    for (const { material, base } of this.materials) {
      (material as Material & { opacity: number }).opacity = opacity * base;
    }
  }

  attachTo(parent: Object3D): void {
    parent.add(this.root);
  }
}
