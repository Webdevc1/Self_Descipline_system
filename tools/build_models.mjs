// Builds judge_ready.glb and hammer_ready.glb from the Tripo exports.
// Usage: node tools/build_models.mjs <tripo judge.glb> <tripo hammer.glb> <out-dir>, then tools/optimize_models.mjs
// - strips Tripo's malformed VEC3 tangents (they render the model black in three.js)
// - Judge: Head group + JawPivot (hinge near the ear) + MouthCavity + glowing eye materials + EyeL/EyeR anchors
// - Hammer: single root with a Grip anchor
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup } from '@gltf-transform/functions';
import sharp from 'sharp';

const [,, judgeIn, hammerIn, outDir] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const JAW_PARTS = ['52', '41', '63', '48', '64', '74', '21'].map(n => 'tripo_part_' + n);
const EYE_PARTS = { tripo_part_44: 'EyeGlowL', tripo_part_42: 'EyeGlowR' };
const HINGE = [0, 0.66, 0.03];             // near the ear, just above the mouth line
const EYE_L = [-0.07, 0.749, 0.196];
const EYE_R = [0.07, 0.751, 0.198];

function stripTangents(doc) {
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const t = prim.getAttribute('TANGENT');
      if (t) prim.setAttribute('TANGENT', null);
    }
  // drop unused/unsupported extensions so every viewer loads it cleanly
  for (const ext of doc.getRoot().listExtensionsUsed())
    if (['KHR_materials_volume', 'FB_ngon_encoding'].includes(ext.extensionName)) ext.dispose();
}

// emissive map = only the hot red/orange pixels of the base color (the painted irises)
async function irisMask(tex) {
  const img = sharp(Buffer.from(tex.getImage()));
  const { data, info } = await img.raw().ensureAlpha().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 3);
  let hot = 0;
  for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const k = Math.max(0, Math.min(1, ((r - Math.max(g, b)) - 50) / 70)); // soft threshold on "redness"
    if (k > 0) hot++;
    out[j] = r * k; out[j + 1] = g * k; out[j + 2] = b * k;
  }
  const png = await sharp(out, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer();
  return { png, hotFrac: hot / (info.width * info.height) };
}

function ellipsoid(doc, buffer, name, c, r, mat) {
  const seg = 24, ring = 16, pos = [], nor = [], idx = [];
  for (let i = 0; i <= ring; i++) {
    const v = i / ring, th = v * Math.PI;
    for (let j = 0; j <= seg; j++) {
      const u = j / seg, ph = u * Math.PI * 2;
      const nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
      pos.push(c[0] + r[0] * nx, c[1] + r[1] * ny, c[2] + r[2] * nz);
      const n = [nx / r[0], ny / r[1], nz / r[2]], l = Math.hypot(...n);
      nor.push(n[0] / l, n[1] / l, n[2] / l);
    }
  }
  for (let i = 0; i < ring; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buffer))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(nor)).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(idx)).setBuffer(buffer))
    .setMaterial(mat);
  return doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim));
}

// ---------------- Judge ----------------
{
  const doc = await io.read(judgeIn);
  stripTangents(doc);
  const root = doc.getRoot();
  const scene = root.getDefaultScene() || root.listScenes()[0];
  const buffer = root.listBuffers()[0];
  const oldRoot = scene.listChildren()[0];
  const parts = oldRoot.listChildren();

  const judge = doc.createNode('Judge');
  const head = doc.createNode('Head');
  const jaw = doc.createNode('JawPivot').setTranslation(HINGE);
  judge.addChild(head).addChild(jaw);

  let jawCount = 0;
  for (const n of parts) {
    oldRoot.removeChild(n);
    if (JAW_PARTS.includes(n.getName())) {
      n.setTranslation([-HINGE[0], -HINGE[1], -HINGE[2]]);
      jaw.addChild(n); jawCount++;
    } else head.addChild(n);
    const eyeName = EYE_PARTS[n.getName()];
    if (eyeName) {
      const mat = n.getMesh().listPrimitives()[0].getMaterial();
      const base = mat.getBaseColorTexture();
      const { png, hotFrac } = await irisMask(base);
      const em = doc.createTexture(eyeName + '_emissive').setImage(new Uint8Array(png)).setMimeType('image/png');
      mat.setName(eyeName).setEmissiveTexture(em).setEmissiveFactor([1, 1, 1]);
      const info = mat.getBaseColorTextureInfo();
      mat.getEmissiveTextureInfo().setTexCoord(info.getTexCoord());
      console.log(eyeName, 'iris pixels', (hotFrac * 100).toFixed(1) + '%');
    }
  }
  if (jawCount !== JAW_PARTS.length) throw new Error('jaw parts found: ' + jawCount);

  // dark mouth interior, sits behind the lips so it only shows when the jaw opens
  const mouthMat = doc.createMaterial('MouthGlow')
    .setBaseColorFactor([0.015, 0.004, 0.006, 1]).setRoughnessFactor(1).setMetallicFactor(0)
    .setEmissiveFactor([0.5, 0.06, 0.0]);
  head.addChild(ellipsoid(doc, buffer, 'MouthCavity', [0, 0.617, 0.158], [0.06, 0.032, 0.034], mouthMat));

  judge.addChild(doc.createNode('EyeL').setTranslation(EYE_L));
  judge.addChild(doc.createNode('EyeR').setTranslation(EYE_R));
  judge.setExtras({ hinge: HINGE, jawOpenMaxRad: 0.2, note: 'JawPivot.rotation.x > 0 opens the mouth' });

  scene.removeChild(oldRoot); oldRoot.dispose();
  scene.addChild(judge);
  await doc.transform(prune({keepLeaves:true}), dedup());
  await io.write(`${outDir}/judge_ready.glb`, doc);
  console.log('judge written');
}

// ---------------- Hammer ----------------
{
  const doc = await io.read(hammerIn);
  stripTangents(doc);
  const root = doc.getRoot();
  const scene = root.listScenes()[0];
  const oldRoot = scene.listChildren()[0];
  const hammer = doc.createNode('Hammer');
  for (const n of oldRoot.listChildren()) { oldRoot.removeChild(n); hammer.addChild(n); }
  hammer.addChild(doc.createNode('Grip').setTranslation([0, 0.14, 0]));
  scene.removeChild(oldRoot); oldRoot.dispose();
  scene.addChild(hammer);
  await doc.transform(prune({keepLeaves:true}), dedup());
  await io.write(`${outDir}/hammer_ready.glb`, doc);
  console.log('hammer written');
}
