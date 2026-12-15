import {
  CanvasTexture,
  Color,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
} from 'three';

export interface Ground {
  /**
   * The grid floor lives in its own scene so it can be drawn as a separate
   * pass underneath the car, with the depth buffer cleared in between.
   */
  readonly floorScene: Scene;
  /** Grid offset, brightness and ink, driven by the drive and x-ray beats. */
  readonly uniforms: GroundUniforms;
  /** Invisible plane that catches the key light's shadow. */
  readonly shadowCatcher: Mesh<PlaneGeometry, ShadowMaterial>;
  /** Soft blob directly under the car, so it never looks like it floats. */
  readonly contact: Mesh<PlaneGeometry, MeshBasicMaterial>;
}

interface GroundUniforms {
  [uniform: string]: { value: unknown };
  uGlow: { value: Color };
  uBg: { value: Color };
  uA: { value: number };
  /** Scrolls the grid along X to sell forward motion without moving the car. */
  uOff: { value: number };
  uInk: { value: Color };
  uGrid: { value: number };
}

export function createGround(scene: Scene): Ground {
  const uniforms: GroundUniforms = {
    uGlow: { value: new Color('#040405') },
    uBg: { value: new Color('#040405') },
    uA: { value: 0.88 },
    uOff: { value: 0 },
    uInk: { value: new Color('#0b0c0e') },
    uGrid: { value: 0.07 },
  };

  const floorScene = new Scene();
  const floor = new Mesh(new PlaneGeometry(60, 60), createFloorMaterial(uniforms));
  floor.rotation.x = -Math.PI / 2;
  floorScene.add(floor);

  // The shadow lands on its own plane in the main scene rather than on the
  // grid, so the grid's alpha fade at the horizon does not fade the shadow.
  const shadowMaterial = new ShadowMaterial({ opacity: 0.2 });
  shadowMaterial.depthWrite = false;
  const shadowCatcher = new Mesh(new PlaneGeometry(60, 60), shadowMaterial);
  shadowCatcher.rotation.x = -Math.PI / 2;
  shadowCatcher.receiveShadow = true;
  scene.add(shadowCatcher);

  const contact = createContactShadow();
  scene.add(contact);

  return { floorScene, uniforms, shadowCatcher, contact };
}

/**
 * The floor is a single plane with everything painted in the fragment shader:
 * a radial pool of light under the car fading to the page background, and two
 * grids (1 m and 25 cm) drawn with screen-space derivatives so the lines stay
 * one pixel wide however far away they are.
 */
function createFloorMaterial(uniforms: GroundUniforms): ShaderMaterial {
  return new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uGlow;
      uniform vec3 uBg;
      uniform float uA;
      uniform float uOff;
      uniform vec3 uInk;
      uniform float uGrid;
      varying vec3 vW;

      float grid(vec2 p, float s, float w) {
        vec2 g = abs(fract(p / s - .5) - .5) * s;
        vec2 f = fwidth(p) * w;
        vec2 l = 1. - smoothstep(vec2(0.), f, g);
        return max(l.x, l.y);
      }

      void main() {
        // Squashed along X so the pool of light reads as an ellipse under a
        // car that is longer than it is wide.
        float d = length(vW.xz * vec2(.7, 1.));
        vec3 c = mix(uGlow, uBg, smoothstep(0., 8., d));

        vec2 p = vec2(vW.x + uOff, vW.z);
        float g = grid(p, 1., 1.2) * .6 + grid(p, .25, .9) * .25;
        c = mix(c, uInk, g * uGrid * (1. - smoothstep(2., 9., d)));

        gl_FragColor = vec4(c, uA * (1. - smoothstep(9., 14., d)));
        #include <colorspace_fragment>
      }
    `,
  });
}

/** A radial gradient painted once into a 128px canvas and laid flat. */
function createContactShadow(): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;

  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(0,0,0,.6)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);

  const mesh = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  // Just clear of the floor, to stay out of the depth fight with it.
  mesh.position.y = 0.002;
  return mesh;
}

/**
 * Sizes the soft blob under the car.
 *
 * `nominalWidth` is the car's design width (2.28 m), not the 2.22 m measured
 * off the body panels for the facts strip. The blob stays at the world
 * origin rather than following the car's hero offset, which is why in the
 * hero it sits ahead of the car, under the spot the car moves to.
 */
export function sizeContactShadow(ground: Ground, length: number, nominalWidth: number): void {
  ground.contact.scale.set(length * 1.2, nominalWidth * 1.5, 1);
}

/**
 * Where the boot sequence leaves the floor: both colours fully up to white,
 * so what remains visible is the grid and the shadow. The dark garage floor
 * is the same shader with uGlow and uBg ramped down.
 */
export function applyLitGround(ground: Ground): void {
  ground.uniforms.uGlow.value = new Color('#ffffff');
  ground.uniforms.uBg.value = new Color('#ffffff');
  // 0.2, not the 0.16 the theme pass sets: the boot sequence writes this
  // one last time as the lights reach full and then stops touching it.
  ground.shadowCatcher.material.opacity = 0.2;
  ground.contact.material.opacity = 0.4;
}
