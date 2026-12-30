import '@fontsource/chakra-petch/500.css';
import '@fontsource/chakra-petch/600.css';
import '@fontsource/chakra-petch/700.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/600.css';
import './style.css';
import { ARMOR, ZONES, STATS, PROOF, LINES, derive, dayProgress, envAt, today, key, num, pick, cap, pad2, stepFor } from './core/rules.js';
import { EDITION, APP_NAME } from './core/edition.js';
import { openQuestSetup } from './ui/questSetup.js';
import { load, save, fresh, connect } from './core/store.js';
import { createLobby } from './scene/lobby.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const saved = load();
let S = saved || fresh();
// the family setup starts empty: each person picks their own quests on first launch
if (!saved && EDITION === 'family') { S.warden.dailies = []; S.warden.needsSetup = true; }
S.warden.owned = S.warden.owned || [0];
save(S);

const armorNow = () => ARMOR[Math.min(S.warden.armor || 0, ARMOR.length - 1)];
const lobby = createLobby($('#scene'), armorNow());
let D = null, openPanel = null, lastLv = null, previewing = null;

function commit() { save(S); render(); }
function toast(h, p, bad) {
  const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : '');
  t.innerHTML = `<b>${esc(h)}</b><div>${esc(p)}</div>`; $('#toasts').appendChild(t); setTimeout(() => t.remove(), 4500);
}
const timeLeft = () => { const n = new Date(), m = new Date(n); m.setHours(24, 0, 0, 0); const s = (m - n) / 1000; return Math.floor(s / 3600) + 'h ' + pad2(Math.floor(s % 3600 / 60)) + 'm'; };

function render() {
  D = derive(S);
  const T = D.T, z = D.zone, nz = ZONES[D.zi + 1], a = armorNow();
  if (lastLv !== null && D.lv > lastLv) { toast('[Level up]', 'You reached Level ' + D.lv + '.'); lobby.celebrate(); }
  lastLv = D.lv;
  $('#lv').textContent = D.lv; $('#wname').textContent = S.warden.name || 'Warden';
  $('#rank').textContent = `Rank ${z.rank} · ${z.name} zone`;
  $('#depth').textContent = num(D.depth) + ' m';
  const env = envAt(D.depth); $('#env').textContent = `${num(env.p)} atm · ${env.tC.toFixed(1)} °C`;
  $('#xp').style.width = (D.lvPct * 100).toFixed(1) + '%';
  $('#tonext').textContent = `${num(250 - D.depth % 250)} m to Level ${D.lv + 1}` + (nz ? ` · ${num(nz.from - D.depth)} m to the ${nz.name} zone` : '');
  $('#pearls').textContent = num(D.pearls); $('#streak').textContent = D.streak; $('#left').textContent = timeLeft();
  $('#qbadge').textContent = `${T.done.length}/${T.qs.length}`;
  $('#tier').textContent = 'Tier ' + a.tier; $('#armorName').textContent = a.name + ' set';
  if (previewing !== null) showPreviewLabel();

  const breach = T.pen && T.pen.result !== 'sealed';
  document.body.classList.toggle('breach', !!breach); lobby.setBreach(!!breach);
  if (breach && !autoSummoned && !judged(T.pen.date)) { autoSummoned = true; summon(true); }
  const ad = S.warden.activeDive;
  let h = '[System]', p;
  if (breach) { h = '[Warning] Containment breach'; p = cap(T.pen.monster) + ' broke its chains while you slept. Dive for 45 minutes or more today, or lose another 150 m.'; }
  else if (ad) { h = '[Dive] Under'; p = pick(LINES.dive, today() + ad.id); }
  else if (T.all) p = pick(LINES.done, today());
  else if (T.done.length) { h = `[System] ${T.done.length} of ${T.qs.length} cleared`; p = pick(LINES.part, today()); }
  else p = pick(LINES.fresh, today());
  $('#sysH').textContent = h; $('#sysP').textContent = p;

  const waiting = Object.values(S.days[today()]?.dives || {}).filter(v => v.status === 'awaiting');
  $('#awaiting').hidden = !waiting.length;
  $('#awaiting').textContent = waiting.length ? `${waiting.length} dive${waiting.length > 1 ? 's' : ''} sealed. Click to report to the Judge` : '';
  $('#active').hidden = !ad || diving; $('#diveBtn').disabled = !!ad || diving;
  if (!diving) lobby.setActivity(ad ? activityFor(ad) : null);
  if (ad) { $('#aJob').textContent = ad.job; $('#aInfo').textContent = `${ad.minutes} min · proof: ${PROOF[ad.proof] || ad.proof}`; $('#aPause').textContent = ad.pausedAt ? 'Resume' : 'Pause'; }
  tick();
  if (openPanel) drawPanel();
}

// ---------- the Judge ----------
// On a breach he summons you once (until you accept the sentence); the Judge button calls him any time.
// The court is its own module, loaded the first time it opens.
const judgedKey = d => 'abyssal-game-court-' + d;
const judged = d => { try { return localStorage.getItem(judgedKey(d)) === '1'; } catch (e) { return false; } };
let autoSummoned = false, court = null;
function courtCtx() {
  const T = D.T, row = (qs, prog) => qs.filter(q => (prog[q.id] || 0) < q.target).map(q => ({ name: q.name, got: prog[q.id] || 0, target: q.target, unit: q.unit }));
  if (T.pen && T.pen.result !== 'sealed') {
    const day = S.days[T.pen.date], qs = (day && day.quests) || S.warden.dailies || [], { prog } = dayProgress(day, qs), missed = row(qs, prog);
    return { mode: 'breach', monster: T.pen.monster, date: T.pen.date, missed, total: qs.length, doneN: qs.length - missed.length, left: timeLeft() };
  }
  const missed = row(T.qs, T.prog);
  return { mode: T.all || !T.qs.length ? 'clear' : 'warn', missed, total: T.qs.length, doneN: T.qs.length - missed.length, left: timeLeft() };
}
async function summon(gate) {
  const ctx = courtCtx();
  try { court = court || await import('./scene/judge.js'); } catch (e) { toast('[System] The Judge did not answer', String(e && e.message || e), true); return; }
  court.openCourt(ctx, {
    gate, pause: on => lobby.setPaused(on),
    onAccept: () => {
      if (ctx.mode !== 'breach') return;
      try { localStorage.setItem(judgedKey(ctx.date), '1'); } catch (e) { /* blocked */ }
      toast('[System] Sentence accepted', 'One dive of 45 minutes or more before midnight. Go.', true);
    },
  });
}
$('#judgeBtn').addEventListener('click', () => summon(false));

// ---------- panels ----------
function drawPanel() {
  const body = $('#pBody');
  if (openPanel === 'quests') {
    $('#pTitle').textContent = "[Daily quest] Warden's training";
    const T = D.T;
    body.innerHTML = T.qs.map(q => {
      const v = T.prog[q.id] || 0, done = v >= q.target, step = stepFor(q);
      return `<div class="q${done ? ' done' : ''}"><div class="stat" title="${esc(STATS[q.stat])}">${esc(q.stat)}</div>
        <div><div class="nm">${esc(q.name)}</div><div class="pg">${num(v)} / ${num(q.target)} ${esc(q.unit)} · +${q.xp} m${done ? ' · Cleared' : ''}</div><div class="bar"><i style="width:${Math.min(100, v / q.target * 100)}%"></i></div></div>
        <div class="qb">${done ? '' : `<button data-start="${esc(q.id)}" class="startq" ${S.warden.activeDive ? 'disabled' : ''}>Start</button>`}<button data-q="${esc(q.id)}" data-a="-${step}" aria-label="Remove ${step}">−</button><button data-q="${esc(q.id)}" data-a="${step}">+${step}</button>${done ? '' : `<button data-q="${esc(q.id)}" data-a="done">Done</button>`}</div></div>`;
    }).join('') + `<p class="pnote">Clear all ${T.qs.length} before midnight to descend. Miss one and something gets loose.</p><button id="editQuests" class="editq">Edit quests</button>`;
  } else if (openPanel === 'forge') {
    $('#pTitle').textContent = '[Forge] Armor';
    const own = S.warden.owned;
    body.innerHTML = ARMOR.map((a, i) => {
      const reached = D.zi >= a.zone && (!a.streak || D.best >= a.streak), owned = own.includes(i), eq = (S.warden.armor || 0) === i;
      const need = Math.max(0, a.cost - D.pearls), req = `Rank ${ZONES[a.zone].rank}${a.streak ? ' + ' + a.streak + '-day streak' : ''}`;
      const act = eq ? '<span class="tag on">Equipped</span>' : owned ? `<button data-eq="${i}">Equip · free</button>`
        : reached ? `<button data-forge="${i}" ${need ? 'disabled' : ''}>Forge · ${num(a.cost)}</button>` : `<span class="tag">${req}</span>`;
      const status = owned ? 'Forged' : !reached ? `Needs ${req} and ${num(a.cost)} pearls` : need ? `Reached · ${num(need)} more pearls needed` : `Ready · you'll have ${num(D.pearls - a.cost)} pearls left`;
      return `<div class="tierl${reached || owned ? '' : ' locked'}${previewing === i ? ' pv' : ''}" data-tier="${i}" tabindex="0"><div class="sw" style="background:linear-gradient(135deg,${a.plate},${a.suit})"><i style="background:${a.glow};box-shadow:0 0 8px ${a.glow}"></i></div>
        <div><b>Tier ${a.tier} · ${esc(a.name)}</b><small>${esc(a.note)}</small><small class="tst${need && reached && !owned ? ' short' : ''}">${status}</small></div>${act}</div>`;
    }).join('');
    body.insertAdjacentHTML('afterbegin', `<div class="purse"><b>${num(D.pearls)}</b> pearls to spend<small>Each tier needs its rank first, then the pearls. Forging spends them; swapping between sets you own is free.</small></div>`);
    body.insertAdjacentHTML('beforeend', `<details class="how"><summary>How pearls and levels work</summary>
      <p><b>Pearls</b> (spent at the Forge): +10 per cleared daily quest, +15 for clearing every quest in a day, +1 per 10 minutes of passed dives. Breaches never take pearls.</p>
      <p><b>Levels</b> come from depth, not pearls: one level every 250 m. Depth: each quest's metres when cleared, +30 m and a streak bonus for a full day, +1 m per 4 minutes of passed dives. A breach costs 200 m.</p>
      <p><b>Ranks</b> are depth zones: E 0 m, D 200 m, C 1,000 m, B 4,000 m, A 6,000 m, S 11,000 m.</p></details>`);
  }
}
document.querySelectorAll('.menu [data-open]').forEach(b => b.addEventListener('click', () => {
  openPanel = openPanel === b.dataset.open ? null : b.dataset.open;
  document.querySelectorAll('.menu [data-open]').forEach(x => x.setAttribute('aria-pressed', x.dataset.open === openPanel));
  if (openPanel !== 'forge') endPreview();
  $('#panel').hidden = !openPanel; lobby.setShift(!!openPanel); if (openPanel) drawPanel();
}));
// Forge preview: hover or focus a tier to try it on; the Warden turns slowly so you see every side.
function showPreviewLabel() { const a = ARMOR[previewing]; $('#tier').textContent = 'Preview · Tier ' + a.tier; $('#armorName').textContent = a.name + ' set'; }
function startPreview(i) {
  if (previewing === i) return; previewing = i; lobby.setArmor(ARMOR[i]); lobby.setTurntable(true); showPreviewLabel();
  document.querySelectorAll('.tierl').forEach(r => r.classList.toggle('pv', +r.dataset.tier === i));
}
function endPreview() {
  if (previewing === null) return; previewing = null; const a = armorNow(); lobby.setArmor(a); lobby.setTurntable(false);
  $('#tier').textContent = 'Tier ' + a.tier; $('#armorName').textContent = a.name + ' set'; document.querySelectorAll('.tierl.pv').forEach(r => r.classList.remove('pv'));
}
$('#pBody').addEventListener('pointerover', e => { const r = e.target.closest('[data-tier]'); if (r) startPreview(+r.dataset.tier); });
$('#pBody').addEventListener('focusin', e => { const r = e.target.closest('[data-tier]'); if (r) startPreview(+r.dataset.tier); });
$('#panel').addEventListener('pointerleave', endPreview);
$('#pClose').addEventListener('click', () => { endPreview(); openPanel = null; $('#panel').hidden = true; lobby.setShift(false); document.querySelectorAll('.menu [data-open]').forEach(x => x.setAttribute('aria-pressed', false)); });
$('#pBody').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'editQuests') { editQuests(); return; }
  if (b.dataset.start) { startQuest(b.dataset.start); return; }
  if (b.dataset.q) {
    const t = today(), day = S.days[t] || (S.days[t] = { date: t, quests: S.warden.dailies.map(q => ({ ...q })), manual: {}, dives: {} });
    const q = day.quests.find(x => x.id === b.dataset.q); if (!q) return;
    const { prog } = dayProgress(day, day.quests), man = +day.manual[q.id] || 0, dives = prog[q.id] - man;
    let v = b.dataset.a === 'done' ? q.target - dives : man + Number(b.dataset.a); v = Math.max(-dives, v);
    const was = prog[q.id] >= q.target; day.manual[q.id] = v; commit();
    if (!was && v + dives >= q.target) { toast('[Quest cleared] ' + q.name, '+' + q.xp + ' m · ' + STATS[q.stat] + ' +1'); lobby.celebrate(); }
  } else if (b.dataset.forge) {
    const i = +b.dataset.forge, a = ARMOR[i]; if (D.pearls < a.cost) return;
    if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = `Spend ${num(a.cost)}?`; b.classList.add('primary'); setTimeout(() => { if (b.isConnected) drawPanel(); }, 4000); return; }
    previewing = null;
    S.warden.spent = (S.warden.spent || 0) + a.cost; S.warden.owned.push(i); S.warden.armor = i; lobby.setArmor(a); commit();
    toast('[Forge] ' + a.name + ' set forged', `${num(a.cost)} pearls spent, ${num(D.pearls)} left. Equipped.`); lobby.celebrate();
  } else if (b.dataset.eq) {
    previewing = null;
    S.warden.armor = +b.dataset.eq; lobby.setArmor(armorNow()); commit();
  }
});
addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#modal').hidden) $('#modal').hidden = true; else $('#pClose').click(); } });

// ---------- accept a quest ----------
$('#qProof').innerHTML = Object.entries(PROOF).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
// ---------- starting a daily quest = a dive for it, filled in ----------
let pendingFor = '';
function startQuest(id) {
  const T = D.T, q = T.qs.find(x => x.id === id); if (!q || S.warden.activeDive) return;
  $('#pClose').click(); openQuest(); pendingFor = q.id;
  const left = Math.max(0, q.target - (T.prog[q.id] || 0));
  $('#qJob').value = q.unit === 'min' ? q.name : `${q.name}: ${q.target} ${q.unit}`;
  $('#qMin').value = q.unit === 'min' ? Math.min(600, Math.max(5, Math.ceil(left / 5) * 5)) : 45;
  $('#qFor').value = q.unit === 'min' ? q.id : '';
  $('#qProof').value = q.id === 'build' ? 'code' : q.stat === 'STR' ? 'photo' : q.unit === 'problems' ? 'shot' : 'report';
  syncPresets();
}
// ---------- reporting a sealed dive to the Judge ----------
// For now the Judge takes your written word; checking real proof with AI plugs in here later.
function openReport(d, id) {
  const v = S.days[d]?.dives?.[id]; if (!v || v.status !== 'awaiting' || document.querySelector('.report')) return;
  const w = document.createElement('div'); w.className = 'modal report';
  w.innerHTML = `<form class="win" autocomplete="off"><h2>[Judgment] The door is sealed</h2>
    <p class="hint">You dove for ${v.min} minutes on: <b>${esc(v.job)}</b></p>
    <label for="rpText">Tell the Judge exactly what you finished</label>
    <textarea id="rpText" rows="4" maxlength="600" required placeholder="Finished the login page, 12 tests passing, pushed to GitHub."></textarea>
    <p class="hint">Proof you promised: ${esc(PROOF[v.proof] || v.proof)}. Keep it ready. For now the Judge takes your word.</p>
    <div class="frow"><button type="button" class="danger" data-fail>I didn't finish</button><button type="button" data-later>Later</button><button type="submit" class="primary">Submit to the Judge</button></div></form>`;
  document.body.appendChild(w); setTimeout(() => w.querySelector('#rpText').focus(), 30);
  const close = () => w.remove();
  w.querySelector('[data-later]').onclick = close;
  w.querySelector('[data-fail]').onclick = () => { v.status = 'failed'; close(); commit(); lobby.surfacedEarly(); toast('[Judgment] Failed', 'Nothing counts. The Judge remembers.', true); };
  w.querySelector('form').onsubmit = e => {
    e.preventDefault(); const txt = w.querySelector('#rpText').value.trim(); if (!txt) return;
    v.status = 'passed'; v.report = txt;
    const day = S.days[d], q = v.forQuest && day.quests.find(x => x.id === v.forQuest);
    if (q && q.unit !== 'min') { day.manual = day.manual || {}; day.manual[q.id] = Math.max(+day.manual[q.id] || 0, q.target); }
    close(); commit(); lobby.celebrate();
    toast('[Judgment] Passed', `The door opens. +${Math.floor(v.min / 4)} m${q ? ' · ' + q.name + ' counted' : ''}.`);
  };
}
function openQuest() {
  const qs = S.warden.dailies.filter(q => q.unit === 'min');
  $('#qFor').innerHTML = '<option value="">Nothing (depth only)</option>' + qs.map(q => `<option value="${esc(q.id)}">${esc(q.name)}</option>`).join('');
  $('#modal').hidden = false; setTimeout(() => $('#qJob').focus(), 30); syncPresets();
}
function syncPresets() { const m = +$('#qMin').value; document.querySelectorAll('#qPresets button').forEach(b => b.classList.toggle('on', +b.dataset.m === m)); }
$('#qPresets').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $('#qMin').value = b.dataset.m; syncPresets(); });
$('#qMin').addEventListener('input', syncPresets);
$('#qCancel').addEventListener('click', () => { $('#modal').hidden = true; pendingFor = ''; });
$('#diveBtn').addEventListener('click', openQuest);
$('#questForm').addEventListener('submit', e => {
  e.preventDefault();
  const job = $('#qJob').value.trim(), m = Math.round(+$('#qMin').value);
  if (!job || !(m >= 5 && m <= 600)) { toast('Quest', 'Write the job and pick 5 to 600 minutes.', true); return; }
  S.warden.activeDive = { id: 'v' + Date.now().toString(36), job, minutes: m, proof: $('#qProof').value, qid: $('#qFor').value, forQuest: pendingFor, start: Date.now(), pausedMs: 0, pausedAt: null }; pendingFor = '';
  $('#modal').hidden = true; $('#qJob').value = ''; diving = true; commit();
  diveIntro(S.warden.activeDive);
});

// ---------- the dive animation ----------
// Accepting a quest: the Warden walks off the ledge into the dark, the screen fades into the deep,
// then the lobby returns with the Warden working (typing, or push-ups for workout quests) until time is up.
let diving = false;
const fade = document.createElement('div'); fade.id = 'diveFade'; fade.innerHTML = '<b></b><span></span>'; document.body.appendChild(fade);
function activityFor(ad) { const q = (S.warden.dailies || []).find(x => x.id === ad.qid); return q && q.stat === 'STR' ? 'pushups' : 'typing'; }
async function diveIntro(ad) {
  if (openPanel) $('#pClose').click();
  document.body.classList.add('cine');
  fade.querySelector('b').textContent = '[Dive] Descending to ' + num(D.depth) + ' m';
  fade.querySelector('span').textContent = ad.job;
  await lobby.playDive(() => fade.classList.add('on'));
  diving = false; render();
  setTimeout(() => { fade.classList.remove('on'); document.body.classList.remove('cine'); toast('[Quest accepted]', 'The door seals behind you. Come back with proof.'); }, 700);
}
// Windows notification (Electron shows these as normal desktop notifications)
function notify(title, body) { try { if (Notification.permission === 'granted') new Notification(title, { body }); else if (Notification.permission !== 'denied') Notification.requestPermission(); } catch (e) { /* not available */ } }

// ---------- active dive ----------
const remaining = (ad, now) => ad.minutes * 60000 - (now - ad.start - ((ad.pausedMs || 0) + (ad.pausedAt ? now - ad.pausedAt : 0)));
function tick() {
  const ad = S.warden.activeDive; if (!ad) { document.title = APP_NAME; return; }
  const rem = remaining(ad, Date.now());
  if (rem <= 0) { finishDive(ad); return; }
  const s = Math.ceil(rem / 1000), txt = `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor(s % 3600 / 60))}:${pad2(s % 60)}`;
  $('#aTime').textContent = txt; $('#aBar').style.width = ((1 - rem / (ad.minutes * 60000)) * 100).toFixed(2) + '%';
  document.title = txt + ' · ' + APP_NAME;
}
function finishDive(ad) {
  const d = key(new Date(ad.start + ad.minutes * 60000 + (ad.pausedMs || 0)));
  const day = S.days[d] || (S.days[d] = { date: d, quests: S.warden.dailies.map(q => ({ ...q })), manual: {}, dives: {} });
  day.dives = day.dives || {};
  day.dives[ad.id] = { min: ad.minutes, qid: ad.qid || '', forQuest: ad.forQuest || '', job: ad.job, proof: ad.proof, at: Date.now(), status: 'awaiting' };
  S.warden.activeDive = null; commit(); notify('Dive complete', 'Time is up. Bring your proof to the Judge.');
  toast('[Time complete] The door is sealed', 'Report to the Judge. Nothing counts until it passes.');
  setTimeout(() => openReport(d, ad.id), 900);
}
$('#aPause').addEventListener('click', () => {
  const ad = S.warden.activeDive; if (!ad) return; const n = Date.now();
  if (ad.pausedAt) { ad.pausedMs = (ad.pausedMs || 0) + n - ad.pausedAt; ad.pausedAt = null; } else ad.pausedAt = n; commit();
});
$('#aAbort').addEventListener('click', e => {
  const b = e.currentTarget;
  if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Abandon this dive?'; setTimeout(() => { delete b.dataset.armed; b.textContent = 'Surface early'; }, 4000); return; }
  delete b.dataset.armed; b.textContent = 'Surface early'; S.warden.activeDive = null; commit(); lobby.surfacedEarly();
  toast('[Dive failed]', 'You surfaced early. The deep keeps nothing for cowards.', true);
});

setInterval(tick, 1000);
setInterval(() => { $('#left').textContent = timeLeft(); }, 30000);
let lastDay = today(); setInterval(() => { if (today() !== lastDay) { lastDay = today(); render(); } }, 60000);
// ---------- setup and quest editing ----------
function setup() {
  openQuestSetup({ mode: 'setup', onDone: ({ name, dailies }) => {
    Object.assign(S.warden, { name, dailies, since: today() }); delete S.warden.needsSetup; S.days = {}; commit();
    toast('[System] Contract sealed', `Welcome to the deep, ${name}. Your training starts today.`); lobby.celebrate();
  } });
}
function editQuests() {
  openQuestSetup({ mode: 'edit', name: S.warden.name || '', dailies: S.warden.dailies || [], onDone: ({ name, dailies }) => {
    S.warden.name = name; S.warden.dailies = dailies; const t = today();
    if (S.days[t]) S.days[t].quests = dailies.map(q => ({ ...q }));
    commit(); toast('[System] Training updated', 'Your new quests count from today.');
  } });
}

// ---------- evening reminders: 8 pm and 10:30 pm, if quests are still open ----------
function remind() {
  if (!D || S.warden.needsSetup) return;
  const n = new Date(), mins = n.getHours() * 60 + n.getMinutes(), open = D.T.qs.length - D.T.done.length;
  for (const [at, label] of [[20 * 60, 'evening'], [22 * 60 + 30, 'last']]) {
    const k = 'abyssal-remind-' + today() + '-' + label;
    let sent = false; try { sent = localStorage.getItem(k) === '1'; } catch (e) { /* blocked */ }
    if (mins >= at && open > 0 && !sent) {
      try { localStorage.setItem(k, '1'); } catch (e) { /* blocked */ }
      notify(label === 'last' ? 'Last call, Warden' : 'Quests still open', `${open} quest${open > 1 ? 's' : ''} left and ${timeLeft()} until midnight. Something below is testing its chains.`);
    }
  }
}
setInterval(remind, 60000);

const aw = $('#awaiting'); aw.setAttribute('role', 'button'); aw.tabIndex = 0;
const reportNext = () => { const t = today(), w = Object.entries(S.days[t]?.dives || {}).find(([, v]) => v.status === 'awaiting'); if (w) openReport(t, w[0]); };
aw.addEventListener('click', reportNext); aw.addEventListener('keydown', e => { if (e.key === 'Enter') reportNext(); });
document.querySelector('#pearls').parentElement.title = 'Pearls: +10 per cleared quest, +15 for a full day, +1 per 10 minutes dived. Spent at the Forge on armor.';
document.querySelector('.lv').title = 'Your level comes from depth: one level every 250 m.';
render();
document.title = APP_NAME;
if (S.warden.needsSetup) setup();
if (EDITION === 'personal') connect(S, () => { S.warden.owned = S.warden.owned || [0]; if (previewing === null) lobby.setArmor(armorNow()); render(); });   // changes from the phone
