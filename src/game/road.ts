import {
  BoxGeometry,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  CylinderGeometry,
  IcosahedronGeometry,
} from 'three';

import { BEHIND, between, BLOCK, JUNCTION, LOOP, wrapAhead } from './world';

/** Everything the road's fragment shader reads. */
export interface RoadUniforms {
  [uniform: string]: { value: number };
  /** Distance travelled. Scrolls the markings. */
  uOff: { value: number };
  /** How far into the finale we are, 0-1. Fades the whole world in. */
  uO: { value: number };
  /** 0-1. How strongly the police warning is showing. */
  uWarn: { value: number };
  /** Which lane the warning is in. */
  uWarnZ: { value: number };
  /** Seconds, for the warning's pulse and the police lights. */
  uT: { value: number };
}

/** One instanced building. */
interface Block {
  /** Position along the road, before wrapping. */
  u: number;
  z: number;
  /** Footprint and height. */
  w: number;
  d: number;
  h: number;
  /** Decides its colour, window pattern and whether it has a shopfront. */
  seed: number;
}

interface Tree {
  u: number;
  z: number;
  /** Crown size and trunk height, set after the rows are laid out. */
  s: number;
  h: number;
}

/**
 * The city the chase drives through: one painted ground plane, a few hundred
 * instanced boxes for the buildings, and two more instanced meshes for the
 * street trees.
 *
 * Nothing here is a model. The road markings, the pavements, the zebra
 * crossings and the windows are all drawn in shaders from the world
 * position, which is what lets the whole city be three draw calls.
 */
export class Road {
  readonly uniforms: RoadUniforms;

  private readonly blocks: Block[] = [];
  private readonly trees: Tree[] = [];
  private readonly city: InstancedMesh;
  private readonly trunks: InstancedMesh;
  private readonly crowns: InstancedMesh;
  private readonly dummy = new Object3D();

  /** How tall the buildings have grown, 0-1. Driven by the finale's fade. */
  readonly height = { value: 0.3 };

  constructor(parent: Group) {
    this.uniforms = {
      uOff: { value: 0 },
      uO: { value: 0 },
      uWarn: { value: 0 },
      uWarnZ: { value: 0 },
      uT: { value: 0 },
    };

    parent.add(this.createGround());

    this.layOutCity();
    this.city = this.createCity();
    parent.add(this.city);

    const { trunks, crowns } = this.createTrees();
    this.trunks = trunks;
    this.crowns = crowns;
    parent.add(trunks, crowns);
  }

  /**
   * The ground. One very large plane, drawn behind everything, with the
   * whole street painted in the fragment shader from world x and z.
   */
  private createGround(): Mesh {
    const ground = new Mesh(
      new PlaneGeometry(330, 150, 165, 1),
      new ShaderMaterial({
        uniforms: this.uniforms,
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
          uniform float uOff, uO, uWarn, uWarnZ, uT;
          varying vec3 vW;

          void main() {
            float z = vW.z, x = vW.x + uOff, az = abs(z);
            // Screen-space derivatives, so every painted line stays one
            // pixel wide however far down the road it is.
            float aa = fwidth(z) * 1.2, ax = fwidth(x) * 1.2;

            float bx = mod(x, ${BLOCK}.);
            float cross = 1. - smoothstep(${JUNCTION}., ${JUNCTION}. + ax, bx);
            float onRoad = max(1. - smoothstep(6.6, 6.6 + aa, az), cross);
            float pave = 1. - smoothstep(9.6, 9.6 + aa, az);

            vec3 c = vec3(.955, .958, .963);
            c = mix(c, vec3(.985), pave);
            c = mix(c, vec3(.895, .902, .912), onRoad);

            // Lane dashes: on the two inner lines, broken, and never across
            // a junction.
            float dash = step(mod(x, 7.), 3.2) * (1. - cross);
            float lane = ((1. - smoothstep(.07, .07 + aa, abs(az - 3.)))
                        + (1. - smoothstep(.07, .07 + aa, az))) * dash;
            c = mix(c, vec3(1.), lane * step(az, 6.));

            float edge = (1. - smoothstep(.08, .08 + aa, abs(az - 6.25))) * (1. - cross);
            c = mix(c, vec3(.1), edge * .85);

            // A zebra crossing on each side of every junction.
            float zeb = (step(${JUNCTION}. + .8, bx) * step(bx, ${JUNCTION}. + 3.2)
                       + step(${BLOCK}. - 3.2, bx) * step(bx, ${BLOCK}. - .8))
                       * step(az, 6.) * step(mod(z + .4, 1.5), .8);
            c = mix(c, vec3(1.), zeb * .9);

            // The police warning: the lane behind the car pulses red.
            float wl = (1. - smoothstep(1.35, 1.5, abs(z - uWarnZ)))
                     * smoothstep(3., -2., vW.x) * step(-60., vW.x);
            c = mix(c, vec3(.88, .02, 0.), wl * uWarn * (.3 + .25 * sin(uT * 12.)));

            // Fades out sideways and at both ends, so the plane has no edge.
            float a = (1. - smoothstep(48., 74., az))
                    * (1. - smoothstep(110., 190., vW.x))
                    * smoothstep(-110., -60., vW.x);
            gl_FragColor = vec4(c, a * uO);
            #include <colorspace_fragment>
          }
        `,
      }),
    );

    ground.rotation.x = -Math.PI / 2;
    // Pushed ahead of the car, because far more road is wanted in front.
    ground.position.set(55, 0.003, 0);
    ground.renderOrder = -4;
    // Nothing here is ever off screen in a way the test can tell.
    ground.frustumCulled = false;
    return ground;
  }

  /**
   * Two rows of buildings each side, the near row low and shallow and the
   * far row taller, filled block by block with runs of random width so no
   * two frontages line up.
   */
  private layOutCity(): void {
    const rows: [number, number, number][] = [
      // [distance from centre, minimum depth, maximum height]
      [11.2, 12, 20],
      [27, 14, 34],
    ];

    for (let block = 0; block < LOOP / BLOCK; block++) {
      for (const side of [-1, 1]) {
        rows.forEach(([offset, depth, maxHeight], row) => {
          // Both ends held clear of the junction, so the side street stays open.
          let at = block * BLOCK + JUNCTION + 3.4;
          const end = (block + 1) * BLOCK - 3.4;

          while (at < end - 8) {
            const width = Math.min(end - at, between(16, 30));
            const thickness = between(depth, depth + 6);
            this.blocks.push({
              u: at + width / 2,
              z: side * (offset + thickness / 2),
              // A gap between frontages, so they read as separate buildings.
              w: width - 1.6,
              d: thickness,
              h: between(row ? 14 : 7, maxHeight),
              seed: Math.random(),
            });
            at += width;
          }
        });
      }
    }
  }

  /**
   * Every building in one instanced mesh. The façades -- brick, windows,
   * lit windows, shopfronts, the occasional red sign -- are all generated in
   * the fragment shader from the instance's seed, so a few hundred buildings
   * cost one draw call and no textures.
   */
  private createCity(): InstancedMesh {
    const geometry = new BoxGeometry(1, 1, 1);
    // Origin at the base, so scaling grows them up out of the ground.
    geometry.translate(0, 0.5, 0);
    geometry.setAttribute(
      'aSeed',
      new InstancedBufferAttribute(new Float32Array(this.blocks.map((b) => b.seed)), 1),
    );

    const mesh = new InstancedMesh(
      geometry,
      new ShaderMaterial({
        uniforms: { uO: this.uniforms.uO, uH: this.height },
        vertexShader: /* glsl */ `
          uniform float uO, uH;
          attribute float aSeed;
          varying vec3 vP;
          varying vec3 vN;
          varying float vS;
          varying float vX;
          void main() {
            // The instance's own scale, recovered from its matrix, so the
            // façade pattern is in metres rather than in box units.
            vec3 sc = vec3(length(instanceMatrix[0].xyz),
                           length(instanceMatrix[1].xyz),
                           length(instanceMatrix[2].xyz));
            vP = position * sc;
            vN = normal;
            vS = aSeed;
            vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.);
            // The city grows up out of the ground as the finale arrives.
            w.y *= uO * uO * uH;
            vX = w.x;
            gl_Position = projectionMatrix * viewMatrix * w;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vP;
          varying vec3 vN;
          varying float vS;
          varying float vX;

          float h21(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }

          void main() {
            // One building in ten is a dark one.
            float dark = step(.9, vS);
            float top = step(.5, vN.y), sx = step(.5, abs(vN.x));
            // Flat shading by face, since these never move relative to the sun.
            float sh = top > .5 ? 1. : (sx > .5 ? .80 : .90);
            vec3 base = mix(vec3(mix(.9, .985, fract(vS * 7.3))), vec3(.13, .135, .15), dark) * sh;

            // Windows on a 2.4 x 3.1 m grid, above the ground floor.
            vec2 uv = vec2(sx > .5 ? vP.z : vP.x, vP.y);
            vec2 cell = vec2(2.4, 3.1), id = floor(uv / cell), f = fract(uv / cell);
            float win = step(.2, f.x) * step(f.x, .8) * step(.28, f.y) * step(f.y, .78)
                      * (1. - top) * step(3.2, vP.y);
            float lit = step(.82, h21(id + vS * 91.));
            vec3 wc = mix(mix(vec3(.60, .64, .70), vec3(.34, .37, .42), dark),
                          mix(vec3(.80, .84, .9), vec3(.95, .93, .86), dark), lit);
            vec3 c = mix(base, wc * sh, win);

            // A dark glazed shopfront at street level on some of them.
            float shop = (1. - top) * step(vP.y, 2.9) * step(.5, vS) * (1. - dark);
            c = mix(c, vec3(.2, .21, .23), shop * .85);
            // And a red sign band above it on a few.
            c = mix(c, vec3(.88, .02, 0.),
                    (1. - top) * step(2.9, vP.y) * step(vP.y, 3.2) * step(.72, vS) * step(vS, .8));

            // Washed out to white at both ends of the street, so the city
            // has no visible edge.
            c = mix(c, vec3(1.), smoothstep(80., 185., vX) + smoothstep(-40., -75., vX));
            gl_FragColor = vec4(c, 1.);
            #include <colorspace_fragment>
          }
        `,
      }),
      this.blocks.length,
    );

    mesh.frustumCulled = false;
    return mesh;
  }

  /** Street trees, staggered along both pavements. */
  private createTrees(): { trunks: InstancedMesh; crowns: InstancedMesh } {
    for (let at = JUNCTION + 9; at < LOOP; at += 13) {
      // Never in a junction's mouth.
      if (at % BLOCK < JUNCTION + 6 || at % BLOCK > BLOCK - 5) continue;
      this.trees.push({ u: at, z: -8.1, s: 0, h: 0 }, { u: at + 6.5, z: 8.1, s: 0, h: 0 });
    }
    for (const tree of this.trees) {
      tree.s = between(0.75, 1.05);
      tree.h = between(2, 2.6);
    }

    const trunks = new InstancedMesh(
      new CylinderGeometry(0.09, 0.12, 1, 6),
      new MeshStandardMaterial({ color: new Color('#4a4d52'), roughness: 0.9, metalness: 0.08 }),
      this.trees.length,
    );
    const crowns = new InstancedMesh(
      new IcosahedronGeometry(1, 1),
      new MeshStandardMaterial({
        color: new Color('#a9b8ad'),
        roughness: 1,
        metalness: 0.08,
        flatShading: true,
      }),
      this.trees.length,
    );
    trunks.frustumCulled = false;
    crowns.frustumCulled = false;
    return { trunks, crowns };
  }

  /**
   * Slides the whole city to match the distance travelled, and scales it by
   * how far into the finale we are, so it rises out of the floor rather than
   * appearing.
   */
  layout(travelled: number, grown: number): void {
    const dummy = this.dummy;

    this.blocks.forEach((block, i) => {
      dummy.position.set(wrapAhead(block.u, travelled), 0, block.z);
      dummy.scale.set(block.w, block.h, block.d);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      this.city.setMatrixAt(i, dummy.matrix);
    });
    this.city.instanceMatrix.needsUpdate = true;

    // Squared, so the trees stay small until the finale is well under way
    // and then shoot up. The epsilon keeps the matrix invertible at zero.
    const grow = grown * grown;
    this.trees.forEach((tree, i) => {
      const x = wrapAhead(tree.u, travelled);

      dummy.position.set(x, (tree.h / 2) * grow, tree.z);
      dummy.scale.set(1, tree.h * grow + 0.001, 1);
      dummy.updateMatrix();
      this.trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, (tree.h + tree.s * 0.6) * grow, tree.z);
      dummy.scale.setScalar(tree.s * grow + 0.001);
      dummy.updateMatrix();
      this.crowns.setMatrixAt(i, dummy.matrix);
    });
    this.trunks.instanceMatrix.needsUpdate = true;
    this.crowns.instanceMatrix.needsUpdate = true;
  }
}

export { BEHIND };
