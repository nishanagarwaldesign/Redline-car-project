/**
 * Compresses the original CarConcept.glb into the model the site loads.
 *
 *   node scripts/compress-model.mjs            strip textures (default)
 *   node scripts/compress-model.mjs --textures keep the KTX2 textures
 *
 * The live site has no textures: the bundled GLTFLoader never registers a
 * KTX2Loader, so every KHR_texture_basisu image silently fails and the car
 * renders as flat clay. Stripping them is therefore what "matches today",
 * and it is also what makes the file small. The --textures flag keeps the
 * original KTX2 images for anyone who wants the baked detail back; using it
 * also means registering a KTX2Loader in src/car/load-model.ts.
 */
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = resolve(root, 'reference/redline-source/model/CarConcept.glb');
const TARGET = resolve(root, 'public/model/car.glb');

const keepTextures = process.argv.includes('--textures');

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

async function main() {
  await MeshoptEncoder.ready;

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const document = await io.read(SOURCE);
  const root = document.getRoot();

  if (!keepTextures) {
    // Clear every texture slot before disposing the textures themselves, so
    // prune() can see that the images are genuinely unreferenced. Material
    // extensions (clearcoat, transmission, iridescence) carry their own slots.
    for (const material of root.listMaterials()) {
      material
        .setBaseColorTexture(null)
        .setNormalTexture(null)
        .setOcclusionTexture(null)
        .setEmissiveTexture(null)
        .setMetallicRoughnessTexture(null);

      for (const extension of material.listExtensions()) {
        for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(extension))) {
          if (/^set[A-Za-z]*Texture$/.test(key)) extension[key](null);
        }
      }
    }

    for (const texture of root.listTextures()) texture.dispose();

    // With no images left, KHR_texture_basisu is a dead requirement. Dropping
    // it means the runtime loader needs no KTX2Loader at all.
    for (const extension of document.getRoot().listExtensionsUsed()) {
      if (extension.extensionName === 'KHR_texture_basisu') extension.dispose();
    }
  }

  await document.transform(dedup(), prune({ keepAttributes: false }));

  // Meshopt in QUANTIZE mode: the geometry is re-encoded but vertex positions
  // keep enough precision that the measured dimensions on the facts strip do
  // not shift. The runtime decoder is three's meshopt_decoder.module.js.
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  mkdirSync(dirname(TARGET), { recursive: true });
  await io.write(TARGET, document);

  const before = statSync(SOURCE).size;
  const after = statSync(TARGET).size;
  console.log(`model  ${mb(before)} -> ${mb(after)}  (${Math.round((1 - after / before) * 100)}% smaller)`);
  console.log(`textures ${keepTextures ? 'kept (KTX2)' : 'stripped'}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
