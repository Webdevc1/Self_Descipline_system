// The lobby: a sea cave with the Warden on a ledge, light falling through the cave mouth behind.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createWarden, animateWarden, applyArmor } from './warden.js';
import { loadArmor, prepareArmor, animateArmor, evictArmor, loadAnims, playClip, driveArmor } from './armorModel.js';

// ---------- noise ----------
const h3 = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const sm = t => t * t * (3 - 2 * t);
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = sm(x - xi), yf = sm(y - yi), zf = sm(z - zi);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (i, j, k) => h3(xi + i, yi + j, zi + k);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), xf), l(c(0, 1, 0), c(1, 1, 0), xf), yf), l(l(c(0, 0, 1), c(1, 0, 1), xf), l(c(0, 1, 1), c(1, 1, 1), xf), yf), zf);
}
const fbm = (x, y, z) => { let a = 0, f = 1, m = .5; for (let i = 0; i < 4; i++) { a += m * vnoise(x * f, y * f, z * f); f *= 2.03; m *= .5; } return a; };
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

const ROCK = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: 0, flatShading: true });

function rock(r, detail, s, squash = [1, 1, 1], rough = .45) {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, v = new THREE.Vector3(), col = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const n = v.clone().normalize();
    const d = fbm(n.x * 2.1 + s, n.y * 2.1 + s * 1.7, n.z * 2.1 - s) - .5;
    v.addScaledVector(n, d * r * rough).multiply(new THREE.Vector3(...squash)); p.setXYZ(i, v.x, v.y, v.z);
    const k = .55 + d * 1.1, moss = Math.max(0, n.y) * .35;
    col.push(.075 * k + .01, .1 * k + moss * .09, .11 * k + moss * .07);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
function addRock(scene, r, detail, s, pos, squash, rot = 0, rough) {
  const m = new THREE.Mesh(rock(r, detail, s, squash, rough), ROCK); m.position.set(...pos); m.rotation.y = rot;
  m.receiveShadow = true; m.castShadow = true; scene.add(m); return m;
}

export function createLobby(host, armor) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);

  // soft underwater reflections for the metal armor: teal from above, warm beacon to the left
  const envTex = (() => {
    const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
    es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec3 vP; void main(){ float u=vP.y*.5+.5; vec3 c=mix(vec3(.01,.03,.04),vec3(.3,.65,.75),pow(u,3.)); c+=vec3(1.,.55,.25)*pow(max(0.,dot(vP,normalize(vec3(-.6,.1,.5)))),18.)*.7; gl_FragColor=vec4(c,1.); }' })));
    const t = pm.fromScene(es, .04).texture; pm.dispose(); return t;
  })();
  const scene = new THREE.Scene();
  const FOG = new THREE.Color('#06202c'); scene.fog = new THREE.FogExp2(FOG, .075); scene.background = FOG;
  const camera = new THREE.PerspectiveCamera(34, 1, .1, 120);
  const camBase = new THREE.Vector3(0, 1.55, 6.4), look = new THREE.Vector3(.25, 1.15, 0);

  // ---------- backdrop: open water beyond the cave mouth ----------
  const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { t: { value: 0 }, mood: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vP; uniform float t; uniform float mood;
      void main(){ float up=clamp(vP.y*.5+.5,0.,1.); float back=clamp(-vP.z,0.,1.);
        vec3 deep=vec3(.008,.035,.05), mid=vec3(.03,.16,.21), top=vec3(.24,.62,.7);
        vec3 c=mix(deep,mid,smoothstep(.35,.75,up)); c=mix(c,top,pow(smoothstep(.62,1.,up),2.)*(.5+.5*back));
        float spot=pow(max(0.,dot(vP,normalize(vec3(.15,.85,-.5)))),18.); c+=vec3(.35,.7,.75)*spot*.6;
        c=mix(c,vec3(.16,.015,.025)*(.5+up),mood*.85);
        gl_FragColor=vec4(c,1.); }`,
  }));
  scene.add(sky);

  // ---------- lights ----------
  scene.add(new THREE.HemisphereLight(0x3a8fb0, 0x020609, .7));
  const moon = new THREE.DirectionalLight(0x8fdcff, 3.2); moon.position.set(1.5, 9, -6); moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024); Object.assign(moon.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
  scene.add(moon);
  const fill = new THREE.DirectionalLight(0x9fc4d6, 1.1); fill.position.set(-1, 2, 6); scene.add(fill);
  const key = new THREE.DirectionalLight(0xd8f1ff, 2.4); key.position.set(-3.5, 4.5, 4.5); key.target.position.set(.25, 1, 0); scene.add(key, key.target);
  const rimR = new THREE.PointLight(0x3ff0d6, 5, 4, 1.6); rimR.position.set(1.9, 1.6, -.6); scene.add(rimR);
  const emerg = new THREE.PointLight(0xff1830, 0, 9, 1.4); emerg.position.set(.2, 3.4, 1.8); scene.add(emerg);
  const RED = new THREE.Color('#2a0408'), shiftTo = { x: .25 };
  const warm = new THREE.PointLight(0xff9a50, 6, 5, 1.6); warm.position.set(-1.35, .55, 1.1); scene.add(warm);

  // ---------- cave ----------
  // ledge under the Warden (top at y=0)
  const ledge = new THREE.CylinderGeometry(1.45, 1.95, .9, 40, 4); {
    const p = ledge.attributes.position, v = new THREE.Vector3(), col = [];
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x);
      const d = fbm(Math.cos(a) * 2 + 3, v.y * 2, Math.sin(a) * 2) - .5;
      if (v.y < .44) { v.x *= 1 + d * .35; v.z *= 1 + d * .35; } else v.y += d * .05;
      p.setXYZ(i, v.x, v.y, v.z); const k = .6 + d; col.push(.08 * k, .1 * k + (v.y > .4 ? .02 : 0), .11 * k); }
    ledge.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); ledge.computeVertexNormals(); }
  const ledgeM = new THREE.Mesh(ledge, ROCK); ledgeM.position.set(.25, -.45, 0); ledgeM.receiveShadow = true; scene.add(ledgeM);
  // seabed
  const bed = new THREE.PlaneGeometry(60, 60, 120, 120); bed.rotateX(-Math.PI / 2); {
    const p = bed.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = fbm(x * .18, 0, z * .18);
      p.setY(i, (d - .5) * 1.6 + Math.max(0, -z - 12) * .08); const k = .5 + d * .8; col.push(.06 * k, .085 * k, .09 * k); }
    bed.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); bed.computeVertexNormals(); }
  const bedM = new THREE.Mesh(bed, ROCK); bedM.position.y = -.95; bedM.receiveShadow = true; scene.add(bedM);
  // walls and arch framing the mouth
  seed = 7;
  [[-4.6, 1.2, -1, 2.6, [1, 1.6, 1.1]], [-5.4, 3.6, -3.2, 3, [1.1, 1.3, 1]], [-3.4, -.3, 1.6, 1.5, [1.3, .8, 1]],
    [-6.5, 1, 1.5, 2.8, [1, 1.4, 1]], [4.9, 1.4, -1.4, 2.7, [1, 1.7, 1.1]], [5.8, 4, -3.5, 3, [1.1, 1.2, 1]],
    [3.9, -.2, 1.4, 1.4, [1.4, .75, 1]], [6.8, 1.5, 1.2, 2.6, [1, 1.5, 1]], [-1.9, 6.6, -5.6, 3.2, [1.5, .7, 1]],
    [2.6, 6.8, -5.2, 3.3, [1.6, .65, 1]], [.4, 7.4, -1.5, 3.4, [2, .5, 1.3]], [-2.6, -.6, -3.6, 1.4, [1.2, .6, 1]],
    [2.9, -.5, -4.2, 1.6, [1.3, .55, 1]], [-1.4, -.75, 2.6, .7, [1.4, .55, 1]],
  ].forEach(([x, y, z, r, sq], i) => addRock(scene, r, 3, i * 1.37 + 2, [x, y, z], sq, i * .7));
  // distant pillars out in the open water
  [[-7, 2, -16, 2.2, [.8, 3, .8]], [8, 1.5, -19, 2.6, [.7, 3.2, .8]], [1.5, 0, -24, 2, [1, 2.2, 1]]]
    .forEach(([x, y, z, r, sq], i) => addRock(scene, r, 2, 40 + i, [x, y, z], sq, i));

  // ---------- light shafts through the mouth ----------
  const shaftMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { t: { value: 0 }, k: { value: 1 } },
    vertexShader: 'varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ vU=uv; vec4 w=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-w.xyz); gl_Position=projectionMatrix*w; }',
    fragmentShader: `varying vec2 vU; varying vec3 vN; varying vec3 vV; uniform float t; uniform float k;
      void main(){ float edge=pow(abs(dot(vN,vV)),2.2); float fall=smoothstep(0.,.75,vU.y)*smoothstep(1.,.92,vU.y);
        float flick=.75+.25*sin(t*.7+vU.x*12.);
        gl_FragColor=vec4(vec3(.45,.85,.95)*edge*fall*flick*.16*k,1.); }`,
  });
  const shafts = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(.25 + i % 2 * .2, 1.4 + i % 3 * .5, 13, 20, 1, true), shaftMat);
    m.position.set(-2.2 + i * .9, 4.5, -4.5 + (i % 2) * 1.2); m.rotation.set(.32 + i * .02, 0, -.22 + i * .07);
    scene.add(m); shafts.push(m);
  }

  // ---------- caustics on the ledge ----------
  const caustic = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vU; uniform float t;
      float c(vec2 p){ vec2 i=p; float s=0.; for(int n=0;n<4;n++){ float f=float(n)+1.; i=p+vec2(cos(t*.4*f+i.y*1.3),sin(t*.35*f+i.x*1.1)); s+=1./length(vec2(p.x/(sin(i.x+t*.5)/.02),p.y/(cos(i.y+t*.5)/.02))); } return pow(1.17-s/4.*.18,8.); }
      void main(){ vec2 p=(vU-.5)*9.; float v=clamp(c(p),0.,1.); float r=smoothstep(.5,.2,length(vU-.5));
        gl_FragColor=vec4(vec3(.5,.9,1.)*v*r*.35,1.); }`,
  }));
  caustic.rotation.x = -Math.PI / 2; caustic.position.set(.25, .012, 0); scene.add(caustic);

  // ---------- bioluminescence: anemones and glow pods ----------
  const glowMats = ['#28e6d0', '#3aa8ff', '#a36bff'].map(c => new THREE.MeshStandardMaterial({ color: '#000', emissive: c, emissiveIntensity: 2.5 }));
  const stalk = new THREE.MeshStandardMaterial({ color: '#1c3a3f', roughness: .7, emissive: '#0b3b3a', emissiveIntensity: .4 });
  const clusters = [[-1.25, .02, -.55], [1.55, .02, .55], [-3.2, -.1, .6], [3.4, -.1, .2], [-2.4, -.35, -2.6], [2.1, -.4, -3.1], [-.9, -.7, 2.1]];
  seed = 31;
  const anem = [];
  clusters.forEach(([cx, cy, cz], ci) => {
    const g = new THREE.Group(); g.position.set(cx, cy, cz); scene.add(g);
    for (let i = 0; i < 9; i++) {
      const h = .12 + rnd() * .28, x = (rnd() - .5) * .45, z = (rnd() - .5) * .45;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(.012, .02, h, 6), stalk); st.position.set(x, h / 2, z); g.add(st);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(.025 + rnd() * .02, 10, 8), glowMats[(ci + i) % 3]); tip.position.set(x, h, z); g.add(tip);
      anem.push({ st, tip, h, ph: rnd() * 6 });
    }
  });
  // warm beacon beside the Warden
  const beacon = new THREE.Group(); beacon.position.set(-1.35, 0, 1.05); scene.add(beacon);
  beacon.add(new THREE.Mesh(new THREE.CylinderGeometry(.09, .12, .08, 16), new THREE.MeshStandardMaterial({ color: '#3b3226', metalness: .8, roughness: .4 })));
  const bulb = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .22, 16), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ff8a3a', emissiveIntensity: 3 }));
  bulb.position.y = .15; beacon.add(bulb);
  const capM = new THREE.Mesh(new THREE.CylinderGeometry(.1, .085, .05, 16), new THREE.MeshStandardMaterial({ color: '#3b3226', metalness: .8, roughness: .4 })); capM.position.y = .28; beacon.add(capM);

  // ---------- kelp ----------
  const kelpMat = new THREE.MeshStandardMaterial({ color: '#1f5a43', roughness: .75, side: THREE.DoubleSide, emissive: '#06261c', emissiveIntensity: .6 });
  const kelps = [];
  [[-2.9, -.3, -1.6, 3.6], [-3.6, -.5, -.6, 4.2], [3.1, -.3, -1.9, 3.8], [3.9, -.4, -.4, 3.1], [-2.1, -.7, -3.4, 4.6], [2.4, -.7, -3.8, 5]]
    .forEach(([x, y, z, h], i) => {
      const g = new THREE.PlaneGeometry(.22, h, 1, 18); g.translate(0, h / 2, 0);
      const m = new THREE.Mesh(g, kelpMat); m.position.set(x, y, z); m.rotation.y = i * .9; scene.add(m);
      kelps.push({ m, base: g.attributes.position.array.slice(), h, ph: i * 1.3 });
    });

  // ---------- marine snow ----------
  const SN = 1400, snowPos = new Float32Array(SN * 3), snowV = new Float32Array(SN);
  seed = 99; for (let i = 0; i < SN; i++) { snowPos[i * 3] = (rnd() - .5) * 18; snowPos[i * 3 + 1] = rnd() * 9 - 1; snowPos[i * 3 + 2] = rnd() * 14 - 9; snowV[i] = .05 + rnd() * .12; }
  const snowG = new THREE.BufferGeometry(); snowG.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const dot = document.createElement('canvas'); dot.width = dot.height = 32; { const c = dot.getContext('2d'), gr = c.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 32, 32); }
  const snow = new THREE.Points(snowG, new THREE.PointsMaterial({ size: .045, map: new THREE.CanvasTexture(dot), color: '#cfeef2', transparent: true, opacity: .7, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(snow);

  // ---------- bubbles from the helmet ----------
  const bubMat = new THREE.MeshStandardMaterial({ color: '#bfefff', transparent: true, opacity: .45, roughness: .05, metalness: .1, emissive: '#2a6070', emissiveIntensity: .4 });
  const bubbles = Array.from({ length: 18 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), bubMat); m.visible = false; scene.add(m); return { m, life: 0 }; });
  let nextBubble = 1;

  // ---------- something passing outside ----------
  const sharkShape = new THREE.Shape();
  sharkShape.moveTo(0, .004); sharkShape.bezierCurveTo(.008, .04, .08, .076, .2, .09); sharkShape.bezierCurveTo(.28, .1, .33, .104, .37, .108);
  sharkShape.lineTo(.44, .27); sharkShape.bezierCurveTo(.46, .21, .48, .14, .53, .1); sharkShape.bezierCurveTo(.65, .078, .76, .05, .845, .03);
  sharkShape.lineTo(1, .255); sharkShape.bezierCurveTo(.97, .14, .935, .05, .925, .004); sharkShape.bezierCurveTo(.94, -.03, .965, -.085, .99, -.15);
  sharkShape.lineTo(.865, -.03); sharkShape.bezierCurveTo(.78, -.05, .7, -.066, .62, -.074); sharkShape.lineTo(.6, -.11); sharkShape.lineTo(.565, -.076);
  sharkShape.bezierCurveTo(.48, -.084, .42, -.088, .37, -.09); sharkShape.lineTo(.43, -.23); sharkShape.lineTo(.29, -.094);
  sharkShape.bezierCurveTo(.21, -.09, .13, -.074, .085, -.056); sharkShape.bezierCurveTo(.03, -.04, 0, -.02, 0, .004);
  const shadowFish = new THREE.Mesh(new THREE.ShapeGeometry(sharkShape, 24), new THREE.MeshBasicMaterial({ color: '#010508', transparent: true, opacity: .0, fog: false, depthWrite: false }));
  shadowFish.scale.set(16, 16, 1); shadowFish.position.set(40, 6, -34); scene.add(shadowFish);
  let fishT = -8;

  // ---------- Warden ----------
  const rig = createWarden(armor); rig.root.position.set(.25, 0, 0); rig.glowColor = armor.glow; scene.add(rig.root);
  // real armor model (Tripo); the stand-in shows only until a set's file has loaded
  let model = null, want = null, headTurn = 1;
  async function showArmor(a) {
    applyArmor(rig, a); rig.glowColor = a.glow; want = a.tier;
    let g; try { g = await loadArmor(a.tier); } catch (e) { if (want === a.tier) { if (model) model.root.removeFromParent(); model = null; rig.hips.visible = true; } return false; }
    if (want !== a.tier) return false;
    const R = prepareArmor(g, envTex);
    if (model !== R) { if (model) model.root.removeFromParent(); model = R; rig.root.add(R.root); }
    headTurn = a.head ?? 1; rig.hips.visible = false; evictArmor(a.tier); return true;
  }
  showArmor(armor);
  // clips: idle by default; victory, defeated, typing, push-ups and walk on cue
  let anim = null, base = 'idle', breachOn = false, cine = null;
  const settle = () => { if (!anim) return; if (breachOn) { if (anim.name !== 'defeated') playClip(anim, 'defeated', { once: true }); } else playClip(anim, base); };
  const cheer = () => { if (anim && !cine) playClip(anim, 'victory', { once: true, then: settle }); };
  loadAnims().then(sAnim => { anim = sAnim; settle(); });
  let spin = 0, spinV = 0, drag = null, turntable = false;

  // ---------- post ----------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .85, .55, .62); composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---------- input ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const el = renderer.domElement;
  el.addEventListener('pointerdown', e => { drag = { x: e.clientX, moved: 0 }; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => {
    if (drag) { const dx = e.clientX - drag.x; drag.x = e.clientX; drag.moved += Math.abs(dx); spinV = dx * .012; spin += dx * .012; }
    mouse.x = e.clientX / innerWidth - .5; mouse.y = e.clientY / innerHeight - .5;
  });
  el.addEventListener('pointerup', e => {
    if (drag && drag.moved < 4) {
      const r = el.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
      ray.setFromCamera(ndc, camera); if (!cine && ray.intersectObject(rig.root, true).length) { rig.flex = 1; burst(); cheer(); }
    }
    drag = null;
  });
  const mouse = { x: 0, y: 0 };
  function burst() { for (let i = 0; i < 8; i++) spawnBubble(.4 + i * .02); }
  function spawnBubble(scale = 1) {
    const b = bubbles.find(x => !x.m.visible); if (!b) return;
    const hp = new THREE.Vector3(); rig.head.getWorldPosition(hp);
    b.m.position.set(hp.x + (Math.random() - .5) * .12, hp.y + .15, hp.z + (Math.random() - .5) * .12);
    b.m.scale.setScalar((.015 + Math.random() * .02) * scale * 2); b.m.visible = true; b.life = 0; b.w = Math.random() * 6;
  }

  // ---------- loop ----------
  function resize() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h;
    camera.fov = w / h < 1 ? 48 : 34; camera.updateProjectionMatrix();
    bloom.resolution.set(w / 2, h / 2);
  }
  const ro = new ResizeObserver(resize); ro.observe(host); resize();
  const clock = new THREE.Clock(); let running = true, mood = 0, moodTarget = 0, dolly = 0;
  // ---------- the dive: turn to the cave mouth, walk to the ledge's edge, drop into the dark ----------
  const home = new THREE.Vector3(.25, 0, 0), easeIO = x => x < .5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
  function runCine(t, dt) {
    const c = cine; if (c.t0 === null) { c.t0 = t; c.s0 = spin; c.turn = Math.atan2(Math.sin(Math.PI - spin), Math.cos(Math.PI - spin)); }
    const k = t - c.t0, p = rig.root.position;
    spin = c.s0 + c.turn * easeIO(Math.min(1, k / .8));
    if (k > .35 && !c.walking) { c.walking = true; if (anim) playClip(anim, 'walk', { fade: .25 }); }
    if (k > .8 && k < 2.05) p.z = home.z - (k - .8) * 1.2;
    if (k >= 2.05) {
      const f = k - 2.05; if (!c.jumped) { c.jumped = true; burst(); burst(); }
      p.z = home.z - 1.5 - f * .9; p.y = -(1.6 * f * f + .4 * f); rig.root.rotation.x = -Math.min(1.1, f * 1.4);
      if (Math.random() < .5) spawnBubble(.8);
    }
    look.lerp(new THREE.Vector3(p.x, p.y + 1, p.z), Math.min(1, dt * 2.5)); dolly += (Math.min(1.3, k * .5) - dolly) * Math.min(1, dt * 2);
    if (k > 2.5 && !c.faded) { c.faded = true; c.onFade && c.onFade(); }
    if (k > 3.6) { p.copy(home); rig.root.rotation.x = 0; spin = 0; spinV = 0; cine = null; settle(); c.resolve(); }
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let paused = false;
  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    if (document.hidden || paused) return;
    const dt = Math.min(.05, clock.getDelta()), t = clock.elapsedTime;
    // camera drift + parallax
    const sway = reduced ? 0 : 1;
    camera.position.set(camBase.x + Math.sin(t * .13) * .12 * sway + mouse.x * .35, camBase.y + Math.sin(t * .17) * .06 * sway - mouse.y * .2, camBase.z);
    camera.position.z -= dolly; if (!cine) { look.x += (shiftTo.x - look.x) * Math.min(1, dt * 3); dolly *= Math.max(0, 1 - dt * 2); }
    camera.lookAt(look);
    // warden
    if (cine) runCine(t, dt);
    else {
      if (!drag) { spinV *= .92; spin += spinV + (turntable ? dt * .8 : 0); if (!turntable) spin *= .985; }
      look.y += (1.15 - look.y) * Math.min(1, dt * 3); look.z += (0 - look.z) * Math.min(1, dt * 3);
    }
    rig.root.rotation.y = spin; animateWarden(rig, t, dt);
    if (model && anim) driveArmor(model, anim, dt); else if (model) animateArmor(model, t, rig.flex, headTurn);
    nextBubble -= dt; if (nextBubble < 0) { spawnBubble(); nextBubble = 1.2 + Math.random() * 2.5; }
    bubbles.forEach(b => { if (!b.m.visible) return; b.life += dt; b.m.position.y += dt * .45; b.m.position.x += Math.sin(t * 5 + b.w) * dt * .06; if (b.life > 5) b.m.visible = false; });
    // world
    sky.material.uniforms.t.value = t; shaftMat.uniforms.t.value = t; caustic.material.uniforms.t.value = t;
    shafts.forEach((s, i) => { s.rotation.z = -.22 + i * .07 + Math.sin(t * .2 + i) * .03; });
    kelps.forEach(k => { const a = k.m.geometry.attributes.position, b = k.base;
      for (let i = 0; i < a.count; i++) { const y = b[i * 3 + 1], f = y / k.h; a.array[i * 3] = b[i * 3] + Math.sin(t * .9 + k.ph + y * 1.1) * .35 * f * f; a.array[i * 3 + 2] = b[i * 3 + 2] + Math.cos(t * .7 + k.ph + y * .8) * .2 * f * f; }
      a.needsUpdate = true; });
    anem.forEach(a => { const s = Math.sin(t * 1.3 + a.ph) * .04; a.st.rotation.z = s; a.tip.position.x = a.st.position.x - Math.sin(s) * a.h * .5; });
    glowMats.forEach((m, i) => { m.emissiveIntensity = 2.2 + .9 * Math.sin(t * (1.1 + i * .3) + i * 2); });
    bulb.material.emissiveIntensity = 3 + .3 * Math.sin(t * 3); warm.intensity = 6 + .5 * Math.sin(t * 3);
    for (let i = 0; i < SN; i++) { let y = snowPos[i * 3 + 1] - snowV[i] * dt; if (y < -1.2) y = 8; snowPos[i * 3 + 1] = y; snowPos[i * 3] += Math.sin(t * .3 + i) * dt * .02; }
    snowG.attributes.position.needsUpdate = true;
    // the shadow outside: one pass every ~45 s
    fishT += dt; const ft = fishT / 22;
    if (ft >= 0 && ft <= 1) { shadowFish.position.x = 42 - ft * 84; shadowFish.position.y = 7 + Math.sin(ft * 3) * 1.2; shadowFish.material.opacity = Math.sin(ft * Math.PI) * .75; }
    else shadowFish.material.opacity = 0;
    if (fishT > 46) fishT = -2;
    // breach mood: red emergency light
    mood += (moodTarget - mood) * Math.min(1, dt * 2);
    const flick = mood > .5 && Math.sin(t * 21) * Math.sin(t * 6.7) > .85 ? .35 : 1;
    moon.color.setRGB(.56 + .44 * mood, .86 - .6 * mood, 1 - .75 * mood); moon.intensity = 3.2 * flick;
    scene.fog.color.copy(FOG).lerp(RED, mood * .85); sky.material.uniforms.mood.value = mood; shaftMat.uniforms.k.value = 1 - mood * .75;
    emerg.intensity = mood * (5 + 4 * Math.sin(t * 6.3)) * flick;
    rig.mats.glow.emissive.lerp(new THREE.Color(mood > .5 ? '#ff3344' : rig.glowColor || '#7fe8ff'), .05);
    composer.render();
  }
  frame();

  return {
    rig,
    setArmor(a) { return showArmor(a); },
    setBreach(on) { moodTarget = on ? 1 : 0; if (!!on !== breachOn) { breachOn = !!on; if (!cine) settle(); } },
    setShift(on) { shiftTo.x = on ? -1.15 : .25; },
    setTurntable(on) { if (turntable && !on) spin = Math.atan2(Math.sin(spin), Math.cos(spin)); turntable = on; },
    celebrate() { rig.flex = 1; burst(); cheer(); },
    // activity while a dive runs: 'typing', 'pushups', or null for idle
    setActivity(name) { const b = name || 'idle'; if (b === base) return; base = b; if (!cine) settle(); },
    surfacedEarly() { if (anim && !cine) playClip(anim, 'defeated', { once: true, then: () => { base = 'idle'; settle(); } }); },
    playDive(onFade) { return new Promise(resolve => { if (cine) return resolve(); turntable = false; drag = null; cine = { t0: null, onFade, resolve }; }); },
    setPaused(on) { paused = on; if (!on) clock.getDelta(); }, // the Judge's court pauses the lobby
    dispose() { running = false; ro.disconnect(); renderer.dispose(); },
  };
}
