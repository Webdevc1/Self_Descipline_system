// Real armor sets from Tripo: models/warden_<tier>.glb, Mixamo-style skeleton, A-pose.
// Loads with a small cache, relaxes the A-pose into a standing pose, and animates
// breathing, glances and a victory pose directly on the bones until real clips exist.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const cache = new Map();   // tier -> Promise<gltf>
const lru = [];
const KEEP = 4;

export function loadArmor(tier) {
  if (!cache.has(tier)) cache.set(tier, new Promise((res, rej) => loader.load(`./models/warden_${tier}.glb`, res, undefined, rej)));
  const i = lru.indexOf(tier); if (i >= 0) lru.splice(i, 1); lru.push(tier);
  return cache.get(tier);
}

// Free GPU memory for sets not seen recently (never the one on screen).
export function evictArmor(onScreen) {
  while (lru.length > KEEP) {
    const idx = lru.findIndex(t => t !== onScreen); if (idx < 0) break;
    const [t] = lru.splice(idx, 1), p = cache.get(t); cache.delete(t);
    p.then(g => { g.scene.removeFromParent(); g.scene.traverse(o => {
      if (!o.isMesh) return; o.geometry.dispose();
      for (const m of [].concat(o.material)) { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); }
    }); }).catch(() => {});
  }
}

const NAMES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand'];
const AXIS = { X: new THREE.Vector3(1, 0, 0), Y: new THREE.Vector3(0, 1, 0), Z: new THREE.Vector3(0, 0, 1) };

// Point a bone so the line to its child runs along `dir` (model space).
function aim(b, child, dir) {
  const p = new THREE.Vector3(), c = new THREE.Vector3(), bw = new THREE.Quaternion(), pw = new THREE.Quaternion();
  b.updateWorldMatrix(true, true); b.getWorldPosition(p); child.getWorldPosition(c);
  const q = new THREE.Quaternion().setFromUnitVectors(c.sub(p).normalize(), dir.clone().normalize());
  b.getWorldQuaternion(bw); b.parent.getWorldQuaternion(pw);
  b.quaternion.copy(pw.invert().multiply(q.multiply(bw))); b.updateWorldMatrix(false, true);
}

// Build (once per loaded file) the rest data the animation needs.
export function prepareArmor(gltf, envMap) {
  if (gltf.userData.rig) return gltf.userData.rig;
  const root = gltf.scene;
  root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.setScalar(1); root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), s = 1.8 / (box.max.y - box.min.y);
  root.scale.setScalar(s); root.updateMatrixWorld(true);
  root.position.y -= new THREE.Box3().setFromObject(root).min.y; root.updateMatrixWorld(true);

  const glow = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.frustumCulled = false;
    for (const m of [].concat(o.material)) {
      m.envMap = envMap; m.envMapIntensity = .9;
      if (m.emissiveMap) { m.emissive.set(0xffffff); m.emissiveIntensity = 2; glow.push(m); }
    }
  });

  const bones = {};
  for (const n of NAMES) bones[n] = root.getObjectByName('mixamorig' + n);
  const ok = NAMES.every(n => bones[n]);

  // bind pose of every skeleton bone, in model space, for playing clips made on another set
  const all = {}, order = [], parentOf = {}, restQ = {}, restLocal = {};
  if (bones.Hips) bones.Hips.traverse(o => { if (/^mixamorig/.test(o.name)) { const n = o.name.slice(9); all[n] = o; order.push(n); } });
  for (const n of order) {
    const o = all[n]; restQ[n] = o.getWorldQuaternion(new THREE.Quaternion()); restLocal[n] = o.quaternion.clone();
    if (/^mixamorig/.test(o.parent.name)) parentOf[n] = o.parent.name.slice(9);
  }
  const hips = bones.Hips;
  const bind = hips ? { all, order, parentOf, restQ, restLocal, hipsParentQ: hips.parent.getWorldQuaternion(new THREE.Quaternion()),
    hipsParentInv: hips.parent.matrixWorld.clone().invert(), hipsRest: hips.getWorldPosition(new THREE.Vector3()) } : null;
  if (ok) {
    // A-pose -> relaxed: upper arms ~70 degrees down, elbows slightly bent forward
    aim(bones.LeftArm, bones.LeftForeArm, new THREE.Vector3(.34, -.94, .02));
    aim(bones.RightArm, bones.RightForeArm, new THREE.Vector3(-.34, -.94, .02));
    aim(bones.LeftForeArm, bones.LeftHand, new THREE.Vector3(.2, -.93, .3));
    aim(bones.RightForeArm, bones.RightHand, new THREE.Vector3(-.2, -.93, .3));
  }
  const base = {}, pw = {};
  for (const n of NAMES) if (bones[n]) {
    base[n] = bones[n].quaternion.clone();
    pw[n] = bones[n].parent.getWorldQuaternion(new THREE.Quaternion());
  }
  gltf.userData.rig = { root, bones, base, pw, glow, ok, bind };
  return gltf.userData.rig;
}

const tq = new THREE.Quaternion(), dq = new THREE.Quaternion(), iq = new THREE.Quaternion();
// Rotate a bone about a model-space axis, relative to its relaxed pose.
function turn(R, n, axis, angle) {
  if (!R.bones[n]) return;
  const pw = R.pw[n]; tq.setFromAxisAngle(axis, angle);
  dq.copy(iq.copy(pw).invert()).multiply(tq).multiply(pw);
  R.bones[n].quaternion.premultiply(dq);
}

// head: how far this set's head may turn (1 = free, Scrapdiver's helmet is bolted to the collar)
export function animateArmor(R, t, flex, head = 1) {
  if (!R.ok) return;
  for (const n in R.base) R.bones[n].quaternion.copy(R.base[n]);
  const b = Math.sin(t * 1.7), w = Math.sin(t * .55), f = flex > 0 ? Math.sin((1 - flex) * Math.PI) : 0;
  const glance = Math.sin(t * .23) * Math.sin(t * .11 + 1);
  turn(R, 'Hips', AXIS.Z, .025 * w);
  turn(R, 'Spine', AXIS.Z, -.03 * w);
  turn(R, 'Spine1', AXIS.X, -.02 * b - .12 * f);
  turn(R, 'Spine2', AXIS.X, -.015 * b);
  turn(R, 'Head', AXIS.Y, .5 * glance * head);
  turn(R, 'Head', AXIS.X, .05 * Math.sin(t * .4) * head - .2 * f);
  turn(R, 'LeftArm', AXIS.Z, .03 * b + 2.05 * f);
  turn(R, 'RightArm', AXIS.Z, -.03 * b - 2.05 * f);
  turn(R, 'LeftForeArm', AXIS.Z, .55 * f);
  turn(R, 'RightForeArm', AXIS.Z, -.55 * f);
  const pulse = 1.6 + .7 * Math.sin(t * 2.3) + 3 * f;
  R.glow.forEach(m => { m.emissiveIntensity = pulse; });
}

// ---------- clips (made once on the Scrapdiver in Tripo, played on every set) ----------
let animSrc = null;
export function loadAnims() {
  if (!animSrc) animSrc = new Promise(res => loader.load('./models/anims.glb', g => res(buildSource(g)), undefined, () => res(null)));
  return animSrc;
}
function buildSource(g) {
  const scene = g.scene; scene.updateMatrixWorld(true);
  const all = {}, order = [], parentOf = {};
  scene.traverse(o => { if (/^mixamorig/.test(o.name) && !all[o.name.slice(9)]) { const n = o.name.slice(9); all[n] = o; order.push(n); } });
  const hips = all.Hips; if (!hips) return null;
  const restInv = {};
  for (const n of order) { restInv[n] = all[n].getWorldQuaternion(new THREE.Quaternion()).invert(); if (/^mixamorig/.test(all[n].parent.name)) parentOf[n] = all[n].parent.name.slice(9); }
  const clips = {}; g.animations.forEach(c => { clips[c.name] = c; });
  const mixer = new THREE.AnimationMixer(scene);
  const S = { scene, all, order, parentOf, restInv, clips, mixer, actions: {}, cur: null, name: null, after: null, rootQ: {},
    hipsParentQ: hips.parent.getWorldQuaternion(new THREE.Quaternion()), hipsParentM: hips.parent.matrixWorld.clone(),
    hipsRestY: hips.getWorldPosition(new THREE.Vector3()).y, hipsY: 0 };
  mixer.addEventListener('finished', e => { if (e.action === S.cur && S.after) { const n = S.after; S.after = null; if (typeof n === 'function') n(); else playClip(S, n); } });
  playClip(S, 'idle');
  return S;
}

// Play a clip: loops by default; once=true holds the last frame, or goes on to `then`.
export function playClip(S, name, { once = false, then = null, fade = .35 } = {}) {
  const clip = S.clips[name]; if (!clip) return false;
  if (S.name === name && !once) return true;
  const a = S.actions[name] || (S.actions[name] = S.mixer.clipAction(clip));
  a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = once;
  a.setEffectiveWeight(1).play();
  if (S.cur && S.cur !== a) S.cur.crossFadeTo(a, fade, false);
  S.cur = a; S.name = name; S.after = then; return true;
}

const vq = new THREE.Quaternion(), wq = new THREE.Quaternion(), pv = new THREE.Vector3();
// Advance the clip and copy its pose onto the armor set R (model-space rotation change from bind pose).
export function driveArmor(R, S, dt) {
  S.mixer.update(dt);
  for (const n of S.order) {
    const p = S.parentOf[n];
    (S.rootQ[n] || (S.rootQ[n] = new THREE.Quaternion())).copy(p ? S.rootQ[p] : S.hipsParentQ).multiply(S.all[n].quaternion);
  }
  const B = R.bind; if (!B) return;
  const tq2 = R._tq || (R._tq = {});
  for (const n of B.order) {
    const o = B.all[n], pq = n === 'Hips' ? B.hipsParentQ : tq2[B.parentOf[n]];
    const w = tq2[n] || (tq2[n] = new THREE.Quaternion());
    if (S.rootQ[n]) w.copy(S.rootQ[n]).multiply(S.restInv[n]).multiply(B.restQ[n]);   // delta * target bind
    else w.copy(pq || B.hipsParentQ).multiply(B.restLocal[n]);
    o.quaternion.copy(vq.copy(pq || B.hipsParentQ).invert().multiply(w));
  }
  // hips height (jumps, kneeling, push-ups), scaled to this set's size; no sideways drift
  pv.copy(S.all.Hips.position).applyMatrix4(S.hipsParentM);
  const dy = (pv.y - S.hipsRestY) * (B.hipsRest.y / S.hipsRestY);
  B.all.Hips.position.copy(pv.set(B.hipsRest.x, B.hipsRest.y + dy, B.hipsRest.z).applyMatrix4(B.hipsParentInv));
  const pulse = 1.8 + .6 * Math.sin(performance.now() / 430);
  R.glow.forEach(m => { m.emissiveIntensity = pulse; });
}
