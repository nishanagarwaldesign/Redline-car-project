import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  type WebGLRenderer,
} from 'three';

/**
 * The giant word behind the car is not DOM text: it is drawn into a canvas in
 * Michroma and mapped onto two planes parented to the camera, so it sits in
 * the 3D scene, picks up the camera's field of view, and can slide behind the
 * car as the page scrolls. Two planes rather than one so a chapter change can
 * cross-fade between the outgoing and incoming words.
 */

/** Canvas size the type is laid out in, before the device-pixel multiplier. */
const LAYOUT_WIDTH = 1536;
const LAYOUT_HEIGHT = 420;
const SUPERSAMPLE = 2.5;

/** Widest the type may be before it is stepped down a size. */
const MAX_TEXT_WIDTH = 1480;
const START_SIZE = 300;
const MIN_SIZE = 60;

const PLANE_ASPECT = LAYOUT_HEIGHT / LAYOUT_WIDTH;

export class Wordmark {
  readonly planes: [Mesh<PlaneGeometry, MeshBasicMaterial>, Mesh<PlaneGeometry, MeshBasicMaterial>];

  private readonly cache = new Map<string, CanvasTexture>();
  private readonly recent: string[] = [];
  private fontReady = false;
  private blank: CanvasTexture | null = null;

  constructor(
    private readonly renderer: WebGLRenderer,
    camera: PerspectiveCamera,
  ) {
    this.planes = [this.createPlane(camera), this.createPlane(camera)];

    // Until Michroma is actually available the canvas would fall back to a
    // different face and bake the wrong letterforms into the texture, so
    // nothing is drawn until the font resolves either way.
    const ready = () => {
      this.fontReady = true;
    };
    document.fonts.load('400 100px Michroma').then(ready, ready);

    // Once every face on the page has settled, drop the cache so any texture
    // baked during the fallback window is redrawn properly.
    document.fonts?.ready.then(() => this.clear());
  }

  private createPlane(camera: PerspectiveCamera): Mesh<PlaneGeometry, MeshBasicMaterial> {
    const mesh = new Mesh(
      new PlaneGeometry(1, PLANE_ASPECT),
      new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }),
    );
    // Behind everything, and never a pick target.
    mesh.renderOrder = -5;
    mesh.raycast = () => {};
    camera.add(mesh);
    return mesh;
  }

  /** The texture for a word, drawing it if it is not already cached. */
  texture(text: string): CanvasTexture {
    const cached = this.cache.get(text);
    if (cached) return cached;
    if (!this.fontReady) return this.blankTexture();

    const texture = this.draw(text);
    this.cache.set(text, texture);
    this.recent.push(text);
    this.evict();
    return texture;
  }

  private blankTexture(): CanvasTexture {
    if (!this.blank) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 4;
      this.blank = new CanvasTexture(canvas);
    }
    return this.blank;
  }

  private draw(text: string): CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = LAYOUT_WIDTH * SUPERSAMPLE;
    canvas.height = LAYOUT_HEIGHT * SUPERSAMPLE;

    const context = canvas.getContext('2d')!;
    context.scale(SUPERSAMPLE, SUPERSAMPLE);
    context.fillStyle = context.strokeStyle = '#e1e4e8';
    context.lineJoin = 'miter';
    context.miterLimit = 8;
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';

    const word = text.toUpperCase();
    let size = START_SIZE;
    const setFont = () => {
      context.font = `400 ${size}px Michroma, Geist, sans-serif`;
      if ('letterSpacing' in context) context.letterSpacing = `${-size * 0.02}px`;
    };

    setFont();
    while (context.measureText(word).width + size * 0.05 > MAX_TEXT_WIDTH && size > MIN_SIZE) {
      size -= 4;
      setFont();
    }

    // Stroke then fill, so the letters keep a hairline edge at small sizes
    // instead of thinning out.
    const baseline = 210 + size * 0.36;
    context.lineWidth = size * 0.045;
    context.strokeText(word, LAYOUT_WIDTH / 2, baseline);
    context.fillText(word, LAYOUT_WIDTH / 2, baseline);

    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    return texture;
  }

  /** Keeps at most four words alive, never freeing one currently on screen. */
  private evict(): void {
    while (this.recent.length > 4) {
      const oldest = this.recent.shift()!;
      const texture = this.cache.get(oldest);
      const onScreen = this.planes.some((plane) => plane.material.map === texture);

      if (texture && !onScreen) {
        texture.dispose();
        this.cache.delete(oldest);
      } else {
        this.recent.push(oldest);
        break;
      }
    }
  }

  private clear(): void {
    for (const texture of this.cache.values()) texture.dispose();
    this.cache.clear();
    this.recent.length = 0;
  }
}
