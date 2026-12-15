import {
  BackSide,
  Color,
  Mesh,
  MeshPhysicalMaterial,
  ShaderMaterial,
  type Material,
  type MeshStandardMaterial,
} from 'three';

import { palette } from './palette';
import type { PartGroup } from './part-map';

/** The tint a mesh was given, so later beats can recolour it in place. */
export type Tint = 'clay' | 'trim' | 'accent' | undefined;

/** Lamp materials the site can switch on. */
export type LightName = 'Headlight' | 'Brakelight' | 'Signallight';

/**
 * The fresnel shell used by x-ray mode. A copy of the mesh's geometry drawn
 * on its back faces, lit only where the surface turns away from the camera,
 * so the body reads as a glowing wireframe outline. `uAmt` is zero until
 * x-ray fades in.
 */
export function createEdgeMaterial(color: Color): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uColor: { value: color }, uAmt: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        vN = normalize(normalMatrix * normal);
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAmt;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float f = 1. - abs(dot(normalize(vN), normalize(vV)));
        f = pow(f, 2.2);
        gl_FragColor = vec4(uColor, f * uAmt);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: BackSide,
  });
}

/**
 * Replaces the model's own material with the site's clay palette.
 *
 * The imported model ships with 29 textured PBR materials. The site shows
 * none of them: every surface is retinted flat so the shape reads as a
 * design study rather than a product shot. Glass is swapped outright for a
 * clearcoat material, because the original uses KHR_materials_transmission,
 * which is expensive and renders nearly invisible against a white floor.
 */
export function tintMaterial(source: Material): { material: Material; tint: Tint } {
  const name = source.name || '';

  if (name === 'Glass') {
    return {
      material: new MeshPhysicalMaterial({
        color: palette.glass,
        roughness: 0.04,
        metalness: 0,
        clearcoat: 1,
        transparent: true,
        opacity: 0.72,
        name: 'Glass',
      }),
      tint: undefined,
    };
  }

  const material = source.clone() as MeshStandardMaterial;

  if (/^Paint/.test(name)) {
    material.color.copy(palette.clay);
    material.metalness = 0.78;
    material.roughness = 0.3;
    return { material, tint: 'clay' };
  }

  if (/^Interior 3/.test(name)) {
    material.color.copy(palette.trim);
    return { material, tint: 'trim' };
  }

  if (name === 'Brake') {
    material.color.copy(palette.accent);
    return { material, tint: 'accent' };
  }

  return { material, tint: undefined };
}

/** The glossary key used when a part is picked or labelled. */
export function pickName(mesh: Mesh, group: PartGroup, materialName: string): string {
  if (/Headlights/.test(mesh.name)) return 'headlamps';
  if (/Taillights/.test(mesh.name)) return 'taillamps';
  if (/Mirror/.test(mesh.name)) return 'mirror';
  if (/Window|Rearwindow|Windshield/.test(mesh.name)) return 'glass';

  if (group === 'wheels') {
    if (/BrakeDisc/.test(mesh.name)) return 'disc';
    if (/BrakePad/.test(mesh.name)) return 'caliper';
    if (/Tire|Tyre/i.test(materialName + mesh.name)) return 'tyre';
    return 'rim';
  }

  if (group === 'interior') {
    if (/Seat/.test(mesh.name)) return 'seatF';
    if (/Dash/.test(mesh.name)) return 'dashboard';
    if (/Steering/.test(mesh.name)) return 'steering';
    if (/Pedal/.test(mesh.name)) return 'pedals';
    return 'interior';
  }

  return group;
}

/** Lamp materials that the site can brighten. */
export function lampName(materialName: string): LightName | null {
  return /^(Headlight|Brakelight|Signallight)$/.test(materialName)
    ? (materialName as LightName)
    : null;
}
