import { NeutralToneMapping, PCFSoftShadowMap, SRGBColorSpace, WebGLRenderer } from 'three';

/**
 * Device pixel ratio is capped so a 3x phone screen does not ask the GPU for
 * nine times the work. The original capped at 1.75; 2 is sharper on modern
 * phones and still bounded.
 */
const MAX_PIXEL_RATIO = 2;

export function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });

  renderer.setPixelRatio(Math.min(MAX_PIXEL_RATIO, devicePixelRatio));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  // Shadows are re-rendered only when the lighting actually changes, which is
  // a handful of times across the whole page rather than every frame.
  renderer.shadowMap.autoUpdate = false;

  // The page draws two passes per frame (mirrored floor, then the car), so
  // clearing is done by hand at the top of the frame.
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);

  return renderer;
}
