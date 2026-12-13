// The setup screen: name + daily quests picked from ready-made lists or written by hand.
// Used once on the family setup's first launch, and by "Edit quests" in both setups.
import { QUEST_PRESETS, STATS, UNITS } from '../core/rules.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STAT_LABEL = { STR: 'Body', INT: 'Mind', CRF: 'Craft', VOI: 'Voice' };

export function openQuestSetup({ mode = 'setup', name = '', dailies = [], onDone, onCancel }) {
  const picked = dailies.map(q => ({ ...q }));
  let cat = QUEST_PRESETS[0].cat;
  const wrap = document.createElement('div'); wrap.className = 'modal qs';
  wrap.innerHTML = `<form class="win qsw" autocomplete="off">
    <h2>${mode === 'setup' ? '[System] A new Warden rises' : '[System] Your daily training'}</h2>
    <p class="hint">${mode === 'setup' ? 'Pick the quests you will do every day. Clear them all before midnight to descend deeper. Miss one, and the Judge comes for you.' : 'Changes apply from today. Progress you already made today is kept.'}</p>
    <label for="qsName">Your name</label><input id="qsName" maxlength="24" required placeholder="Warden" value="${esc(name)}">
    <div class="qsgrid">
      <section>
        <div class="chips" id="qsCats">${QUEST_PRESETS.map(c => `<button type="button" data-cat="${esc(c.cat)}">${esc(c.cat)}</button>`).join('')}</div>
        <div id="qsList" class="qslist"></div>
        <details class="qsc"><summary>Write your own quest</summary>
          <div class="qsrow2"><div class="wide"><label for="qcName">Quest</label><input id="qcName" maxlength="60" placeholder="Practise the guitar"></div>
          <div><label for="qcT">Target</label><input id="qcT" type="number" min="1" value="30"></div>
          <div><label for="qcU">Unit</label><select id="qcU">${UNITS.map(u => `<option>${u}</option>`).join('')}</select></div>
          <div><label for="qcS">Grows</label><select id="qcS">${Object.keys(STAT_LABEL).map(k => `<option value="${k}">${STAT_LABEL[k]}</option>`).join('')}</select></div></div>
          <button type="button" id="qcAdd">Add quest</button>
        </details>
      </section>
      <section class="qsmine"><h3>Your daily quests <span id="qsCount"></span></h3><div id="qsSel"></div>
        <p class="hint" id="qsHint"></p></section>
    </div>
    <div class="frow">${mode === 'edit' ? '<button type="button" id="qsCancel">Cancel</button>' : ''}<button type="submit" class="primary">${mode === 'setup' ? 'Accept the contract' : 'Save quests'}</button></div>
  </form>`;
  document.body.appendChild(wrap);
  const $ = s => wrap.querySelector(s);

  function draw() {
    wrap.querySelectorAll('#qsCats button').forEach(b => b.classList.toggle('on', b.dataset.cat === cat));
    const list = QUEST_PRESETS.find(c => c.cat === cat).quests;
    $('#qsList').innerHTML = list.map(q => {
      const has = picked.some(p => p.id === q.id);
      return `<div class="qsp"><div><b>${esc(q.name)}</b><small>${q.unit === 'times' && q.target === 1 ? 'Once' : q.target + ' ' + esc(q.unit)} a day · grows ${STAT_LABEL[q.stat]}</small></div>
        <button type="button" data-add="${esc(q.id)}" ${has ? 'disabled' : ''}>${has ? 'Added' : 'Add'}</button></div>`;
    }).join('');
    $('#qsSel').innerHTML = picked.length ? picked.map((q, i) => `<div class="qss"><b>${esc(q.name)}</b>
        <input type="number" min="1" value="${q.target}" data-t="${i}" aria-label="Daily target for ${esc(q.name)}"><span>${esc(q.unit)}</span>
        <button type="button" data-rm="${i}" class="danger" aria-label="Remove ${esc(q.name)}">✕</button></div>`).join('')
      : '<p class="hint">No quests yet. Add some from the lists.</p>';
    $('#qsCount').textContent = picked.length ? `(${picked.length})` : '';
    $('#qsHint').textContent = picked.length > 6 ? 'That is a lot for one day. Missing any one of them causes a breach.' : 'Two to five quests is a good start. You can change them any time.';
  }
  wrap.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cat) { cat = b.dataset.cat; draw(); }
    else if (b.dataset.add) { const q = QUEST_PRESETS.flatMap(c => c.quests).find(x => x.id === b.dataset.add); if (q && picked.length < 8) picked.push({ ...q }); draw(); }
    else if (b.dataset.rm) { picked.splice(+b.dataset.rm, 1); draw(); }
    else if (b.id === 'qcAdd') {
      const nm = $('#qcName').value.trim(), t = Math.max(1, Math.round(+$('#qcT').value || 1));
      if (!nm) { $('#qcName').focus(); return; }
      if (picked.length < 8) picked.push({ id: 'c' + Date.now().toString(36), name: nm, target: t, unit: $('#qcU').value, stat: $('#qcS').value, xp: 20 });
      $('#qcName').value = ''; draw();
    } else if (b.id === 'qsCancel') { wrap.remove(); onCancel && onCancel(); }
  });
  wrap.addEventListener('input', e => { const i = e.target.dataset.t; if (i !== undefined) picked[+i].target = Math.max(1, Math.round(+e.target.value || 1)); });
  $('form').addEventListener('submit', e => {
    e.preventDefault();
    if (!picked.length) { $('#qsHint').textContent = 'Pick at least one quest.'; return; }
    const nm = $('#qsName').value.trim() || 'Warden';
    wrap.remove(); onDone({ name: nm, dailies: picked });
  });
  draw(); setTimeout(() => $('#qsName').focus(), 50);
}
