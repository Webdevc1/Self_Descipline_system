// Stand-in Warden: an armored diver built from primitives, about 1.8 m tall, feet at y=0, facing +z.
// Replaced by models/warden_<tier>.glb once the Tripo armor sets exist (see loadArmorModel).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export function createWarden(armor) {
  const root = new THREE.Group(); root.name = 'Warden';
  const mats = {
    plate: new THREE.MeshStandardMaterial({ color: armor.plate, metalness: armor.metal, roughness: armor.rough }),
    suit: new THREE.MeshStandardMaterial({ color: armor.suit, metalness: .1, roughness: .85 }),
    trim: new THREE.MeshStandardMaterial({ color: '#c9b48a', metalness: .9, roughness: .35 }),
    glow: new THREE.MeshStandardMaterial({ color: '#000000', emissive: armor.glow, emissiveIntensity: 2.4 }),
    glass: new THREE.MeshStandardMaterial({ color: '#05121a', metalness: .2, roughness: .1, emissive: armor.glow, emissiveIntensity: .35 }),
  };
  const add = (parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz);
    m.castShadow = true; parent.add(m); return m;
  };
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 6, 14);
  const sph = r => new THREE.SphereGeometry(r, 24, 16);

  // hips + legs
  const hips = new THREE.Group(); hips.position.y = .98; root.add(hips);
  add(hips, new THREE.TorusGeometry(.17, .035, 10, 28), mats.trim, 0, .02, 0, 1, 1, .8).rotation.x = Math.PI / 2;
  add(hips, sph(.17), mats.suit, 0, -.02, 0, 1, .6, .8);
  const legs = [];
  for (const s of [-1, 1]) {
    const thigh = new THREE.Group(); thigh.position.set(s * .1, -.04, 0); hips.add(thigh);
    add(thigh, cap(.085, .3), mats.suit, 0, -.2, 0);
    add(thigh, cap(.095, .16), mats.plate, 0, -.17, .02, 1.05, 1, .9);
    const shin = new THREE.Group(); shin.position.y = -.42; thigh.add(shin);
    add(shin, sph(.085), mats.plate, 0, 0, .03, 1, 1, .9);
    add(shin, cap(.075, .3), mats.suit, 0, -.22, 0);
    add(shin, cap(.085, .22), mats.plate, 0, -.22, .02, 1.05, 1, .85);
    add(shin, new THREE.BoxGeometry(.15, .1, .28), mats.plate, 0, -.46, .05);
    add(shin, new THREE.BoxGeometry(.155, .035, .29), mats.trim, 0, -.5, .05);
    legs.push(thigh);
  }

  // torso
  const spine = new THREE.Group(); spine.position.y = .06; hips.add(spine);
  const chest = new THREE.Group(); chest.position.y = .32; spine.add(chest);
  add(chest, cap(.2, .26), mats.suit, 0, 0, 0, 1, 1, .72);
  add(chest, sph(.235), mats.plate, 0, .06, .045, 1.08, .95, .62);
  add(chest, new THREE.CylinderGeometry(.055, .055, .03, 24), mats.trim, 0, .06, .19).rotation.x = Math.PI / 2;
  const core = add(chest, new THREE.CylinderGeometry(.04, .04, .035, 24), mats.glow, 0, .06, .2);
  core.rotation.x = Math.PI / 2;
  for (const y of [-.12, -.2]) add(chest, new THREE.BoxGeometry(.26, .05, .2), mats.plate, 0, y, .03, 1, 1, 1);
  // air tanks + hoses
  for (const s of [-1, 1]) {
    add(chest, cap(.07, .34), mats.plate, s * .09, -.02, -.2);
    add(chest, new THREE.CylinderGeometry(.04, .04, .05, 12), mats.trim, s * .09, .24, -.2);
    const hose = new THREE.CatmullRomCurve3([new THREE.Vector3(s * .09, .26, -.2), new THREE.Vector3(s * .16, .38, -.12), new THREE.Vector3(s * .1, .46, .02)]);
    add(chest, new THREE.TubeGeometry(hose, 16, .018, 8), mats.suit);
  }

  // arms
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * .27, .16, 0); chest.add(sh);
    add(sh, sph(.13), mats.plate, s * .02, .04, 0, 1.25, .8, 1.1);
    add(sh, new THREE.TorusGeometry(.1, .018, 8, 20, Math.PI), mats.trim, s * .02, .05, 0, 1.2, 1, 1).rotation.y = Math.PI / 2;
    add(sh, cap(.065, .22), mats.suit, 0, -.17, 0);
    const el = new THREE.Group(); el.position.y = -.33; sh.add(el);
    add(el, sph(.068), mats.plate);
    add(el, cap(.06, .2), mats.suit, 0, -.15, 0);
    add(el, new THREE.CylinderGeometry(.075, .068, .17, 16), mats.plate, 0, -.17, 0);
    add(el, sph(.065), mats.suit, 0, -.31, .01, 1, 1.1, .9);
    sh.rotation.z = s * .12; el.rotation.x = -.15;
    arms.push({ sh, el, s });
  }

  // head
  const neck = new THREE.Group(); neck.position.y = .38; chest.add(neck);
  add(neck, new THREE.CylinderGeometry(.09, .11, .1, 16), mats.trim, 0, .02, 0);
  const head = new THREE.Group(); head.position.y = .2; neck.add(head);
  add(head, sph(.165), mats.plate, 0, 0, 0, 1, 1.06, 1.05);
  add(head, new THREE.CylinderGeometry(.168, .168, .075, 28, 1, true, -1.05, 2.1), mats.glass, 0, -.005, 0, 1, 1, 1.06);
  const visor = add(head, new THREE.CylinderGeometry(.17, .17, .012, 28, 1, true, -.95, 1.9), mats.glow, 0, -.005, 0, 1, 1, 1.07);
  add(head, new THREE.BoxGeometry(.025, .16, .06), mats.trim, 0, .13, .1).rotation.x = -.5;
  // helmet lamp + crest
  const lampG = new THREE.Group(); lampG.position.set(.12, .1, .09); head.add(lampG);
  add(lampG, new THREE.CylinderGeometry(.03, .035, .06, 14), mats.trim).rotation.x = Math.PI / 2;
  add(lampG, new THREE.CircleGeometry(.026, 16), mats.glow, 0, 0, .031);
  const lamp = new THREE.SpotLight(0xdff7ff, 9, 9, .5, .65, 1.4); lamp.position.set(0, 0, .04);
  const lt = new THREE.Object3D(); lt.position.set(-.1, -1.6, 2.2); lampG.add(lt); lamp.target = lt; lampG.add(lamp);

  // shared ground contact shadow
  const blob = new THREE.Mesh(new THREE.CircleGeometry(.55, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .45, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = .005; root.add(blob);

  const rig = { root, hips, spine, chest, head, neck, arms, legs, core, visor, mats, flex: 0 };
  return rig;
}

export function applyArmor(rig, a) {
  rig.mats.plate.color.set(a.plate); rig.mats.plate.metalness = a.metal; rig.mats.plate.roughness = a.rough;
  rig.mats.suit.color.set(a.suit);
  rig.mats.glow.emissive.set(a.glow); rig.mats.glass.emissive.set(a.glow);
}

// Idle: breathing, weight shift, glances; flex() plays a short pose when clicked.
export function animateWarden(rig, t, dt) {
  const b = Math.sin(t * 1.7);
  rig.flex = Math.max(0, rig.flex - dt / 1.6);
  const f = rig.flex > 0 ? Math.sin((1 - rig.flex) * Math.PI) : 0;
  rig.chest.scale.set(1 + .012 * b, 1 + .018 * b, 1 + .012 * b);
  rig.hips.position.x = .018 * Math.sin(t * .55);
  rig.hips.rotation.z = .02 * Math.sin(t * .55);
  rig.spine.rotation.z = -.025 * Math.sin(t * .55);
  rig.spine.rotation.x = -.02 + .01 * b - .12 * f;
  const glance = Math.sin(t * .23) * Math.sin(t * .11 + 1);
  rig.head.rotation.y = .45 * glance;
  rig.head.rotation.x = .06 * Math.sin(t * .4) - .15 * f;
  rig.arms.forEach(({ sh, el, s }) => {
    sh.rotation.z = s * (.13 + .02 * b) + s * 1.1 * f;
    sh.rotation.x = .04 * Math.sin(t * .55 + s) - .4 * f;
    el.rotation.x = -.15 - .02 * b - 1.3 * f;
  });
  rig.legs.forEach((l, i) => { l.rotation.z = (i ? -1 : 1) * .02 - .02 * Math.sin(t * .55); });
  const pulse = 2.2 + .6 * Math.sin(t * 2.3) + 3 * f;
  rig.mats.glow.emissiveIntensity = pulse;
}

// Tripo armor sets: models/warden_<tier>.glb with clips named idle / walk / celebrate / defeated.
export function loadArmorModel(tier, onLoad) {
  new GLTFLoader().load(`./models/warden_${tier}.glb`, g => onLoad(g), undefined, () => { /* no model yet: keep stand-in */ });
}
