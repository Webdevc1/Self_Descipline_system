// Shrinks judge_ready.glb / hammer_ready.glb for the web and packs each one as models/<name>_web.js (base64),
// so index.html can load them even when opened straight from disk.
// Usage: node tools/optimize_models.mjs <judge_ready.glb> <hammer_ready.glb> <models-dir>
// Needs: npm i @gltf-transform/core@4.1.1 @gltf-transform/extensions@4.1.1 @gltf-transform/functions@4.1.1 sharp
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress, prune, dedup, quantize } from '@gltf-transform/functions';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
const [,, judgeIn, hammerIn, outDir] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const [name, src] of [['judge', judgeIn], ['hammer', hammerIn]]) {
  const doc = await io.read(src);
  await doc.transform(dedup(), prune({ keepLeaves: true }),   // keepLeaves: the empty anchor nodes (EyeL, EyeR, Grip) must survive
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /^(baseColor|emissive)/, resize: [1024, 1024], quality: 82 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /^normal/, resize: [512, 512], quality: 85 }),
    quantize());
  const glb = Buffer.from(await io.writeBinary(doc));
  const js = `/* ${name}_web.glb packed as base64 so it also loads when index.html is opened straight from disk */\n` +
    `window.ABYSS_MODELS=window.ABYSS_MODELS||{};window.ABYSS_MODELS[${JSON.stringify(name)}]="${glb.toString('base64')}";\n`;
  fs.writeFileSync(path.join(outDir, `${name}_web.js`), js);
  console.log(name, (glb.length / 1e6).toFixed(2) + ' MB glb,', (js.length / 1e6).toFixed(2) + ' MB js');
}
