// Attacks: group attack, fake & defence coordinator, with reminders before your own sends.
// Plan = targets, sending villages with their speed settings, the sends (attacker → target, landing, kind) and one or more
// landing times. Saved in localStorage and shared as a link (#attacks=<base64 JSON>). Villages are kept by coordinates;
// names come from today's map.sql. All times are server time (time zone set in the plan).
import { $, esc, pad, hms, xyKey, copyWithFeedback } from '../lib/util.js';
import { askConfirm } from '../lib/confirm.js';

const UNITS = {
  1: [['Legionnaire', 6], ['Praetorian', 5], ['Imperian', 7], ['Equites Legati', 16], ['Equites Imperatoris', 14], ['Equites Caesaris', 10], ['Battering ram', 4], ['Fire catapult', 3], ['Senator', 4], ['Settler', 5]],
  2: [['Clubswinger', 7], ['Spearman', 7], ['Axeman', 6], ['Scout', 9], ['Paladin', 10], ['Teutonic Knight', 9], ['Ram', 4], ['Catapult', 3], ['Chief', 4], ['Settler', 5]],
  3: [['Phalanx', 7], ['Swordsman', 6], ['Pathfinder', 17], ['Theutates Thunder', 19], ['Druidrider', 16], ['Haeduan', 13], ['Ram', 4], ['Trebuchet', 3], ['Chieftain', 5], ['Settler', 5]],
  6: [['Slave Militia', 7], ['Ash Warden', 6], ['Khopesh Warrior', 7], ['Sopdu Explorer', 16], ['Anhur Guard', 15], ['Resheph Chariot', 10], ['Ram', 4], ['Stone Catapult', 3], ['Nomarch', 4], ['Settler', 5]],
  7: [['Mercenary', 7], ['Bowman', 6], ['Spotter', 19], ['Steppe Rider', 16], ['Marksman', 15], ['Marauder', 14], ['Ram', 4], ['Catapult', 3], ['Logades', 5], ['Settler', 5]],
  8: [['Hoplite', 6], ['Sentinel', 9], ['Shieldsman', 8], ['Twinsteel Therion', 6], ['Elpida Rider', 16], ['Corinthian Crusher', 9], ['Ram', 4], ['Ballista', 3], ['Ephor', 4], ['Settler', 5]],
};
const unitsOf = tr => UNITS[tr] || UNITS[2];
const ARTS = [[1, 'none'], [1.5, 'great Titan boots ×1.5'], [2, 'small Titan boots ×2'], [3, 'unique Titan boots ×3']];
const BOOTS = [0, 25, 50, 75];
const KIND_COL = { real: '#ff5a5a', fake: '#6ea8ff', support: '#3fdc6e' };
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const CLASH_S = 20;   // two sends from one village closer than this are hard to do in time
const b64e = str => btoa(String.fromCharCode(...new TextEncoder().encode(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));

// a = [x, y, unitIdx, tsLevel, heroGoes(0/1), bootsPct, artifactMult, heroSpeed]
// L = landing times [{id:'A', t:'2026-12-10 22:30:00'}]; s = {k:'ax|ay>tx|ty', l:landing id, c:'real'|'fake'}: one send per pair and landing
// b = the "brush": which landing and kind a click in the grid adds
const atkDefault = () => ({ mode: 'attack', t: [], a: [], s: [], L: [{ id: 'A', t: '' }], tz: 0, map: 1, ml: '', b: { l: 'A', k: 'auto' } });
function atkNorm(p) {
  const o = Object.assign(atkDefault(), p || {});
  o.a = o.a.map(a => { a = a.slice(); while (a.length < 8) a.push([0, 0, 0, 0, 0, 0, 1, 7][a.length]); return a; });
  if (!p || !Array.isArray(p.L) || !p.L.length) o.L = [{ id: 'A', t: String(p && p.land || '') }];   // older plans had one landing time
  o.L = o.L.map((x, i) => ({ id: String(x && x.id || LETTERS[i]), t: String(x && x.t || '') }));
  const ids = new Set(o.L.map(x => x.id));
  const tKind = k => { const t = o.t.find(t => t[0] + '|' + t[1] === String(k).split('>')[1]); return t && t[2] === 'fake' ? 'fake' : 'real'; };   // older plans: kind was per target
  const seen = new Set();
  o.s = o.s.map(x => { const k = typeof x === 'string' ? x : x && x.k; return { k, l: ids.has(x && x.l) ? x.l : o.L[0].id, c: x && (x.c === 'real' || x.c === 'fake') ? x.c : tKind(k) }; })
    .filter(x => x.k && !seen.has(x.k + '@' + x.l) && seen.add(x.k + '@' + x.l));
  if (!o.b || !ids.has(o.b.l)) o.b = { l: o.L[0].id, k: 'auto' };
  if (!['auto', 'real', 'fake'].includes(o.b.k)) o.b.k = 'auto';
  o.t = o.t.map(t => [t[0], t[1], t[2] === 'fake' ? 'fake' : 'real']);   // planned kind: the default for new sends
  if (o.ml && !ids.has(o.ml)) o.ml = '';
  delete o.land; delete o.gap;
  return o;
}

export function initAttacks(TA) {
  const ATK_KEY = TA.SK('attack'), SRV_SPEED = TA.data.troopSpeed;   // troop speed: x1 normal, x2/x3/x5 twice as fast, x10 four times
  let atk = atkDefault(); try { atk = atkNorm(JSON.parse(localStorage.getItem(ATK_KEY) || 'null')); } catch (e) { /* new plan */ }
  const save = () => { try { localStorage.setItem(ATK_KEY, JSON.stringify(atk)); } catch (e) { /* full */ } };
  const isDef = () => atk.mode === 'defence';
  const msg = (cls, text) => { $('aMsg').className = 'pmsg ' + cls; $('aMsg').textContent = text; };

  // a plan opened from a link (#attacks=…) replaces the saved one, after asking if that one has content
  async function fromLink(b) {
    let p = null; try { p = JSON.parse(b64d(b)); } catch (e) { /* damaged */ }
    history.replaceState(null, '', location.pathname + location.search + '#attacks');
    if (!p || !Array.isArray(p.t)) { msg('err', 'This plan link is damaged; your own plan was kept.'); return; }
    const theirs = atkNorm(p);
    if (JSON.stringify(atk) !== JSON.stringify(theirs) && (atk.t.length || atk.a.length)
      && !await askConfirm('Open the plan from this link? It replaces the plan saved in this browser.', { title: 'Open shared plan?', ok: 'Open it' })) return;
    atk = theirs; save();
    msg('ok', `Plan loaded from the link: ${atk.t.length} targets, ${atk.a.length} sending villages, ${atk.s.length} sends.`);
    render();
  }

  // ----- villages and travel -----
  const vLabel = (x, y) => { const v = TA.villageAt(x, y); return v ? { name: v[4], player: v[5], ally: v[6], tribe: v[3], pop: v[7] } : { name: '?', player: '', ally: '', tribe: 0, pop: 0 }; };
  function addTargets(list) { for (const { x, y } of list) if (!atk.t.some(t => t[0] === x && t[1] === y)) atk.t.push([x, y, isDef() ? 'support' : 'real']); save(); render(); }
  function addSources(list) {
    for (const { x, y } of list) if (!atk.a.some(a => a[0] === x && a[1] === y)) {
      const slow = unitsOf(vLabel(x, y).tribe).findIndex(u => u[1] === 3);
      atk.a.push([x, y, isDef() ? 0 : Math.max(0, slow), 0, 0, 0, 1, 7]);
    }
    save(); render();
  }
  TA.buildPicker('tPick', addTargets); TA.buildPicker('sPick', addSources);
  const findA = k => atk.a.find(a => xyKey(a[0], a[1]) === k.split('>')[0]);
  const findT = k => atk.t.find(t => xyKey(t[0], t[1]) === k.split('>')[1]);
  // speed in fields/hour of what is sent: the slowest unit with a count (or the village's default unit), and the hero if he goes
  function sendSpeed(a, u, hero) {
    const us = unitsOf(vLabel(a[0], a[1]).tribe); let v = Infinity;
    (u || []).forEach((n, i) => { if (n > 0 && us[i]) v = Math.min(v, us[i][1]); });
    if (v === Infinity) v = (us[a[2]] || us[0])[1];
    if (hero) v = Math.min(v, +a[7] || 7);
    return v;
  }
  function travelSec(a, t, u, hero) {
    const d = Math.hypot(a[0] - t[0], a[1] - t[1]), v = sendSpeed(a, u, hero) * SRV_SPEED * (+a[6] || 1), f = 1 + (+a[3] || 0) * 0.2 + (hero ? (+a[5] || 0) / 100 : 0);
    return Math.round((d <= 20 ? d / v : 20 / v + (d - 20) / (v * f)) * 3600);
  }

  // ----- times -----
  const tzMs = () => (+atk.tz || 0) * 36e5;
  // this computer's clock for the same moment; the date is added when it is another day than on the server
  const locFmt = ms => {
    const d = new Date(ms), sd = new Date(ms + tzMs());
    const day = d.getDate() !== sd.getUTCDate() ? `${pad(d.getDate())}.${pad(d.getMonth() + 1)}. ` : '';
    return day + `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };
  const srvFmt = (ms, withDate) => { const d = new Date(ms + tzMs()); return (withDate ? `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ` : '') + `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; };
  function parseLand(str) {
    const t = (str || '').trim(); if (!t) return null; let m;
    if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/))) return Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - tzMs();
    if ((m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})\.?,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/))) return Date.UTC(+m[3] < 100 ? 2000 + +m[3] : +m[3], m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0)) - tzMs();
    if ((m = t.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/))) {
      const n = new Date(Date.now() + tzMs());
      let ms = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), +m[1], +m[2], +(m[3] || 0)) - tzMs();
      if (ms < Date.now()) ms += 864e5;
      return ms;
    }
    return NaN;
  }
  const landOf = id => parseLand((atk.L.find(x => x.id === id) || {}).t);
  const landTxt = id => { const L = landOf(id); return L > 0 ? srvFmt(L) : 'no time'; };
  const sendKey = (a, t) => xyKey(a[0], a[1]) + '>' + xyKey(t[0], t[1]);
  const unitTxt = a => { const us = unitsOf(vLabel(a[0], a[1]).tribe); return (us[a[2]] || us[0])[0] + (a[4] ? ' + hero' : ''); };
  function attackRows() {
    const rows = [], D = isDef();
    atk.s.forEach((s, idx) => {
      const a = findA(s.k), t = findT(s.k); if (!a || !t) return;
      const L = landOf(s.l), tr = travelSec(a, t, null, a[4]), land = L > 0 ? L : null;
      rows.push({ idx, s, a, t, A: vLabel(a[0], a[1]), T: vLabel(t[0], t[1]), tr, lid: s.l, d: Math.hypot(a[0] - t[0], a[1] - t[1]), kind: D ? 'support' : s.c, land, send: land != null ? land - tr * 1000 : null });
    });
    rows.sort((x, y) => (x.send ?? 0) - (y.send ?? 0) || y.tr - x.tr || x.A.player.localeCompare(y.A.player));
    const last = new Map();   // per sending village: sends too close together
    for (const r of rows) {
      if (r.send == null) continue;
      const k = xyKey(r.a[0], r.a[1]), p = last.get(k);
      if (p && r.send - p.send < CLASH_S * 1000) { r.clash = p; p.clash = p.clash || r; }
      last.set(k, r);
    }
    return rows;
  }
  // earliest possible landing for one landing time: now + the longest travel time among its sends
  function earliest(lid, rows) {
    rows = (rows || attackRows()).filter(r => r.lid === lid); if (!rows.length) return null;
    const r = rows.reduce((m, x) => x.tr > m.tr ? x : m);
    return { ms: Math.ceil((Date.now() + r.tr * 1000) / 1000) * 1000, r };
  }

  // ----- rendering -----
  const aOpen = new Set();   // villages whose speed settings are open; not saved
  const two = (a, b) => `${a}<br><span class="tr">${b}</span>`;
  const emptyRow = (n, txt) => `<tr><td colspan="${n}"><div class="aempty">${txt}</div></td></tr>`;
  const lidTag = (id, kind) => `<span class="lid${kind ? ' ' + kind : ''}">${esc(id)}</span>`;
  const multiL = () => atk.L.length > 1;
  const brushKind = t => atk.b.k === 'auto' ? (t && t[2] === 'fake' ? 'fake' : 'real') : atk.b.k;
  function speedSum(a) {
    const p = []; if (+a[3]) p.push('TS ' + a[3]); if (a[4]) p.push('hero' + (+a[5] ? ' +' + a[5] + '% boots' : '')); if (+a[6] > 1) p.push('artifact ×' + a[6]);
    return p.join(' · ') || 'no speed bonus';
  }
  function kindCounts(list) {
    const r = list.filter(s => s.c === 'real').length, f = list.length - r;
    return isDef() ? (list.length ? String(list.length) : '<span class="tr">0</span>') : (r ? `<span class="kind real">${r}</span> ` : '') + (f ? `<span class="kind fake">${f}</span>` : '') || '<span class="tr">0</span>';
  }
  function render() {
    const D = isDef();
    $('aMode').value = atk.mode;
    if (document.activeElement !== $('aTz')) $('aTz').value = String(atk.tz);
    $('aMap').checked = !!atk.map;
    $('aML').innerHTML = multiL() ? '<wa-option value="all">all landings</wa-option>' + atk.L.map(x => `<wa-option value="${esc(x.id)}">landing ${esc(x.id)} only</wa-option>`).join('') : '';
    $('aML').value = atk.ml || 'all'; $('aML').hidden = !multiL();
    $('aTH').textContent = D ? 'Villages to defend' : 'Targets'; $('aTN').textContent = D ? 'where the support has to arrive' : 'planned real or fake · single sends can differ';
    $('aSH').textContent = D ? 'Supporting villages' : 'Attacking villages'; $('aSN').textContent = 'the unit sets the speed: the slowest one is picked when you add a village';
    $('aN1').classList.toggle('done', atk.t.length > 0); $('aN2').classList.toggle('done', atk.a.length > 0);
    // targets
    $('tTab').tHead.innerHTML = atk.t.length ? `<tr>${D ? '' : '<th title="Planned kind: what a click in the grid adds when \'As target\' is picked">Plan</th>'}<th>Village</th><th>Player</th><th class="num">Pop</th><th class="num" title="${D ? 'Planned support' : 'Real attacks and fakes planned'}">Sends</th><th></th></tr>` : '';
    $('tTab').tBodies[0].innerHTML = atk.t.map((t, i) => {
      const L = vLabel(t[0], t[1]), ss = atk.s.filter(s => s.k.endsWith('>' + xyKey(t[0], t[1])));
      return `<tr>${D ? '' : `<td><button class="kind ${t[2]}" data-ti="${i}" data-f="kindt" title="Planned kind for new sends: click to switch">${t[2]}</button></td>`}<td>${two(esc(L.name), `<a class="tv" href="${TA.url}/position_details.php?x=${t[0]}&amp;y=${t[1]}" target="_blank" rel="noopener">${t[0]}|${t[1]} ↗</a>`)}</td><td>${two(esc(L.player) || '—', esc(L.ally) || 'no alliance')}</td><td class="num">${L.pop || ''}</td><td class="num">${kindCounts(ss)}</td><td><button class="x" data-ti="${i}" data-f="del" title="Remove this target and its sends">✕</button></td></tr>`;
    }).join('')
      || emptyRow(D ? 5 : 6, D ? 'Pick the villages that need support: alliance → player → village, or type x|y.' : 'Pick enemy villages: alliance → player → village, or type x|y.<br>Each target is planned as <span class="kind real">real</span> or <span class="kind fake">fake</span> (click to switch); single sends can still differ, so one target can get both.');
    // senders
    $('sTab').tHead.innerHTML = atk.a.length ? '<tr><th>Village</th><th>Player</th><th title="The unit sent from this village: it sets the travel speed. The slowest one is picked when you add a village">Unit</th><th>Speed bonuses</th><th class="num">Sends</th><th></th></tr>' : '';
    $('sTab').tBodies[0].innerHTML = atk.a.map((a, i) => {
      const L = vLabel(a[0], a[1]), key = xyKey(a[0], a[1]), ss = atk.s.filter(s => s.k.startsWith(key + '>')), open = aOpen.has(key);
      return `<tr><td>${two(esc(L.name), `${a[0]}|${a[1]}`)}</td><td>${two(esc(L.player), TA.TRIBES[L.tribe]?.[0] || '')}</td>
      <td><select class="sm" data-ai="${i}" data-f="2">${unitsOf(L.tribe).map((u, j) => `<option value="${j}"${+a[2] === j ? ' selected' : ''}>${u[0]} (${u[1]})</option>`).join('')}</select></td>
      <td><button class="sbtn${open ? ' on' : ''}" data-ai="${i}" data-f="open" title="${open ? 'Close' : 'Set Tournament Square, hero, boots and artifact'}"><span class="ic">⚡</span><span class="sl">${speedSum(a)}</span><span class="car">${open ? 'Close ▴' : 'Edit ▾'}</span></button></td>
      <td class="num">${kindCounts(ss)}</td><td><button class="x" data-ai="${i}" data-f="del" title="Remove this village and its sends">✕</button></td></tr>`
        + (open ? `<tr class="adet sdet"><td colspan="6"><div class="fctl">
      <label title="Tournament Square level: +20% per level beyond 20 fields">Tournament Square <input class="sm" type="number" min="0" max="20" data-ai="${i}" data-f="3" value="${a[3]}"></label>
      <label title="Sends from this village take the hero along; boots only count then">Hero goes <input type="checkbox" data-ai="${i}" data-f="4"${a[4] ? ' checked' : ''}></label>
      <label title="Hero's own speed in fields/hour (base, with horse more)">Hero speed <input class="sm" type="number" min="1" step="1" data-ai="${i}" data-f="7" value="${a[7]}"></label>
      <label title="Hero boots: extra speed beyond 20 fields, only when the hero goes">Boots <select class="sm" data-ai="${i}" data-f="5">${BOOTS.map(b => `<option value="${b}"${+a[5] === b ? ' selected' : ''}>${b ? '+' + b + '%' : 'none'}</option>`).join('')}</select></label>
      <label title="Titan boots artifact: multiplies the speed">Artifact <select class="sm" data-ai="${i}" data-f="6">${ARTS.map(([m, l]) => `<option value="${m}"${+a[6] === m ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      </div></td></tr>` : '');
    }).join('')
      || emptyRow(6, D ? 'Add the villages that send support.' : 'Add the villages that attack. Each gets a unit (the slowest by default) and its own speed bonuses.');
    renderLands(); renderRest();
  }
  // everything that depends on the landing times (called while typing a time, without rebuilding the time inputs)
  function renderRest() {
    const ok = atk.s.length > 0 && [...new Set(atk.s.map(s => s.l))].every(id => landOf(id) > 0);
    $('aN3').classList.toggle('done', ok); $('aN4').classList.toggle('done', ok);
    renderBrush(); renderGrid(); renderSchedule(); renderSum(); tickLands(); if (atk.map) paintLater();
  }
  function renderLands() {
    const D = isDef(), one = !multiL();
    $('aLands').innerHTML = atk.L.map(x => `<div class="lrow" data-l="${esc(x.id)}">${lidTag(x.id)}
    <label title="In server time. Formats: 2026-12-10 22:30:00 · 10.12.2026 22:30:00 · 22:30:00 (the next time it's 22:30)">${D ? 'Arrive by' : 'Land at'} <input type="text" data-f="lt" value="${esc(x.t)}" placeholder="2026-12-10 22:30:00"></label>
    <span class="lsum"></span>
    <span class="early" hidden title="Now plus the longest travel time among this landing's sends: the soonest they can all arrive together">Earliest <b class="eT"></b> <span class="tr eW"></span> <button data-f="use" title="Set this landing to the first full minute after the earliest possible">Use</button></span>
    <span class="warn eL"></span>${one ? '' : `<button class="x" data-f="dell" title="Remove landing ${esc(x.id)} and its sends">✕</button>`}</div>`).join('')
      + (atk.L.length < LETTERS.length ? '<button class="addl" data-f="addl" title="Another landing time in the same plan, e.g. a second strike 15 minutes later">+ Add landing time</button>' : '');
  }
  function tickLands() {
    const rows = attackRows(), now = Date.now();
    for (const el of $('aLands').querySelectorAll('.lrow')) {
      const id = el.dataset.l, L = landOf(id), mine = rows.filter(r => r.lid === id), E = earliest(id, rows);
      el.querySelector('.lsum').innerHTML = mine.length ? kindCounts(mine.map(r => r.s)) + ` <span class="tr">send${mine.length > 1 ? 's' : ''}</span>` : '<span class="tr">no sends yet</span>';
      const ee = el.querySelector('.early'); ee.hidden = !E;
      if (E) { ee.querySelector('.eT').textContent = srvFmt(E.ms, true); ee.querySelector('.eW').textContent = `longest: ${E.r.A.name} → ${E.r.T.name}, ${hms(E.r.tr)}`; }
      const late = L > 0 ? mine.filter(r => r.send < now).length : 0;
      el.querySelector('.eL').textContent = Number.isNaN(L) ? 'time not understood' : late ? `${late} send${late > 1 ? 's' : ''} already too late` : '';
      el.classList.toggle('on', atk.b.l === id && multiL());
    }
  }
  function renderBrush() {
    const D = isDef();
    $('aBrush').hidden = !atk.t.length || !atk.a.length;
    $('aBrush').innerHTML = '<span class="bl">Click a cell to add</span>'
      + (multiL() ? `<span class="seg" id="aBL">${atk.L.map(x => `<button data-bl="${esc(x.id)}" class="${atk.b.l === x.id ? 'on' : ''}" title="Sends you add now land at ${esc(landTxt(x.id))}">${lidTag(x.id)} ${esc(landTxt(x.id))}</button>`).join('')}</span>` : '')
      + (D ? '' : `<span class="seg" id="aBK"><button data-bk="auto" class="${atk.b.k === 'auto' ? 'on' : ''}" title="Real or fake as planned for the target">As target</button><button data-bk="real" class="${atk.b.k === 'real' ? 'on' : ''}">Real</button><button data-bk="fake" class="${atk.b.k === 'fake' ? 'on' : ''}">Fake</button></span>`)
      + `<span class="tr">${D ? 'support' : atk.b.k === 'auto' ? 'a send as planned for the target' : 'a ' + atk.b.k + ' send'}${multiL() ? ' landing at ' + esc(landTxt(atk.b.l)) + ' (' + esc(atk.b.l) + ')' : ''} · click again to remove${D ? '' : ', or with the other kind to switch it'}</span>`;
  }
  function renderSum() {
    const rows = attackRows(), now = Date.now(), D = isDef(), nx = rows.find(r => r.send != null && r.send >= now);
    const st = (v, l, c = '', t = '') => `<div class="st ${c}"${t ? ` title="${esc(t)}"` : ''}><span>${l}</span><b>${v}</b></div>`;
    const real = rows.filter(r => r.kind === 'real').length, fake = rows.filter(r => r.kind === 'fake').length, clash = rows.filter(r => r.clash).length;
    const tooEarly = atk.L.filter(x => { const L = landOf(x.id), E = earliest(x.id, rows); return L > 0 && E && L < E.ms; }).map(x => x.id);
    const lands = atk.L.map(x => { const L = landOf(x.id); return (multiL() ? x.id + ' ' : '') + (L > 0 ? srvFmt(L) : '—'); }).join(' · ');
    $('aSum').innerHTML = st(atk.t.length, D ? 'To defend' : 'Targets', atk.t.length ? '' : 'off') + st(atk.a.length, D ? 'Supporting' : 'Villages', atk.a.length ? '' : 'off')
      + st(atk.s.length + (!D && atk.s.length ? `<small>${real} real · ${fake} fake</small>` : ''), 'Sends', atk.s.length ? '' : 'off')
      + st(lands, D ? (multiL() ? 'Arrivals' : 'Arrive by') : (multiL() ? 'Landings' : 'Lands at'), atk.L.some(x => landOf(x.id) > 0) ? (tooEarly.length ? 'bad' : '') : 'off',
        tooEarly.length ? `Earlier than possible (${tooEarly.join(', ')}): some sends would have to leave in the past` : atk.L.map(x => x.id + ': ' + (landOf(x.id) > 0 ? srvFmt(landOf(x.id), true) : 'not set')).join('\n'))
      + (clash ? st(clash, 'Tight sends', 'bad', `Sends from the same village less than ${CLASH_S} s apart: marked ⚠ in the schedule`) : '')
      + st(nx ? hms((nx.send - now) / 1000) : '—', 'Next send in', nx ? 'hot' : 'off', nx ? `${nx.A.player}: ${nx.A.name} → ${nx.T.name}, at ${srvFmt(nx.send, true)}` : '')
      + st(srvFmt(now), 'Server time', '', srvFmt(now, true) + ' (UTC' + ((+atk.tz || 0) >= 0 ? '+' : '') + (+atk.tz || 0) + ')');
  }
  function renderGrid() {
    const now = Date.now(), D = isDef(), bl = atk.b.l, L = landOf(bl), many = multiL();
    if (!atk.t.length || !atk.a.length) {
      $('aGridNote').innerHTML = `<div class="aempty">Add at least one ${D ? 'village to defend' : 'target'} (1) and one ${D ? 'supporting' : 'attacking'} village (2).<br>A grid of travel times appears here; click a cell to plan that send.</div>`;
      $('aGrid').tHead.innerHTML = ''; $('aGrid').tBodies[0].innerHTML = ''; return;
    }
    $('aGridNote').innerHTML = `<div class="legend"><span>Travel time with the village's unit · distance in fields${L > 0 ? ` · when to send for ${many ? 'landing ' + esc(bl) : 'the set time'}` : ''}</span>${D ? '<span class="kind support">planned</span>' : '<span class="kind real">real</span><span class="kind fake">fake</span>'}${many ? `<span>${lidTag('A', 'real')}${lidTag('B', 'fake')} sends in each landing</span>` : ''}${L > 0 ? '<span style="opacity:.45">greyed: too late</span>' : '<span>set a time to see when to send</span>'}</div>`;
    const by = new Map(); for (const s of atk.s) { if (!by.has(s.k)) by.set(s.k, []); by.get(s.k).push(s); }
    $('aGrid').tHead.innerHTML = '<tr><th></th>' + atk.t.map(t => { const T = vLabel(t[0], t[1]); return `<th class="tg">${D ? '' : `<span class="kind ${t[2]}">${t[2]}</span><br>`}<b>${esc(T.name)}</b><br><span class="tr">${t[0]}|${t[1]} · ${esc(T.player)}</span></th>`; }).join('') + '</tr>';
    $('aGrid').tBodies[0].innerHTML = atk.a.map(a => {
      const A = vLabel(a[0], a[1]);
      return `<tr><td><b>${esc(A.name)}</b> <span class="tr">${a[0]}|${a[1]}</span><br><span class="tr">${esc(A.player)} · ${esc(unitTxt(a))}</span></td>` + atk.t.map(t => {
        const tr = travelSec(a, t, null, a[4]), k = sendKey(a, t), send = L > 0 ? L - tr * 1000 : null, late = send != null && send < now, ss = by.get(k) || [], cur = ss.find(s => s.l === bl);
        const tags = many && ss.length ? ' ' + atk.L.filter(x => ss.some(s => s.l === x.id)).map(x => lidTag(x.id, D ? 'support' : ss.find(s => s.l === x.id).c)).join('') : '';
        const bk = brushKind(t), tip = cur ? (D || cur.c === bk ? 'click to remove' : `click to make it ${bk}`) : 'click to add a ' + (D ? 'support' : bk) + ' send' + (many ? ' for landing ' + bl : '');
        return `<td class="cell${cur ? ' ' + (D ? 'support' : cur.c) : (ss.length ? ' other' : '')}${late ? ' late' : ''}" data-k="${k}" title="${esc(A.name)} → ${esc(vLabel(t[0], t[1]).name)}: ${esc(tip)}"><b>${hms(tr)}</b>${tags}<br><span class="s">${Math.hypot(a[0] - t[0], a[1] - t[1]).toFixed(1)} f${send != null ? ' · send ' + srvFmt(send, srvFmt(send, true).slice(0, 10) !== srvFmt(L, true).slice(0, 10)) : ''}</span></td>`;
      }).join('') + '</tr>';
    }).join('');
  }
  function renderSchedule() {
    const rows = attackRows(), now = Date.now(), D = isDef(), many = multiL(), nx = rows.find(r => r.send != null && r.send >= now), nc = (D ? 9 : 10) + (many ? 1 : 0);
    renderRem(rows);
    $('aSched').tHead.innerHTML = rows.length ? `<tr><th title="Tick your own sends: a browser notification comes ${remLead()} min before each one"><input type="checkbox" data-f="remall"${rows.every(r => remOn.has(remId(r))) ? ' checked' : ''} title="Tick or untick all"> 🔔</th><th>Send at</th>${many ? '<th>Landing</th>' : ''}<th>From</th><th>Unit</th>${D ? '' : '<th>Kind</th>'}<th>To</th><th class="num" title="Distance in fields">Dist.</th><th>Travel</th><th>${D ? 'Arrives' : 'Lands'}</th><th></th></tr>` : '';
    $('aSched').tBodies[0].innerHTML = rows.map(r => {
      const cls = [r.send != null && r.send < now ? 'past' : '', r === nx ? 'next' : '', r.clash ? 'clash' : ''].filter(Boolean).join(' ');
      const cw = r.clash ? ` <span class="warn" title="This village also sends at ${srvFmt(r.clash.send)} (to ${esc(r.clash.T.name)}): less than ${CLASH_S} s apart">⚠</span>` : '';
      const mine = remOn.has(remId(r));
      return `<tr class="${cls}${mine ? ' mine' : ''}"><td class="bell"><input type="checkbox" data-f="rem" data-id="${esc(remId(r))}"${mine ? ' checked' : ''} title="${r.send != null ? 'Reminder at ' + srvFmt(r.send - remLead() * 60000, true) + ' (server time)' : 'Notify me ' + remLead() + ' min before this send'}"></td><td>${r.send != null ? two(`<b>${srvFmt(r.send, true)}</b> <span class="tr" title="Your local time (this computer's clock)">(${locFmt(r.send)} local)</span>${cw}`, `<span class="cd" data-send="${r.send}">${r.send < now ? 'missed' : 'in ' + hms((r.send - now) / 1000)}</span>`) : '<span class="tr">set a time</span>'}</td>
      ${many ? `<td>${lidTag(r.lid)} <span class="tr">${esc(landTxt(r.lid))}</span></td>` : ''}
      <td>${two(`${esc(r.A.name)} <span class="tr">${r.a[0]}|${r.a[1]}</span>`, esc(r.A.player))}</td><td>${esc(unitTxt(r.a))}</td>${D ? '' : `<td><span class="kind ${r.kind}">${r.kind}</span></td>`}
      <td>${two(`${esc(r.T.name)} <span class="tr">${r.t[0]}|${r.t[1]}</span>`, esc(r.T.player))}</td><td class="num">${r.d.toFixed(1)}</td><td>${hms(r.tr)}</td><td>${r.land != null ? srvFmt(r.land) : ''}</td>
      <td><button class="x" data-si="${r.idx}" data-f="del" title="Remove this send">✕</button></td></tr>`;
    }).join('')
      || emptyRow(nc, 'No sends yet. Click cells in the grid (3) to plan them.');
    const players = [...new Set(rows.map(r => r.A.player))].sort();
    $('aMsgs').hidden = !rows.length;
    $('aCopy').innerHTML = rows.length ? `<button data-p="*" class="primary">Copy all (${rows.length})</button>` + players.map(p => `<button data-p="${esc(p)}">${esc(p)} (${rows.filter(r => r.A.player === p).length})</button>`).join('') : '';
  }
  function message(player) {
    const D = isDef(), rows = attackRows().filter(r => player === '*' || r.A.player === player), tz = +atk.tz || 0;
    const out = [`${D ? 'Defence' : 'Attack'} plan${player === '*' ? '' : ' for ' + player} · server time (UTC${tz >= 0 ? '+' : ''}${tz})`];
    for (const x of atk.L) {
      const mine = rows.filter(r => r.lid === x.id); if (!mine.length) continue;
      const L = landOf(x.id);
      out.push('', `${multiL() ? 'Landing ' + x.id + ': ' : ''}${D ? 'arrive by' : 'land at'} ${L > 0 ? srvFmt(L, true) : '(no time set)'}`);
      for (const r of mine) out.push([r.send != null ? 'Send ' + srvFmt(r.send, true) : 'Travel ' + hms(r.tr), D ? 'SUPPORT' : r.kind.toUpperCase(),
        `from ${r.A.name} (${r.a[0]}|${r.a[1]})${player === '*' ? ' [' + r.A.player + ']' : ''}`, `to ${r.T.name} (${r.t[0]}|${r.t[1]}) ${r.T.player}`,
        unitTxt(r.a), `${r.d.toFixed(1)} fields`, `travel ${hms(r.tr)}`].join(' · '));
    }
    return out.join('\n');
  }

  // ----- reminders: a browser notification some minutes before each send you tick -----
  // Personal, kept in this browser only (not in the plan link). Works while this page is open in a tab.
  const REM_KEY = TA.SK('remind');
  const rem = { on: [], lead: 10 }; try { Object.assign(rem, JSON.parse(localStorage.getItem(REM_KEY) || '{}')); } catch (e) { /* none */ }
  const remOn = new Set(rem.on), remDone = new Set();   // reminded in this page only: after a reload a send that is still due reminds again
  const remId = r => r.s.k + '@' + r.lid, remLead = () => Math.max(1, Math.min(120, +rem.lead || 10));
  const canNotify = () => 'Notification' in window;
  function remSave() { rem.on = [...remOn]; delete rem.done; try { localStorage.setItem(REM_KEY, JSON.stringify(rem)); } catch (e) { /* full */ } }
  function remNextTxt(rows) {
    const now = Date.now(), lead = remLead() * 60000;
    const mine = (rows || attackRows()).filter(r => r.send != null && remOn.has(remId(r)) && r.send > now);
    if (!mine.length) return remOn.size ? '<span class="warn">no ticked send ahead</span>' : '';
    const r = mine[0], at = r.send - lead;
    return at <= now ? `<b class="warn">🔔 reminding now: send at ${srvFmt(r.send, true).slice(11)}</b>` : `<b>next reminder ${srvFmt(at, true).slice(11)}</b> <span class="tr">in ${hms((at - now) / 1000)} · for the send at ${srvFmt(r.send, true).slice(11)}</span>`;
  }
  function renderRem(rows) {
    const n = rows.filter(r => remOn.has(remId(r))).length, perm = canNotify() ? Notification.permission : 'none', players = [...new Set(rows.map(r => r.A.player))].sort();
    if (!rows.length) { $('aRem').innerHTML = ''; return; }
    const state = perm === 'granted' ? '<span class="ok">✓ notifications on</span>'
      : perm === 'denied' ? '<span class="warn" title="Allow notifications for this site in the browser\'s site settings (the icon left of the address)">⚠ notifications blocked in this browser</span>'
        : perm === 'none' ? '<span class="warn">this browser has no notifications: an alert in the page is used</span>'
          : '<button data-f="perm" class="primary">Turn on notifications</button>';
    $('aRem').innerHTML = `<span>🔔 Remind me <input class="sm" type="number" min="1" max="120" data-f="lead" value="${remLead()}"> min before the sends I tick</span>${state}
    <span class="tr">${n ? n + ' ticked' : 'none ticked'} · keep this page open in a tab</span><span id="aRemNext">${remNextTxt(rows)}</span>
    ${players.length > 1 ? `<select data-f="pl"><option value="">tick all of a player…</option>${players.map(p => `<option value="${esc(p)}">${esc(p)} (${rows.filter(r => r.A.player === p).length})</option>`).join('')}</select>` : ''}
    <button data-f="test" class="ghost" title="Show a test reminder now: banner, sound and system notification">Test</button><div class="pmsg" id="aRemOut" hidden style="flex-basis:100%;margin:2px 0 0"></div>`;
  }
  function remAsk() { if (canNotify() && Notification.permission === 'default') Notification.requestPermission().then(() => renderSchedule()).catch(() => {}); }
  // Every reminder shows a banner in the page with a short sound, and also a system notification when allowed.
  // The operating system can still hide the notification (Mac: System Settings → Notifications → the browser; Focus / Do Not Disturb), so the banner is the safe part.
  function remBeep() {
    try {
      const C = new (window.AudioContext || window.webkitAudioContext)(), t = C.currentTime;
      [0, .25, .5].forEach(d => {
        const o = C.createOscillator(), g = C.createGain(); o.frequency.value = 880;
        g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(.25, t + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d + .2);
        o.connect(g).connect(C.destination); o.start(t + d); o.stop(t + d + .22);
      });
      setTimeout(() => C.close(), 1500);
    } catch (_) { /* no sound */ }
  }
  function remBanner(title, body) {
    let box = $('remToast'); if (!box) { box = document.createElement('div'); box.id = 'remToast'; document.body.appendChild(box); }
    const d = document.createElement('div'); d.className = 'rtoast';
    d.innerHTML = `<b>🔔 ${esc(title)}</b><button class="x" title="Close">✕</button><div>${esc(body).replace(/\n/g, '<br>')}</div>`;
    d.querySelector('button').onclick = () => d.remove();
    d.onclick = e => { if (e.target.tagName !== 'BUTTON' && TA.curTab !== 'attacks') TA.setTab('attacks'); };
    box.appendChild(d);
  }
  function remShow(title, body, tag, report) {
    remBanner(title, body); remBeep();
    const say = t => { if (report) report(t); };
    if (!canNotify()) { say('This browser has no system notifications; the banner and sound are used.'); return; }
    if (Notification.permission !== 'granted') { say('System notifications are not allowed for this site (' + Notification.permission + '); the banner and sound are used.'); return; }
    let shown = false;
    try {
      const n = new Notification(title, { body, tag: tag + '-' + Date.now(), requireInteraction: true });
      n.onshow = () => { shown = true; say('The browser sent the system notification. If you did not see it, the operating system hid it: on a Mac open System Settings → Notifications → your browser → Allow notifications (alert style "Persistent" keeps it on screen), and turn off Focus / Do Not Disturb.'); };
      n.onerror = () => say('The browser refused the system notification; the banner and sound still work.');
      n.onclick = () => { window.focus(); if (TA.curTab !== 'attacks') TA.setTab('attacks'); n.close(); };
      setTimeout(() => { if (!shown) say('No confirmation from the browser that the system notification was shown. Check the browser\'s and the operating system\'s notification settings; the banner and sound still work.'); }, 2500);
    } catch (err) { say('System notifications are not available here (' + (err && err.message || err) + '), for example on Android. The banner and sound are used.'); }
  }
  let remTitle = '';
  function remCheck() {
    if (!remOn.size) return;
    const now = Date.now(), lead = remLead() * 60000, due = [];
    for (const r of attackRows()) {
      if (r.send == null || !remOn.has(remId(r))) continue;
      const key = remId(r) + '#' + r.send;
      if (remDone.has(key) || now < r.send - lead || now >= r.send) continue;
      remDone.add(key); due.push(r);
    }
    if (!due.length) return;
    remSave();
    for (const r of due) {
      const m = Math.max(0, Math.round((r.send - now) / 60000));
      remShow(`${isDef() ? 'Support' : r.kind.toUpperCase()} send in ${m} min · ${srvFmt(r.send, true).slice(11)}`,
        `From ${r.A.name} (${r.a[0]}|${r.a[1]}) to ${r.T.name} (${r.t[0]}|${r.t[1]})\n${unitTxt(r.a)} · travel ${hms(r.tr)} · lands ${srvFmt(r.land, true).slice(11)}${r.A.player ? ' · ' + r.A.player : ''}`, remId(r));
    }
    if (!remTitle) { remTitle = document.title; document.title = '🔔 Send soon · ' + remTitle; setTimeout(() => { document.title = remTitle; remTitle = ''; }, 60000); }
  }

  // ----- the map: sender → target arrows, coloured by the send's kind (optionally one landing only) -----
  function drawMap() {
    if (!atk.map || !atk.s.length) return;
    const ctx = TA.ctx, scale = TA.scale, D = isDef(), list = atk.s.filter(s => !atk.ml || s.l === atk.ml), tk = new Map();
    ctx.save(); ctx.lineCap = 'round';
    for (const s of list) {
      const a = findA(s.k), t = findT(s.k); if (!a || !t) continue;
      const kind = D ? 'support' : s.c, tkey = xyKey(t[0], t[1]);
      if (tk.get(tkey) !== 'real' && tk.get(tkey) !== 'support') tk.set(tkey, kind);
      const [x1, y1] = TA.toScreen(a[0], a[1]), [x2, y2] = TA.toScreen(t[0], t[1]), col = KIND_COL[kind] || '#fff';
      const ang = Math.atan2(y2 - y1, x2 - x1), hl = Math.max(7, Math.min(14, scale * 1.2)), r = Math.max(3, scale * .6);
      const ex = x2 - Math.cos(ang) * r, ey = y2 - Math.sin(ang) * r;
      ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.setLineDash(kind === 'fake' ? [6, 4] : []); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(ex, ey);
      ctx.lineTo(ex - hl * Math.cos(ang - .4), ey - hl * Math.sin(ang - .4)); ctx.lineTo(ex - hl * Math.cos(ang + .4), ey - hl * Math.sin(ang + .4)); ctx.closePath(); ctx.fill();
    }
    for (const t of atk.t) {
      const [x, y] = TA.toScreen(t[0], t[1]);
      ctx.strokeStyle = KIND_COL[tk.get(xyKey(t[0], t[1]))] || 'rgba(160,160,160,.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, Math.max(5, scale * .9), 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
  let paintT = 0;
  function paintLater() { clearTimeout(paintT); paintT = setTimeout(() => { if (TA.curTab === 'map') TA.draw(); }, 50); }

  // ----- events -----
  $('aCopy').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const m = message(b.dataset.p); copyWithFeedback(b, m); $('aPrev').textContent = m; $('aPrev').hidden = false;
  });
  $('aLink').addEventListener('click', e => { save(); copyWithFeedback(e.currentTarget, location.origin + location.pathname + '#attacks=' + b64e(JSON.stringify(atk))); });
  $('aClear').addEventListener('click', async () => {
    if (!await askConfirm('Start a new plan? The current plan in this browser is removed (links you shared keep working).', { title: 'New plan?', ok: 'Start a new plan' })) return;
    const m = atk.mode, tz = atk.tz; atk = atkDefault(); atk.mode = m; atk.tz = tz; save(); $('aMsg').textContent = ''; render();
  });
  $('aGrid').tBodies[0].addEventListener('click', e => {
    const c = e.target.closest('td.cell'); if (!c) return;
    const k = c.dataset.k, bl = atk.b.l, bk = brushKind(findT(k)), i = atk.s.findIndex(s => s.k === k && s.l === bl);
    if (i < 0) atk.s.push({ k, l: bl, c: bk }); else if (isDef() || atk.s[i].c === bk) atk.s.splice(i, 1); else atk.s[i].c = bk;
    save(); render();
  });
  $('aBrush').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.bl) atk.b.l = b.dataset.bl; else if (b.dataset.bk) atk.b.k = b.dataset.bk; else return;
    save(); renderRest();
  });
  $('aLands').addEventListener('input', e => {
    if (e.target.dataset.f !== 'lt') return;
    atk.L.find(x => x.id === e.target.closest('.lrow').dataset.l).t = e.target.value.trim(); save(); renderRest();
  });
  $('aLands').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const row = b.closest('.lrow'), id = row && row.dataset.l;
    if (b.dataset.f === 'addl') {
      const used = new Set(atk.L.map(x => x.id)), nid = [...LETTERS].find(c => !used.has(c)); if (!nid) return;
      atk.L.push({ id: nid, t: '' }); atk.b.l = nid;
    } else if (b.dataset.f === 'use') {
      const E = earliest(id); if (!E) return;
      atk.L.find(x => x.id === id).t = srvFmt(Math.ceil(E.ms / 60000) * 60000, true).replace(/^(\d\d)\.(\d\d)\.(\d{4})/, '$3-$2-$1');
    } else if (b.dataset.f === 'dell') {
      const n = atk.s.filter(s => s.l === id).length;
      if (n && !await askConfirm(`Remove landing ${id} and its ${n} send${n > 1 ? 's' : ''}?`, { ok: 'Remove' })) return;
      atk.L = atk.L.filter(x => x.id !== id); atk.s = atk.s.filter(s => s.l !== id);
      if (atk.b.l === id) atk.b.l = atk.L[0].id;
      if (atk.ml === id) atk.ml = '';
    } else return;
    save(); render();
  });
  $('aMode').addEventListener('change', () => { if ($('aMode').value === atk.mode) return; atk.mode = $('aMode').value; save(); render(); });
  $('aTz').addEventListener('input', () => { atk.tz = +$('aTz').value || 0; save(); renderRest(); });
  $('aMap').addEventListener('change', () => { atk.map = $('aMap').checked ? 1 : 0; save(); });
  $('aML').addEventListener('change', () => { atk.ml = $('aML').value === 'all' ? '' : $('aML').value; atk.map = 1; save(); $('aMap').checked = true; });
  $('aShow').addEventListener('click', () => {
    atk.map = 1; save(); TA.setTab('map');
    TA.fitTiles([...atk.t, ...atk.a].map(p => xyKey(p[0], p[1])));
  });
  for (const id of ['tTab', 'sTab']) {
    const tb = $(id).tBodies[0];
    const upd = el => {
      const f = el.dataset.f; if (!f) return;
      if (f === 'open') { const a = atk.a[+el.dataset.ai], k = xyKey(a[0], a[1]); if (aOpen.has(k)) aOpen.delete(k); else aOpen.add(k); render(); return; }
      if (el.dataset.ti != null) {
        const t = atk.t[+el.dataset.ti];
        if (f === 'kindt') t[2] = t[2] === 'real' ? 'fake' : 'real';
        else if (f === 'del') { const k = '>' + xyKey(t[0], t[1]); atk.s = atk.s.filter(s => !s.k.endsWith(k)); atk.t.splice(+el.dataset.ti, 1); }
      } else if (el.dataset.ai != null) {
        const a = atk.a[+el.dataset.ai];
        if (f === 'del') { const k = xyKey(a[0], a[1]) + '>'; atk.s = atk.s.filter(s => !s.k.startsWith(k)); atk.a.splice(+el.dataset.ai, 1); }
        else a[+f] = el.type === 'checkbox' ? (el.checked ? 1 : 0) : +el.value;
      }
      save(); render();
    };
    tb.addEventListener('change', e => upd(e.target));
    tb.addEventListener('click', e => { const b = e.target.closest('button'); if (b && ['del', 'open', 'kindt'].includes(b.dataset.f)) upd(b); });
  }
  $('aSched').tBodies[0].addEventListener('click', e => {
    const el = e.target.closest('button'); if (!el || el.dataset.f !== 'del' || !atk.s[+el.dataset.si]) return;
    atk.s.splice(+el.dataset.si, 1); save(); render();
  });
  $('aRem').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.f === 'perm') { try { await Notification.requestPermission(); } catch (_) { /* ignored */ } renderSchedule(); }
    else if (b.dataset.f === 'test') {
      const out = $('aRemOut'); out.hidden = false; out.textContent = 'Sending a test…';
      remShow('Test reminder', 'You get a reminder like this ' + remLead() + ' min before each send you tick.', 'test', t => { out.textContent = t; });
    }
  });
  $('aRem').addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.f === 'lead') { rem.lead = Math.max(1, Math.min(120, +el.value || 10)); remSave(); remCheck(); renderSchedule(); }
    else if (el.dataset.f === 'pl' && el.value) { attackRows().filter(r => r.A.player === el.value).forEach(r => remOn.add(remId(r))); remSave(); remAsk(); renderSchedule(); }
  });
  $('aSched').addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.f === 'rem') { if (el.checked) remOn.add(el.dataset.id); else remOn.delete(el.dataset.id); }
    else if (el.dataset.f === 'remall') attackRows().forEach(r => el.checked ? remOn.add(remId(r)) : remOn.delete(remId(r)));
    else return;
    remSave(); if (el.checked) remAsk(); renderSchedule();
  });

  // reminders run on every tab; the countdowns only while this tab is open
  setInterval(remCheck, 2000); remCheck();
  setInterval(() => {
    if (TA.curTab !== 'attacks') return;
    const now = Date.now();
    document.querySelectorAll('#aSched .cd').forEach(el => { const s = +el.dataset.send; if (s) el.textContent = s < now ? 'missed' : 'in ' + hms((s - now) / 1000); });
    renderSum(); tickLands(); const nx = $('aRemNext'); if (nx) nx.innerHTML = remNextTxt();
  }, 1000);

  TA.tabs.attacks = { render, drawMap };
  if (location.hash.startsWith('#attacks=')) { fromLink(location.hash.slice(9)); TA.setTab('attacks'); }
}
