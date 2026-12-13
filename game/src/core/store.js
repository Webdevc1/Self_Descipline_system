// Local save. Each computer (and each family member's install) keeps its own Warden.
// Electron keeps localStorage in the app's user-data folder, so it survives restarts.
import { STARTER, today } from './rules.js';

const KEY = 'abyssal-game-v1';

export function load() {
  try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && o.warden) return o; } catch (e) { /* empty */ }
  return null;
}
export function save(S) {
  try { localStorage.setItem(KEY, JSON.stringify({ warden: S.warden, days: S.days, events: S.events })); } catch (e) { /* full or blocked */ }
}
export function fresh() {
  return {
    warden: { since: today(), dailies: STARTER.map(q => ({ ...q })), activeDive: null, armor: 0, spent: 0, created: Date.now() },
    days: {}, events: {},
  };
}
