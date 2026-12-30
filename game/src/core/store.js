// Local save. Each computer (and each family member's install) keeps its own Warden.
// Electron keeps localStorage in the app's user-data folder, so it survives restarts.
// With C:\The_5_Seas\quests running it also stays in step with your phone: see connect() below.
import { STARTER, today, derive, ARMOR } from './rules.js';
import { Copy } from './crdt.js';
import { toGame, fromGame } from './model.js';

const KEY = 'abyssal-game-v1';

export function load() {
  try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && o.warden) return o; } catch (e) { /* empty */ }
  return null;
}
export function save(S) {
  try { localStorage.setItem(KEY, JSON.stringify({ warden: S.warden, days: S.days, events: S.events })); } catch (e) { /* full or blocked */ }
  exportForMate(S);
  if (copy) { fromGame(copy, S); keep(); clearTimeout(soon); soon = setTimeout(round, 300); }
}

// A small summary for the Alcom desktop mate (C:\The_5_Seas\alcom-mate): today's quests,
// equipped armor and any running dive. The desktop shell writes it next to the save.
function exportForMate(S) {
  const api = typeof window !== 'undefined' && window.abyssalDesktop;
  if (!api) return;
  try {
    const D = derive(S), T = D.T, a = ARMOR[Math.min(S.warden.armor || 0, ARMOR.length - 1)], ad = S.warden.activeDive;
    api.exportSave(JSON.stringify({
      format: 'abyssal-export-v1', updated: Date.now(), date: today(),
      quests: T ? T.qs.map(q => ({ id: q.id, name: q.name, progress: T.prog[q.id] || 0, target: q.target, unit: q.unit, done: (T.prog[q.id] || 0) >= q.target })) : [],
      armor: { tier: a.tier, name: a.name }, zone: D.zone.name, rank: D.zone.rank, depth: D.depth, level: D.lv, streak: D.streak, pearls: D.pearls,
      activeDive: ad ? { id: ad.id, job: ad.job, minutes: ad.minutes, start: ad.start, pausedMs: ad.pausedMs || 0, pausedAt: ad.pausedAt || null } : null,
    }));
  } catch (e) { /* never break the game over this */ }
}
export function fresh() {
  return {
    warden: { since: today(), dailies: STARTER.map(q => ({ ...q })), activeDive: null, armor: 0, spent: 0, created: Date.now() },
    days: {}, events: {},
  };
}

// ---------- in step with the phone ----------
// The game goes on working with its one big state. Every save is compared with the last one and becomes single changes,
// and changes from the phone are poured back into the same state. crdt.js and model.js are the same files as in quests/page.
const SYNC = 'abyssal-sync-v1';
let copy = null, game = null, tell = () => {}, soon = 0, busy = false;
const keep = () => { try { localStorage.setItem(SYNC, JSON.stringify({ device: copy.device, ...copy.toSave() })); } catch (e) { /* full or blocked */ } };

// Update an object without replacing it: an open report window still holds on to its dive.
function pour(into, from) {
  for (const k of Object.keys(into)) if (!(k in from)) delete into[k];
  for (const [k, v] of Object.entries(from)) {
    const old = into[k];
    if (v && old && typeof v === 'object' && typeof old === 'object' && !Array.isArray(v) && !Array.isArray(old)) pour(old, v); else into[k] = v;
  }
}
// The very first meeting: the laptop and the phone may both have quests and progress already. Nothing is thrown away.
export function firstMeeting(hub, S) {
  if (!hub.warden.since) return S;
  const blank = !Object.keys(S.days || {}).length && !Object.keys(S.events || {}).length && !S.warden.name;
  if (blank) return hub;
  const both = (a, b) => [...a, ...b.filter(q => !a.some(x => x.id === q.id))], h = hub.warden, w = S.warden;
  const out = { warden: { ...w, ...Object.fromEntries(Object.entries(h).filter(([, v]) => v !== null && v !== undefined)) }, days: { ...S.days, ...hub.days }, events: { ...S.events, ...hub.events } };
  Object.assign(out.warden, { since: h.since < w.since ? h.since : w.since, dailies: both(h.dailies, w.dailies || []), owned: [...new Set([...(h.owned || []), ...(w.owned || [])])], spent: (+h.spent || 0) + (+w.spent || 0), armor: Math.max(h.armor || 0, w.armor || 0), activeDive: w.activeDive || h.activeDive });
  for (const d of Object.keys(hub.days)) if (S.days?.[d]) {
    const a = hub.days[d], b = S.days[d], manual = { ...a.manual };
    for (const [id, n] of Object.entries(b.manual || {})) manual[id] = (manual[id] || 0) + (+n || 0);
    out.days[d] = { date: d, quests: both(a.quests, b.quests || []), manual, dives: { ...(b.dives || {}), ...a.dives } };
  }
  return out;
}
async function round() {
  const ask = body => window.abyssalDesktop.quests(body);
  if (busy) return; busy = true;
  try {
    if (!copy) {
      const id = await window.abyssalDesktop.questsDevice(); if (!id) return;            // the hub was never started on this laptop
      let saved = null; try { saved = JSON.parse(localStorage.getItem(SYNC)); } catch (e) { /* empty */ }
      if (saved && saved.device === id) { copy = new Copy(id, saved); fromGame(copy, game); }
      else {
        const c = new Copy(id); let r; do r = await c.sync(ask); while (r.more);
        pour(game, firstMeeting(toGame(c.cells), JSON.parse(JSON.stringify(game)))); fromGame(c, game); copy = c; keep(); tell();
      }
    }
    let r, moved = 0, n = 0;
    do { r = await copy.sync(ask); moved += r.changed.length; if (r.changed.length) pour(game, toGame(copy.cells)); } while (r.more && ++n < 50);
    keep();
    if (moved) { try { localStorage.setItem(KEY, JSON.stringify({ warden: game.warden, days: game.days, events: game.events })); } catch (e) { /* full or blocked */ } exportForMate(game); tell(); }
  } catch (e) { /* the hub is off: everything stays here and goes over later */ } finally { busy = false; }
}
export function connect(S, changed) {
  if (typeof window === 'undefined' || !window.abyssalDesktop || !window.abyssalDesktop.quests) return;
  game = S; tell = changed; round(); setInterval(round, 5000);
}
