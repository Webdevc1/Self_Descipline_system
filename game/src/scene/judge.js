// The Judge: a 3D tribunal cutscene that opens over the lobby on a breach, or when summoned.
// He never turns by himself. You turn him: left-drag rotates, right-drag moves, scroll zooms.
// Models: public/models/judge_web.glb and hammer_web.glb (made from the Tripo exports, see /tools in the 2D app).
// Judge model: JawPivot (rotate x to open), EyeGlowL/EyeGlowR + MouthGlow materials, EyeL/EyeR anchors. Hammer: Grip anchor.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import '../judge.css';

const T3 = THREE, M = { GLTFLoader, OrbitControls, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, Line2, LineMaterial, LineGeometry };
const MODELS = import.meta.env.BASE_URL + 'models/';
document.body.insertAdjacentHTML('beforeend', `<div id="court" hidden role="dialog" aria-modal="true" aria-label="The Judge of the Deep">
  <div id="courtStage"></div>
  <div id="courtFlash"></div>
  <div class="courtTop">
    <span class="courtTag" id="courtTag">[Tribunal] Court of the Deep</span>
    <div class="courtCtl"><button id="courtFace" title="Turn him back to face you">Face me</button><button id="courtSound" aria-pressed="true">Sound on</button><button id="courtLeave">Leave court</button></div>
  </div>
  <div id="courtHint">Left-drag to turn him · right-drag to move him · scroll to zoom</div>
  <p id="courtLoad">Raising the Judge from the trench…</p>
  <div id="courtSub" class="cwin" hidden aria-live="polite"><b>The Judge</b><p id="courtLine"></p><button id="courtAccept" class="primary" hidden>Accept the sentence</button></div>
  <div id="courtGate" class="cwin" hidden><h2>[Summons] You are called to court</h2><p id="courtGateMsg">You broke your contract. The Judge of the Deep is waiting.</p><button id="courtStart">Face the Judge</button></div>
</div>`);
const $=s=>document.querySelector(s);
const TEST=/[?&]courttest/.test(location.search);
const RMQ=window.matchMedia?matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
const C={open:false,built:null,t:0,last:0,raf:0,ctx:null,steps:[],si:-1,phase:'idle',wait:0,speaking:false,talkT:0,pulse:0,open01:0,
  eyeBoost:0,rimBoost:0,shake:0,flash:0,ham:{st:'idle',t:0},spin:0,spinT:0,blk:0,wave:0,bolts:[],nextStorm:3,sound:true,audio:null,moved:false,ease:null,enter:0,done:false,onAccept:null};

async function build(){
  const stage=$('#courtStage');
  const r=new T3.WebGLRenderer({antialias:true,preserveDrawingBuffer:TEST,powerPreference:'high-performance'});
  r.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));r.outputColorSpace=T3.SRGBColorSpace;r.toneMapping=T3.ACESFilmicToneMapping;r.toneMappingExposure=1.05;
  stage.appendChild(r.domElement);
  const scene=new T3.Scene();scene.background=new T3.Color(0x020509);scene.fog=new T3.FogExp2(0x020509,.22);
  const cam=new T3.PerspectiveCamera(30,1,.05,40);
  scene.add(new T3.HemisphereLight(0x9fb8d8,0x05080c,.75));
  const key=new T3.DirectionalLight(0xdfeaff,2.3);key.position.set(1.1,1.6,2.6);scene.add(key);
  const rim=new T3.DirectionalLight(0xff3344,1.7);rim.position.set(-1.6,1.5,-2.2);scene.add(rim);
  const rim2=new T3.DirectionalLight(0xff3344,1.2);rim2.position.set(1.8,.9,-1.6);scene.add(rim2);
  const loader=new M.GLTFLoader();
  const [jg,hg]=await Promise.all([loader.loadAsync(MODELS+'judge_web.glb'),loader.loadAsync(MODELS+'hammer_web.glb')]);
  const judge=jg.scene,rig=new T3.Group();rig.add(judge);scene.add(rig);
  const jaw=judge.getObjectByName('JawPivot'),eyes=[];let mouth=null;
  judge.traverse(o=>{if(o.isMesh){if(/EyeGlow/.test(o.material.name))eyes.push(o.material);if(o.material.name==='MouthGlow')mouth=o.material}});
  const eyeLights=['EyeL','EyeR'].map((n,i)=>{const l=new T3.PointLight(0xff4a1a,0,.55,2),a=judge.getObjectByName(n);if(a){l.position.z=.04;a.add(l)}else{l.position.set(i?.07:-.07,.75,.24);judge.add(l)}return l});
  // hammer: pivot at the grip, floating behind his right shoulder
  const hammer=hg.scene,grip=(hammer.getObjectByName('Grip')||{position:new T3.Vector3(0,.14,0)}).position.clone();
  hammer.position.copy(grip).multiplyScalar(-1);
  const hp=new T3.Group();hp.add(hammer);hp.scale.setScalar(.62);hp.rotation.order='ZYX';scene.add(hp);// y = turn on its own handle, z = swing
  const HOME={x:-.5,y:.2,z:-.12,rz:-.12};
  // the stone block he strikes: it rises beside him when he passes sentence
  const FACE=new T3.Vector3(.322,.79,0);// centre of the hammer head's striking face, in model space
  // poses are the hammer's middle (x,y,z) and its tilt a; it flips around its middle, the handle points off-screen at impact
  const HC=.223,toC=g=>({x:g.x-HC*Math.sin(g.a),y:g.y+HC*Math.cos(g.a),z:g.z,a:g.a}),toG=c=>({x:c.x+HC*Math.sin(c.a),y:c.y-HC*Math.cos(c.a),z:c.z,a:c.a});
  const POSE={toC,toG,wind:{x:-.56,y:.63,z:.22,a:.16},hit:toC({x:-.95,y:.73,z:.3,a:-Math.PI/2})};
  {const g=toG(POSE.hit);hp.position.set(g.x,g.y,g.z);hp.rotation.set(0,0,g.a);hp.updateMatrixWorld(true)}
  const contact=hammer.localToWorld(FACE.clone());
  const block=new T3.Group(),stoneM=new T3.MeshStandardMaterial({color:0x1b2733,roughness:.85,metalness:.15});
  const slab=new T3.Mesh(new T3.CylinderGeometry(.1,.118,.06,32),stoneM);slab.position.y=-.03;block.add(slab);
  const runeM=new T3.MeshBasicMaterial({color:0x3ff0d6,transparent:true,opacity:.35,blending:T3.AdditiveBlending,depthWrite:false,side:T3.DoubleSide});
  const rune=new T3.Mesh(new T3.RingGeometry(.072,.09,40),runeM);rune.rotation.x=-Math.PI/2;rune.position.y=.001;block.add(rune);
  const waveM=runeM.clone();waveM.opacity=0;const wave=new T3.Mesh(new T3.RingGeometry(.09,.105,48),waveM);wave.rotation.x=-Math.PI/2;wave.position.y=.004;block.add(wave);
  block.position.copy(contact);block.scale.setScalar(.001);scene.add(block);
  // marine snow
  const N=450,pos=new Float32Array(N*3);for(let i=0;i<N;i++){pos[i*3]=(Math.random()-.5)*4;pos[i*3+1]=Math.random()*2.6-.4;pos[i*3+2]=-Math.random()*3.5+.9}
  const sg=new T3.BufferGeometry();sg.setAttribute('position',new T3.BufferAttribute(pos,3));
  const snow=new T3.Points(sg,new T3.PointsMaterial({color:0x9cc3d2,size:.007,transparent:true,opacity:.55,depthWrite:false}));scene.add(snow);
  const gc=document.createElement('canvas');gc.width=gc.height=256;const gx=gc.getContext('2d'),gr=gx.createRadialGradient(128,128,0,128,128,128);
  gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.45,'rgba(255,255,255,.35)');gr.addColorStop(1,'rgba(255,255,255,0)');gx.fillStyle=gr;gx.fillRect(0,0,256,256);
  const glow=new T3.Mesh(new T3.PlaneGeometry(1,1),new T3.MeshBasicMaterial({map:new T3.CanvasTexture(gc),color:0x4a0812,transparent:true,depthWrite:false,fog:false}));
  glow.position.set(0,.8,-2.6);glow.scale.set(6,4.2,1);scene.add(glow);
  const comp=new M.EffectComposer(r);comp.addPass(new M.RenderPass(scene,cam));
  const bloom=new M.UnrealBloomPass(new T3.Vector2(256,256),.7,.5,.85);comp.addPass(bloom);comp.addPass(new M.OutputPass());
  const ctl=new M.OrbitControls(cam,r.domElement);
  Object.assign(ctl,{enableDamping:true,dampingFactor:.08,rotateSpeed:.7,panSpeed:.6,screenSpacePanning:true,minDistance:.7,maxDistance:3.4,minPolarAngle:.5,maxPolarAngle:2.1});
  ctl.addEventListener('start',()=>{C.moved=true;C.ease=null;$('#courtHint').style.opacity=0});
  const B={r,scene,cam,key,rim,rim2,glow,rig,judge,jaw,eyes,mouth,eyeLights,hp,HOME,POSE,contact,block,runeM,wave,waveM,snow,comp,bloom,ctl,stage};
  new ResizeObserver(()=>resize(B)).observe(stage);resize(B);
  return B;
}
function framing(B){// a low camera looking up at him: he should loom
  const a=B.cam.aspect,tf=Math.tan(T3.MathUtils.degToRad(B.cam.fov/2));
  const d=Math.max(.47/tf,Math.min(.66/(tf*a),2.6),1.3);
  return {pos:new T3.Vector3(.04,.52,d),tgt:new T3.Vector3(-.04,.68,0)}}
function resize(B){const w=B.stage.clientWidth||innerWidth,h=B.stage.clientHeight||innerHeight;
  B.r.setSize(w,h,false);B.comp.setSize(w,h);B.cam.aspect=w/h;B.cam.updateProjectionMatrix();
  if(!C.moved){const f=framing(B);B.cam.position.copy(f.pos);B.ctl.target.copy(f.tgt);B.ctl.update()}}

/* ---------- sound: drone, thunder, impact (all synthesized) ---------- */
function audio(){if(C.audio)return C.audio;try{const ac=new(window.AudioContext||window.webkitAudioContext)(),out=ac.createGain();out.gain.value=C.sound?1:0;out.connect(ac.destination);
  const noise=ac.createBuffer(1,ac.sampleRate*3,ac.sampleRate),d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  C.audio={ac,out,noise,drone:null};}catch(e){C.audio=null}return C.audio}
function drone(on){const A=audio();if(!A)return;const t=A.ac.currentTime;
  if(on&&!A.drone){const g=A.ac.createGain(),f=A.ac.createBiquadFilter();f.type='lowpass';f.frequency.value=140;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.07,t+2.5);
    const os=[41,41.6,61.5].map(fr=>{const o=A.ac.createOscillator();o.type='sawtooth';o.frequency.value=fr;o.connect(f);o.start();return o});f.connect(g).connect(A.out);A.drone={g,os}}
  if(!on&&A.drone){const D=A.drone;A.drone=null;D.g.gain.setTargetAtTime(.0001,t,.4);setTimeout(()=>D.os.forEach(o=>o.stop()),1800)}}
function boom(power=1,far=false){const A=audio();if(!A)return;const ac=A.ac,t=ac.currentTime;
  const n=ac.createBufferSource();n.buffer=A.noise;const f=ac.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(far?500:2400,t);f.frequency.exponentialRampToValueAtTime(90,t+(far?2.2:1.6));
  const g=ac.createGain();g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime((far?.12:.7)*power,t+(far?.25:.012));g.gain.exponentialRampToValueAtTime(.0001,t+(far?2.6:2));n.connect(f).connect(g).connect(A.out);n.start(t);n.stop(t+2.8);
  if(!far){const o=ac.createOscillator(),og=ac.createGain();o.frequency.setValueAtTime(95,t);o.frequency.exponentialRampToValueAtTime(32,t+.5);og.gain.setValueAtTime(.9*power,t);og.gain.exponentialRampToValueAtTime(.0001,t+.7);o.connect(og).connect(A.out);o.start(t);o.stop(t+.75)}}

/* ---------- voice ---------- */
const TTS=!TEST&&'speechSynthesis' in window;
function voice(){const vs=speechSynthesis.getVoices().filter(v=>/^en/i.test(v.lang));
  for(const p of [/Google UK English Male/i,/Microsoft (Guy|Ryan|Christopher|Eric|Davis|Andrew|Brian|Mark|David|George|Thomas)/i,/Daniel|Arthur|Fred/i,/\bmale\b/i]){const v=vs.find(x=>p.test(x.name));if(v)return v}
  return vs[0]||null}
if(TTS)speechSynthesis.onvoiceschanged=()=>{};
function speak(step){
  C.speaking=true;C.talkT=0;const words=step.say.split(/\s+/).length;
  const est=.42+words*.34*(step.mood==='yell'?.95:1.05);
  const finish=()=>{if(C.steps[C.si]===step&&C.speaking){C.speaking=false;C.wait=step.mood==='yell'?.6:.45}};
  if(TTS&&C.sound){try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(step.say),v=voice();if(v)u.voice=v;
      u.pitch=step.mood==='yell'?.42:.3;u.rate=step.mood==='yell'?.92:.84;u.volume=1;
      u.onboundary=()=>{C.pulse=1};u.onend=finish;u.onerror=finish;speechSynthesis.speak(u);
      step.timer=est*2.2+3;return}catch(e){}}
  step.timer=est;step.silent=true;step.finish=finish}

/* ---------- what he says ---------- */
const R=a=>a[Math.floor(Math.random()*a.length)];
const n2=v=>String(Math.round(v));
const hrs=s=>{const m=/(\d+)h (\d+)m/.exec(s||'');if(!m)return s;const h=+m[1],mi=+m[2];return (h?h+' hour'+(h===1?'':'s'):'')+(h&&mi?' and ':'')+(mi||!h?mi+' minute'+(mi===1?'':'s'):'')};
function script(c){
  const S=[],say=(t,o={})=>S.push({say:t,...o});
  const miss=q=>`${q.name}. ${n2(q.got)} of ${n2(q.target)} ${q.unit==='min'?'minutes':q.unit}.`;
  if(c.mode==='breach'){
    say(R(['Warden. Look at me.','Stand still, Warden. Look at me.','So. You crawled back.']),{act:'ignite'});
    if(c.doneN===0)say(R([`Yesterday you had ${c.total} quests. You finished none. Not one.`,`${c.total} quests. Zero cleared. Do you think the chains hold themselves?`]),{mood:'yell'});
    else say(`Yesterday you had ${c.total} quests. You finished ${c.doneN}. That is not a Warden. That is a tourist.`,{mood:'yell'});
    c.missed.slice(0,2).forEach(q=>say(miss(q)+' '+R(['Pathetic.','Abandoned.','Excuses. Again.','Weak.'])));
    say(`While you slept, ${c.monster} broke its chains. Two hundred metres, gone. That is on you.`,{mood:'yell'});
    say(R(['The deep does not care how tired you were.','Every excuse you made, something down here grew stronger.','I have chained monsters older than your species. Do not make me chain your laziness too.']));
    say('Hear your sentence.',{act:'raise'});
    say('One dive. Forty-five minutes. Before midnight.',{mood:'yell',after:'slam'});
    say('Fail, and you sink another one hundred and fifty metres. Now get out of my court, and work.');
  }else if(c.mode==='warn'){
    say(R(['You are not on trial. Yet.','You summoned me. Bold.']),{act:'ignite'});
    say(`${c.missed.length} of your ${c.total} quests are still undone. ${hrs(c.left)} until midnight.`,{mood:'yell'});
    if(c.missed[0])say(miss(c.missed[0])+' '+R(['What are you waiting for?','Still waiting, are we?']));
    say(R(['I have watched a thousand wardens say later. The deep swallowed every one of them.','Later is the word the drowned used most.']));
    say('Finish them.',{act:'raise'});
    say('Or this falls on you.',{mood:'yell',after:'slam'});
  }else{
    say(R(['All quests cleared. I saw.','Every seal holds tonight. I noticed.']),{act:'ignite'});
    say(R(['Do not expect praise. Tomorrow the chains will be tested again.','Good. Do it again tomorrow, and the day after, until it stops being hard.']));
    say('Court dismissed.',{act:'raise',after:'slam'});
  }
  return S}

/* ---------- the run: lines, hammer, lightning ---------- */
const ease=(t)=>t<0?0:t>1?1:t*t*(3-2*t),easeIn=t=>t<0?0:t>1?1:t*t*t,easeOut=t=>{t=Math.min(1,Math.max(0,t));return 1-Math.pow(1-t,3)};
function nextLine(){
  C.si++;const st=C.steps[C.si],sub=$('#courtSub');
  if(!st){C.phase='done';C.done=true;$('#courtLine').textContent=C.ctx.mode==='breach'?'Court is adjourned.':'…';$('#courtAccept').hidden=false;$('#courtAccept').focus();return}
  $('#courtLine').textContent=st.say;sub.classList.toggle('yell',st.mood==='yell');
  if(st.act==='ignite')C.eyeBoost=3;
  if(st.act==='raise'){C.ham={st:'raise',t:0};C.spinT=Math.round(C.spin/(Math.PI*2))*Math.PI*2}
  C.phase='line';speak(st)}
function runScript(dt){
  if(C.phase==='enter'){if(C.enter>=2.1){C.phase='gap';C.wait=.1}return}
  if(C.phase==='line'){const st=C.steps[C.si];C.talkT+=dt;
    if(st.silent){st.timer-=dt;if(st.timer<=0)st.finish()}else if(C.speaking){st.timer-=dt;if(st.timer<=0){C.speaking=false;C.wait=.4}}
    if(!C.speaking){if(st.after==='slam'){C.phase='slam';C.ham={st:'strike',t:0}}else C.phase='gap'}
    return}
  if(C.phase==='slam'){if(C.ham.st==='idle'||C.ham.st==='recover'&&C.ham.t>.6){C.phase='gap';C.wait=.5}return}
  if(C.phase==='gap'){C.wait-=dt;if(C.wait<=0)nextLine()}}
function talkLevel(){// syllable-like envelope while a line is spoken
  if(!C.speaking)return 0;const t=C.talkT,st=C.steps[C.si]||{},y=st.mood==='yell'?1:.75;
  const syl=Math.pow(Math.abs(Math.sin(t*12.5+Math.sin(t*3.3)*1.6)),.8),phr=.55+.45*Math.max(0,Math.sin(t*2.4+.7));
  return Math.min(1,y*(syl*phr*.9+.12)+C.pulse*.35)}
function strikeImpact(B){
  C.flash=RMQ.matches?.35:.95;C.shake=RMQ.matches?0:1;C.eyeBoost=5;C.rimBoost=9;boom(1);
  const p=B.contact;C.wave=1;
  for(let i=0;i<3;i++)bolt(B,new T3.Vector3(p.x+(Math.random()-.3)*.8,2.4,p.z-.5-Math.random()*.6),p,.38,1);
  for(let i=0;i<6;i++){const a=Math.random()*Math.PI*2;bolt(B,p,p.clone().add(new T3.Vector3(Math.cos(a)*.3,-.05-Math.random()*.22,Math.sin(a)*.2)),.3,.55)}}
function bolt(B,a,b,life,w){
  let pts=[a.clone(),b.clone()],d=.32;
  for(let k=0;k<5;k++){const np=[];for(let i=0;i<pts.length-1;i++){const p=pts[i],q=pts[i+1],m=p.clone().lerp(q,.5),dir=q.clone().sub(p),len=dir.length();
      const off=new T3.Vector3(Math.random()-.5,Math.random()-.5,Math.random()-.5).cross(dir).normalize().multiplyScalar((Math.random()-.5)*d*len);np.push(p,m.add(off))}
    np.push(pts[pts.length-1]);pts=np;d*=.6}
  const flat=pts.flatMap(p=>[p.x,p.y,p.z]),grp=new T3.Group();
  [[7*w,.33,0x56b8ff],[2.4*w,1,0xe8fbff]].forEach(([lw,op,col])=>{const g=new M.LineGeometry();g.setPositions(flat);
    const m=new M.LineMaterial({color:col,linewidth:lw,transparent:true,opacity:op,depthWrite:false,blending:T3.AdditiveBlending});
    grp.add(new M.Line2(g,m))});
  B.scene.add(grp);C.bolts.push({grp,life,max:life})}
function storm(B,dt){// distant lightning behind him while court is in session
  C.nextStorm-=dt;if(C.nextStorm>0)return;C.nextStorm=2.6+Math.random()*3.5;
  const x=(Math.random()-.5)*3.2;bolt(B,new T3.Vector3(x,3,-3.2),new T3.Vector3(x+(Math.random()-.5)*.8,-.2,-3.2),.28,.8);C.rimBoost=Math.max(C.rimBoost,4);boom(.8,true)}

function animate(B,dt){
  const t=C.t;
  // entrance: he rises out of the dark
  C.enter+=dt;const rise=easeOut(C.enter/1.9);
  // floating: he hangs in the water; no turning, ever
  B.rig.position.set(0,-.32*(1-rise)+.007*Math.sin(t*.9),0);
  // jaw + glow
  C.pulse=Math.max(0,C.pulse-dt*5);const lvl=talkLevel();C.open01+=(lvl-C.open01)*Math.min(1,dt*20);
  B.jaw.rotation.x=.21*C.open01;
  B.rig.position.z=.03*C.open01*((C.steps[C.si]||{}).mood==='yell'?1:.4);// loom toward you when he shouts
  C.eyeBoost=Math.max(0,C.eyeBoost-dt*2.2);
  const lit=ease((C.enter-.9)/1.1),eye=lit*(1.5+1.6*C.open01+C.eyeBoost+.25*Math.sin(t*7.3));
  B.eyes.forEach(m=>m.emissiveIntensity=eye);B.eyeLights.forEach(l=>l.intensity=eye*.012);
  if(B.mouth)B.mouth.emissiveIntensity=.1+2.4*C.open01;
  // hammer
  // it floats upright and slowly turns on its handle; at the verdict it swings sideways so the end of the head lands on the block
  const H=C.ham,h=B.HOME,W=B.POSE.wind,X=B.POSE.hit;H.t+=dt;let hit=false,P,k,blk=0;
  const inX=easeOut((C.enter-.4)/1.6),mix=(a,b,k)=>({x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k,z:a.z+(b.z-a.z)*k,a:a.a+(b.a-a.a)*k});
  const idle=B.POSE.toC({x:h.x-.7*(1-inX),y:h.y+.009*Math.sin(t*.75+1.3),z:h.z,a:h.rz+.02*Math.sin(t*.6)});
  if(H.st==='idle'){C.spin+=dt*.7;P=idle}
  else if(H.st==='raise'){k=easeOut(H.t/.6);P=mix(idle,W,k);C.spin+=(C.spinT-C.spin)*Math.min(1,dt*7);blk=k}
  else if(H.st==='strike'){C.spin=C.spinT;k=easeIn(H.t/.18);P=mix(W,X,k);blk=1;if(H.t>=.18){H.st='recover';H.t=0;hit=true;P=X}}
  else{k=ease((H.t-.6)/.9);P=mix(X,idle,k);blk=1-ease((H.t-.9)/.6);if(H.t>1.5){H.st='idle';H.t=0}}
  const G=B.POSE.toG(P);B.hp.position.set(G.x,G.y,G.z);B.hp.rotation.set(0,C.spin,G.a);
  // the block rises out of the dark, rune ring flares on impact
  C.blk+=(blk-C.blk)*Math.min(1,dt*8);const bs=Math.max(.001,C.blk);
  B.block.scale.setScalar(bs);B.block.position.set(B.contact.x,B.contact.y-.25*(1-C.blk),B.contact.z);
  C.wave=Math.max(0,C.wave-dt*1.8);B.wave.scale.setScalar(1+(1-C.wave)*3.5);B.waveM.opacity=C.wave*.9;B.runeM.opacity=.35+1.4*C.wave;
  if(hit){B.hp.updateMatrixWorld(true);strikeImpact(B)}
  // lightning, flash, shake
  storm(B,dt);
  C.bolts=C.bolts.filter(b=>{b.life-=dt;const k=b.life/b.max,fl=Math.random()<.25?.35:1;
    b.grp.children.forEach((l,i)=>l.material.opacity=(i?1:.33)*k*fl);if(b.life<=0){B.scene.remove(b.grp);b.grp.children.forEach(l=>{l.geometry.dispose();l.material.dispose()});return false}return true});
  C.rimBoost=Math.max(0,C.rimBoost-dt*14);B.rim.intensity=1.7+C.rimBoost;B.rim2.intensity=.9+C.rimBoost*.4;
  C.flash=Math.max(0,C.flash-dt*2.6);$('#courtFlash').style.opacity=C.flash.toFixed(3);
  C.shake=Math.max(0,C.shake-dt*2.2);const s=C.shake*C.shake*16;
  B.stage.style.transform=s>.2?`translate(${((Math.random()-.5)*s).toFixed(1)}px,${((Math.random()-.5)*s).toFixed(1)}px)`:'';
  // marine snow drifts down
  const p=B.snow.geometry.attributes.position;for(let i=0;i<p.count;i++){let y=p.getY(i)-dt*.03;if(y<-.4)y=2.2;p.setY(i,y)}p.needsUpdate=true;
  // "Face me" glide
  if(C.ease){C.ease.k=Math.min(1,C.ease.k+dt/.7);const k=ease(C.ease.k);B.cam.position.lerpVectors(C.ease.p0,C.ease.f.pos,k);B.ctl.target.lerpVectors(C.ease.t0,C.ease.f.tgt,k);if(C.ease.k>=1){C.ease=null;C.moved=false}}
}
function step(dt){const B=C.built;C.t+=dt;runScript(dt);animate(B,dt);B.ctl.update();B.comp.render()}
function loop(now){if(!C.open)return;C.raf=requestAnimationFrame(loop);const dt=Math.min(.05,(now-(C.last||now))/1000);C.last=now;step(dt)}

/* ---------- open / close ---------- */
let building=null;
async function open(ctx,o={}){
  if(C.open)return;C.open=true;C.ctx=ctx;C.onAccept=o.onAccept||null;C.pause=o.pause||null;C.done=false;if(C.pause)C.pause(true);
  const court=$('#court');court.hidden=false;court.classList.toggle('calm',ctx.mode!=='breach');
  $('#courtTag').textContent=ctx.mode==='breach'?'[Tribunal] Containment breach · '+ctx.monster:'[Tribunal] Court of the Deep';
  $('#courtAccept').textContent=ctx.mode==='breach'?'Accept the sentence':'Leave court';$('#courtAccept').hidden=true;
  $('#courtSub').hidden=true;$('#courtHint').style.opacity=1;$('#courtLoad').hidden=false;$('#courtLoad').textContent='Raising the Judge from the trench…';
  document.body.style.overflow='hidden';
  building=building||build().catch(e=>{building=null;throw e});
  if(o.gate){$('#courtGate').hidden=false;$('#courtGateMsg').textContent=ctx.mode==='breach'?`You missed your Daily Quests. ${ctx.monster.charAt(0).toUpperCase()+ctx.monster.slice(1)} escaped. The Judge of the Deep is waiting for you.`:'The Judge of the Deep is waiting for you.';$('#courtStart').focus();
    await new Promise(ok=>{$('#courtStart').onclick=()=>{$('#courtGate').hidden=true;ok()}})}
  if(!C.open)return;
  if(!TEST){audio();try{C.audio&&C.audio.ac.resume()}catch(e){}}
  try{C.built=await building}catch(e){$('#courtLoad').textContent='The court could not open ('+(e&&e.message||'error')+'). Check that public/models has judge_web.glb and hammer_web.glb.';return}
  if(!C.open)return;
  $('#courtLoad').hidden=true;$('#courtSub').hidden=false;$('#courtLine').textContent='';
  {const B=C.built,hot=ctx.mode==='breach';B.glow.material.color.setHex(hot?0x4a0812:0x063540);B.rim.color.setHex(hot?0xff3344:0x3ff0d6);B.rim2.color.setHex(hot?0xff3344:0x3ff0d6)}
  C.steps=ctx.lines||script(ctx);C.si=-1;C.phase='enter';C.enter=0;C.t=0;C.ham={st:'idle',t:0};C.blk=0;C.wave=0;C.eyeBoost=0;C.open01=0;C.moved=false;C.ease=null;resize(C.built);
  drone(true);boom(.6,true);
  if(!TEST){C.last=0;C.raf=requestAnimationFrame(loop)}else step(0)}
function close(accepted){
  if(!C.open)return;C.open=false;cancelAnimationFrame(C.raf);if(TTS)try{speechSynthesis.cancel()}catch(e){}
  drone(false);$('#court').hidden=true;document.body.style.overflow='';$('#courtGate').hidden=true;
  if(C.built){C.bolts.forEach(b=>C.built.scene.remove(b.grp));C.bolts=[];C.built.stage.style.transform=''}
  if(C.pause){C.pause(false);C.pause=null}
  if(accepted&&C.onAccept)C.onAccept()}
$('#courtLeave').addEventListener('click',()=>close(C.done));
$('#courtAccept').addEventListener('click',()=>close(true));
$('#courtFace').addEventListener('click',()=>{const B=C.built;if(!B)return;C.ease={k:0,p0:B.cam.position.clone(),t0:B.ctl.target.clone(),f:framing(B)}});
$('#courtSound').addEventListener('click',e=>{C.sound=!C.sound;e.currentTarget.textContent=C.sound?'Sound on':'Sound off';e.currentTarget.setAttribute('aria-pressed',C.sound);
  if(C.audio)C.audio.out.gain.value=C.sound?1:0;if(!C.sound&&TTS)try{speechSynthesis.cancel()}catch(e){}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&C.open){e.stopPropagation();close(C.done)}});
if(window.matchMedia&&matchMedia('(pointer:coarse)').matches)$('#courtHint').textContent='Drag to turn him · two fingers to move and zoom';
if(TEST)window.__court={advance:(dt)=>{if(C.open&&C.built)step(dt)},state:()=>({phase:C.phase,si:C.si,line:(C.steps[C.si]||{}).say,ham:C.ham.st,done:C.done})};

/** Open court. ctx: {mode:'breach'|'warn'|'clear', monster, missed:[{name,got,target,unit}], total, doneN, left}
 *  or pass ctx.lines = [{say, mood:'yell', act:'ignite'|'raise', after:'slam'}] for a custom hearing (e.g. judging a dive's proof).
 *  o: {gate:true to show the summons first, pause(on) to pause the lobby, onAccept()} */
export const openCourt=open,closeCourt=close,isCourtOpen=()=>C.open;
