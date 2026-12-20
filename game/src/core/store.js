// Local save. Each computer (and each family member's install) keeps its own Warden.
// Electron keeps localStorage in the app's user-data folder, so it survives restarts.
import { STARTER, today, derive, ARMOR } from './rules.js';

const KEY = 'abyssal-game-v1';

export function load() {
  try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && o.warden) return o; } catch (e) { /* empty */ }
  return null;
}
export function save(S) {
  try { localStorage.setItem(KEY, JSON.stringify({ warden: S.warden, days: S.days, events: S.events })); } catch (e) { /* full or blocked */ }
  exportForMate(S);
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
