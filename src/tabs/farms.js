// Farms & changes: potential farms (villages whose owner stopped growing), your pasted Travian farm lists with raid advice,
// and the day-to-day changes in the world, all from the daily map.sql snapshots.
import { $, esc, fmt, copyWithFeedback } from '../lib/util.js';
import { dayNum, dayOf } from '../lib/days.js';
import { askConfirm } from '../lib/confirm.js';

const ALL = 'all';   // the "no filter" value of the drop-downs (Web Awesome selects don't take an empty value)

export function initFarms(TA) {
  const V = TA.V, H = TA.data.h || { dates: [], vp: [], pp: {}, ev: [] };
  const HL = H.dates.length - 1;   // index of today's snapshot
  const nameOfRegion = v => v[2] >= 0 ? TA.names[v[2]] : '';
  const tribeName = t => (TA.TRIBES[t] || ['?'])[0];

  // ----- idle days -----
  // days without growth: from the last snapshot where the population went up to today.
  // If it never went up in the history we have, it's at least the whole span (atLeast=true).
  function idleOf(s) {
    if (!s || HL < 1) return { days: 0, atLeast: true, delta: 0 };
    let f = s.findIndex(x => x >= 0); if (f < 0) f = HL;
    let k = HL; while (k > f && !(s[k] >= 0 && s[k - 1] >= 0 && s[k] > s[k - 1])) k--;
    return { days: dayNum(H.dates[HL]) - dayNum(H.dates[k]), atLeast: k === f, delta: s[HL] - s[f], first: f };
  }
  const plIdle = new Map(), plInfo = new Map();
  for (const v of V) { let p = plInfo.get(v[11]); if (!p) { p = { n: 0, pop: 0 }; plInfo.set(v[11], p); } p.n++; p.pop += v[7]; }
  // A player counts as growing on a day when any of their villages grew, or they founded or conquered one
  // (H.pg, worked out from every snapshot). Not by total population: catapult and conquest losses would hide growth elsewhere.
  for (const uid of plInfo.keys()) {
    const pp = H.pp[uid], g = H.pg?.[uid];
    if (!pp) { plIdle.set(uid, idleOf(null)); continue; }
    let c = 0; plIdle.set(uid, idleOf(pp.map((x, k) => x < 0 ? -1 : (c += (g && g[k] === '1' && k > 0) ? 1 : 0))));
  }

  // ----- table pieces shared by the three tables -----
  // one column per snapshot day: that day's village population, with the change from the day before in ()
  const dDelta = (s, k) => s && k > 0 && s[k] >= 0 && s[k - 1] >= 0 ? s[k] - s[k - 1] : null;
  function dayCols(from) {
    const out = [];
    for (let k = Math.max(0, from); k <= HL; k++) out.push({
      k: 'd' + k, t: dayOf(H.dates[k]), num: 1, day: 1,
      title: `Village population at the end of ${dayOf(H.dates[k])}` + (k > 0 ? ' (change during that day)' : ''),
      sv: r => dDelta(r.s, k) ?? (r.s && r.s[k] >= 0 ? 0 : -1e9),
      txt: r => r.s && r.s[k] >= 0 ? r.s[k] + (dDelta(r.s, k) != null ? ` (${dDelta(r.s, k) > 0 ? '+' : ''}${dDelta(r.s, k)})` : '') : '',
      f: r => {
        if (!r.s || r.s[k] < 0) return '';
        const d = dDelta(r.s, k);
        const ch = d == null ? (k > 0 ? ' <span class="tr ch">(new)</span>' : '') : ` <span class="ch ${d < 0 ? 'down' : d > 0 ? 'up' : 'tr'}">(${d > 0 ? '+' : d < 0 ? '−' : ''}${fmt(Math.abs(d))})</span>`;
        return fmt(r.s[k]) + ch;
      },
    });
    return out;
  }
  const xyCol = {
    k: 'xy', t: 'x|y', sv: r => r.x * 1000 + r.y, title: 'Opens the village on travian.com in a new tab',
    f: r => `<a class="tv" href="${TA.url}/position_details.php?x=${r.x}&amp;y=${r.y}" target="_blank" rel="noopener">${r.x}|${r.y} ↗</a>`,
  };
  function sortRows(rows, cols, sort) {
    const c = cols.find(c => c.k === sort.k) || cols[0], key = c.sv || (r => r[c.k]);
    return rows.sort((a, b) => { const x = key(a), y = key(b); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sort.d; });
  }
  // long names are cut with … (full text on hover) so the tables fit the window
  const CUT = new Set(['vname', 'player', 'ally', 'region', 'list', 'fl']);
  function tableHtml(cols, rows, limit, sort) {
    const th = cols.map(c => `<th data-k="${c.k}"${c.title ? ` title="${esc(c.title)}"` : ''} class="${[c.num ? 'num' : '', c.day ? 'day' : '', sort.k === c.k ? 'sorted' : ''].join(' ').trim()}">${c.t}${sort.k === c.k ? (sort.d > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('');
    const tb = rows.slice(0, limit).map(r => `<tr${r.xy ? ` class="fr${r.x + '|' + r.y === TA.lastRow ? ' last' : ''}" data-x="${r.x}" data-y="${r.y}"` : ''}>`
      + cols.map(c => `<td class="${[c.num ? 'num' : '', c.day ? 'day' : '', CUT.has(c.k) ? 'cut' : ''].join(' ').trim()}"${CUT.has(c.k) && r[c.k] ? ` title="${esc(r[c.k])}"` : ''}>${c.f ? c.f(r) : esc(r[c.k] ?? '')}</td>`).join('') + '</tr>').join('');
    return [`<tr>${th}</tr>`, tb];
  }
  function showTable(id, cols, rows, limit, sort, moreId) {
    const [h, b] = tableHtml(cols, rows, limit, sort);
    $(id).tHead.innerHTML = h; $(id).tBodies[0].innerHTML = b;
    $(id).classList.toggle('stack', cols.filter(c => c.day).length > 4);   // with more than 4 date columns the change goes under the population
    $(moreId).hidden = rows.length <= limit; $(moreId).textContent = `Show all ${fmt(rows.length)}`;
  }
  const tsv = (cols, rows) => [cols.map(c => c.t).join('\t'), ...rows.map(r => cols.map(c => c.txt ? c.txt(r) : r[c.k]).join('\t'))].join('\n');
  const sortOnClick = (id, get, set, desc, after) => $(id).tHead.addEventListener('click', e => {
    const k = e.target.closest('th')?.dataset.k; if (!k) return;
    const s = get(); set(s.k === k ? { k, d: -s.d } : { k, d: desc.includes(k) ? -1 : 1 }); after();
  });

  // ----- settings: kept in this browser, the main ones also in the link -----
  const FARM_KEY = TA.SK('farms');
  const FDEF = { fFrom: '', fIdle: '2', fJudge: 'player', fDist: '', fMin: '', fMax: '', fAlly: 'nofriend', fIn: ALL, fQ: '', cSince: '1', cQ: '' };
  const FURL = { fFrom: 'from', fIdle: 'idle', fJudge: 'judge', fDist: 'dist', fMin: 'fmin', fMax: 'fmax', fAlly: 'fally', cSince: 'since' };
  const val = id => $(id).value ?? '';
  const from = () => TA.parseXY(val('fFrom'));
  function save() { const o = {}; for (const k in FDEF) o[k] = val(k); try { localStorage.setItem(FARM_KEY, JSON.stringify(o)); } catch (e) { /* full */ } }
  function urlParams(q) { for (const [id, k] of Object.entries(FURL)) { const v = String(val(id)).trim(); if (v && v !== FDEF[id]) q.set(k, v); } }
  {
    $('cSince').innerHTML = Array.from({ length: Math.max(1, HL) }, (_, i) => i + 1)
      .map(n => `<wa-option value="${n}">${H.dates[HL - n] ? `end of ${dayOf(H.dates[HL - n])} ` : ''}(${n} day${n > 1 ? 's' : ''})</wa-option>`).join('');
    let o = {}; try { o = JSON.parse(localStorage.getItem(FARM_KEY) || '{}'); } catch (e) { /* none */ }
    const q = new URLSearchParams(location.search);
    for (const id in FDEF) { const k = FURL[id]; $(id).value = (k && q.has(k)) ? q.get(k) : (o[id] || FDEF[id]); }   // '' (older "all") → the default
    if (!+val('cSince') || +val('cSince') > Math.max(1, HL)) $('cSince').value = '1';
    $('fFromXY').innerHTML = TA.xyHtml(); TA.xySet($('fFromXY'), from());
  }

  // ----- potential farms -----
  let fSort = { k: 'dist', d: 1 }, fLimit = 200, fCols = [], fShown = [];
  const flCol = { k: 'fl', t: 'Farm list', title: 'Which of your pasted farm lists has this village', f: r => r.fl ? `<span class="tag new">${esc(r.fl)}</span>` : '' };
  const flAt = new Map();   // "x|y" -> [list names]
  const flOf = (x, y) => (flAt.get(x + '|' + y) || []).join(', ');
  const farmCols = () => [
    { k: 'dist', t: 'Dist.', num: 1, f: r => r.dist == null ? '' : r.dist.toFixed(1), sv: r => r.dist ?? 1e9, txt: r => r.dist == null ? '' : r.dist.toFixed(1) },
    { k: 'vname', t: 'Village' }, xyCol, flCol,
    { k: 'region', t: 'Region' }, { k: 'player', t: 'Player' }, { k: 'ally', t: 'Alliance' }, { k: 'tribe', t: 'Tribe' },
    { k: 'pop', t: 'Pop', num: 1 },
    { k: 'idle', t: 'Idle', title: 'Days without population growth', num: 1, f: r => (r.atLeast ? '≥ ' : '') + r.idle + ' d', sv: r => r.idle + (r.atLeast ? .5 : 0), txt: r => (r.atLeast ? '>=' : '') + r.idle },
    ...dayCols(HL - (+val('fIdle') || 2)),
    { k: 'pn', t: 'Vill.', title: "Player's villages", num: 1 }, { k: 'ppop', t: 'Pl. pop', title: 'Player population', num: 1 },
  ];
  function farmRows() {
    const f = from(), minIdle = +val('fIdle') || 2, judge = val('fJudge');
    const maxD = +val('fDist') || 0, mn = +val('fMin') || 0, mx = +val('fMax') || 0, am = val('fAlly'), fin = val('fIn'), q = String(val('fQ')).trim().toLowerCase();
    const plan = TA.plan.alliances, friends = new Set(plan.filter(a => a.kind !== 'enemy').map(a => a.tag)), enemies = new Set(plan.filter(a => a.kind === 'enemy').map(a => a.tag));
    const out = [];
    V.forEach((v, i) => {
      if (v[11] === 1 || v[3] === 5) return;   // Natars
      if (am === 'nofriend' && friends.has(v[6])) return;
      if (am === 'none' && v[6]) return;
      if (am === 'enemy' && !enemies.has(v[6])) return;
      if (mn && v[7] < mn) return;
      if (mx && v[7] > mx) return;
      const fl = flOf(v[0], v[1]); if (fin === 'in' && !fl) return; if (fin === 'out' && fl) return;
      const id = judge === 'village' ? idleOf(H.vp[i]) : plIdle.get(v[11]);
      if (!id || id.days < minIdle) return;
      const dist = f ? Math.hypot(v[0] - f.x, v[1] - f.y) : null; if (maxD && dist != null && dist > maxD) return;
      const p = plInfo.get(v[11]);
      const r = {
        dist, vname: v[4], x: v[0], y: v[1], xy: `${v[0]}|${v[1]}`, region: nameOfRegion(v), player: v[5], ally: v[6],
        tribe: tribeName(v[3]), pop: v[7], idle: id.days, atLeast: id.atLeast, delta: id.delta, s: H.vp[i], pn: p.n, ppop: p.pop, fl,
      };
      if (q && !`${r.vname} ${r.player} ${r.ally} ${r.region} ${r.xy}`.toLowerCase().includes(q)) return;
      out.push(r);
    });
    return out;
  }
  function renderFarmTable() {
    if (HL < 1) {
      $('fNote').innerHTML = `Tracking started with the world at the end of <b>${dayOf(H.dates[0] || new Date().toISOString())}</b>. Each night's map.sql is saved, so players who stop growing show up here once there are at least two days of history.`;
      $('fTab').tHead.innerHTML = ''; $('fTab').tBodies[0].innerHTML = ''; $('fMore').hidden = true; return;
    }
    fCols = farmCols(); const rows = sortRows(farmRows(), fCols, fSort); fShown = rows;
    const minIdle = +val('fIdle'), players = new Set(rows.map(r => r.player)).size;
    $('fNote').innerHTML = `${fmt(rows.length)} villages of ${fmt(players)} players`
      + (HL + 1 <= minIdle ? ` · <span class="warn">only ${HL + 1} days of history so far, so nobody can show ${minIdle}+ days yet</span>` : '')
      + (from() ? '' : ' · enter your coordinates in <b>From</b> to sort by distance') + ' · click a row to see it on the map';
    showTable('fTab', fCols, rows, fLimit, fSort, 'fMore');
  }

  // ----- changes -----
  let cSort = { k: 'date', d: -1 }, cLimit = 200, cType = 'new';
  const CTYPES = { new: 'New villages', conq: 'Conquered', gone: 'Gone', quit: 'Deleted accounts', drop: 'Pop drops', ally: 'Alliance changes' };
  const allyTxt = t => t ? `[${esc(t)}]` : '<span class="note">none</span>';
  const cDistCol = { k: 'dist', t: 'Dist.', num: 1, title: 'Fields from your village (From, under Potential farms)', sv: r => r.dist ?? 1e9, f: r => r.dist == null ? '' : r.dist.toFixed(1), txt: r => r.dist == null ? '' : r.dist.toFixed(1) };
  const CCOLS = {
    new: [{ k: 'date', t: 'Day' }, { k: 'vname', t: 'Village', f: r => esc(r.vname) + (r.extra ? '<span class="tag new">new player</span>' : '') }, xyCol, cDistCol, flCol, { k: 'region', t: 'Region' }, { k: 'player', t: 'Player' }, { k: 'ally', t: 'Alliance' }, { k: 'tribe', t: 'Tribe' }, { k: 'pop', t: 'Pop', num: 1 }],
    conq: [{ k: 'date', t: 'Day' }, { k: 'vname', t: 'Village' }, xyCol, cDistCol, flCol, { k: 'region', t: 'Region' }, { k: 'extra', t: 'From' }, { k: 'player', t: 'To' }, { k: 'ally', t: 'Alliance' }, { k: 'pop', t: 'Pop', num: 1 }],
    gone: [{ k: 'date', t: 'Day' }, { k: 'vname', t: 'Village', f: r => esc(r.vname) + (r.extra ? '<span class="tag">player gone</span>' : '') }, xyCol, cDistCol, flCol, { k: 'region', t: 'Region' }, { k: 'player', t: 'Player' }, { k: 'ally', t: 'Alliance' }, { k: 'pop', t: 'Last pop', num: 1 }],
    drop: [{ k: 'date', t: 'Last drop' }, { k: 'vname', t: 'Village' }, xyCol, cDistCol, flCol, { k: 'region', t: 'Region' }, { k: 'player', t: 'Player' }, { k: 'ally', t: 'Alliance' },
      { k: 'pop', t: 'Pop', num: 1 }, { k: 'extra', t: 'Lost', num: 1, f: r => `<span class="down">−${fmt(r.extra)}</span>` }, { k: 'pct', t: '%', num: 1, f: r => `${r.pct}%` }],
    quit: [{ k: 'date', t: 'Day' }, { k: 'player', t: 'Player' }, { k: 'ally', t: 'Alliance', f: r => allyTxt(r.ally) }, { k: 'tribe', t: 'Tribe' }, { k: 'nv', t: 'Villages', num: 1, title: 'Villages that disappeared with the account' },
      { k: 'pop', t: 'Last pop', num: 1, title: 'Population of those villages the day before' }, { k: 'xy', t: 'Biggest', sv: r => r.x * 1000 + r.y, title: 'Their biggest village (opens on travian.com); the row opens it on the map', f: r => esc(r.vname) + ' ' + xyCol.f(r) },
      { k: 'region', t: 'Region' }, { ...cDistCol, title: 'Fields from your village (From, under Potential farms) to their nearest village' }],
    ally: [{ k: 'date', t: 'Day' }, { k: 'player', t: 'Player' }, { k: 'extra', t: 'From', f: r => allyTxt(r.extra) }, { k: 'ally', t: 'To', f: r => allyTxt(r.ally) }, { k: 'pop', t: 'Player pop', num: 1 }],
  };
  function changeRows() {
    const since = +val('cSince') || 1, q = String(val('cQ')).trim().toLowerCase(), out = { new: [], conq: [], gone: [], quit: [], drop: [], ally: [] };
    const f = from(), dOf = (x, y) => f ? Math.hypot(x - f.x, y - f.y) : null;
    // population drops: every day-to-day decrease in the window, added up per village (catapults, conquest, …)
    const st = Math.max(0, HL - since);
    V.forEach((v, i) => {
      const s = H.vp[i]; if (!s) return;
      let drop = 0, last = -1;
      for (let k = st; k <= HL; k++) { if (s[k] < 0) continue; if (k > st && s[k - 1] >= 0 && s[k] < s[k - 1]) { drop += s[k - 1] - s[k]; last = k; } }
      if (!drop) return;
      const r = {
        type: 'drop', date: dayOf(H.dates[last]), day: last, x: v[0], y: v[1], xy: `${v[0]}|${v[1]}`, region: nameOfRegion(v), vname: v[4], player: v[5], ally: v[6],
        pop: v[7], fl: flOf(v[0], v[1]), dist: dOf(v[0], v[1]), extra: drop, pct: Math.min(100, Math.round(100 * drop / Math.max(...s.slice(st)))), s,
      };
      if (q && !`${r.vname} ${r.player} ${r.ally} ${r.region} ${r.xy}`.toLowerCase().includes(q)) return;
      out.drop.push(r);
    });
    for (const e of H.ev) {
      if (e[1] <= HL - since) continue;
      const isAlly = e[0] === 'ally';
      const r = {
        type: e[0], date: dayOf(H.dates[e[1]]), day: e[1], x: e[2], y: e[3], xy: isAlly ? '' : `${e[2]}|${e[3]}`, region: isAlly ? '' : TA.regionAt(e[2], e[3]),
        vname: e[4], player: e[5], ally: e[6], pop: e[7], tribe: (TA.TRIBES[e[8]] || [''])[0], extra: e[9], fl: isAlly ? '' : flOf(e[2], e[3]), dist: isAlly ? null : dOf(e[2], e[3]),
      };
      if (q && !`${r.vname} ${r.player} ${r.ally} ${r.region} ${r.xy} ${r.extra}`.toLowerCase().includes(q)) continue;
      out[r.type]?.push(r);
    }
    // deleted accounts: players whose villages all vanished (the player is gone from the map the next day, not conquered out)
    const qm = new Map();
    for (const e of H.ev) {
      if (e[0] !== 'gone' || !e[9] || e[1] <= HL - since) continue;
      const k = e[1] + '|' + e[5]; let r = qm.get(k);
      if (!r) { r = { type: 'quit', date: dayOf(H.dates[e[1]]), day: e[1], player: e[5], ally: e[6], tribe: (TA.TRIBES[e[8]] || [''])[0], nv: 0, pop: 0, big: -1, dist: null, vl: [] }; qm.set(k, r); }
      r.nv++; r.pop += e[7]; r.vl.push(e[4] + ' ' + e[2] + '|' + e[3]);
      const d = dOf(e[2], e[3]); if (d != null && (r.dist == null || d < r.dist)) r.dist = d;
      if (e[7] > r.big) { r.big = e[7]; r.x = e[2]; r.y = e[3]; r.xy = `${e[2]}|${e[3]}`; r.vname = e[4]; r.region = TA.regionAt(e[2], e[3]); }
    }
    for (const r of qm.values()) if (!q || `${r.player} ${r.ally} ${r.vl.join(' ')}`.toLowerCase().includes(q)) out.quit.push(r);
    return out;
  }
  const CNOTE = {
    gone: 'Villages that are no longer on the map (destroyed or deleted).',
    conq: 'Villages that changed owner.',
    drop: 'Villages whose population went down (catapults, conquest, or the owner demolishing). Lost = all the day-to-day drops added up; % = of its highest population in that time.',
    ally: 'Players who joined, left or switched alliance.',
  };
  function renderChanges() {
    if (HL < 1) {
      $('cSum').innerHTML = ''; $('cNote').textContent = 'Day-to-day changes appear after the next nightly update.';
      $('cTab').tHead.innerHTML = ''; $('cTab').tBodies[0].innerHTML = ''; $('cMore').hidden = true; return;
    }
    const all = changeRows();
    $('cSum').innerHTML = Object.entries(CTYPES).map(([k, t]) => `<button data-ct="${k}" class="${k === cType ? 'on' : ''}">${t} <b>${fmt(all[k].length)}</b></button>`).join('');
    $('cNote').textContent = cType === 'new' ? `${new Set(all.new.filter(r => r.extra).map(r => r.player)).size} new players.`
      : cType === 'quit' ? `${fmt(all.quit.reduce((n, r) => n + r.nv, 0))} villages. Players whose villages all disappeared from the map and who are gone from it themselves: the account was deleted (or banned). Players conquered out of their last village are not counted. Click a row to see their biggest village on the map.`
        : CNOTE[cType];
    const cols = (cType === 'drop' ? [...CCOLS.drop, ...dayCols(HL - (+val('cSince') || 1))] : CCOLS[cType]).map(c => c.k === 'date' ? { ...c, sv: r => r.day } : c);
    showTable('cTab', cols, sortRows(all[cType], cols, cSort), cLimit, cSort, 'cMore');
  }

  // ----- my farm lists: pasted from Travian's rally point, kept in this browser only -----
  // The farm list page has no coordinates, only "name <tab> population <tab> distance" per target. Each row is matched to the
  // village with that name at that distance from the list's own village (the village list on the page gives its coordinates);
  // renamed villages fall back to distance + population.
  const FL_KEY = TA.SK('farmlists');
  let myLists = null; try { myLists = JSON.parse(localStorage.getItem(FL_KEY) || 'null'); } catch (e) { /* none */ }
  const byName = new Map(); for (const v of V) { const a = byName.get(v[4]); if (a) a.push(v); else byName.set(v[4], [v]); }
  function matchEntry(e, src) {
    const dist = v => Math.hypot(v[0] - src.x, v[1] - src.y);
    let c = (byName.get(e.n) || []).filter(v => Math.abs(dist(v) - e.d) <= 0.15);
    if (c.length) return { v: c.sort((a, b) => Math.abs(a[7] - e.p) - Math.abs(b[7] - e.p))[0], how: 'name' };
    c = V.filter(v => Math.abs(dist(v) - e.d) <= 0.06 && Math.abs(v[7] - e.p) <= Math.max(10, e.p * .1));
    return c.length === 1 ? { v: c[0], how: 'distance' } : null;
  }
  function parseFarmLists(text) {
    const t = text.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/−/g, '-');
    const lines = t.split(/\r?\n/), own = [], lists = []; let cur = null, prev = '';
    lines.forEach((ln, i) => {
      const m = (lines[i + 1] || '').match(/^\s*\(\s*(-?\d+)\s*\|\s*(-?\d+)\s*\)\s*$/);
      if (m && ln.trim()) own.push({ name: ln.trim(), x: +m[1], y: +m[2] });
      if (/being raided\s*$/.test(ln)) { cur = { name: prev, e: [] }; lists.push(cur); return; }
      const p = ln.split('\t').map(s => s.trim()).filter(Boolean);
      if (cur && ln.includes('\t') && p.length === 3 && /^\d+$/.test(p[1]) && /^\d+(\.\d+)?$/.test(p[2])) {
        // the lines after a target hold its last raid: troops sent, time, loot, and a second total
        const e = { n: p[0], p: +p[1], d: +p[2] }, nums = [];
        for (let j = i + 1; j < lines.length && j <= i + 6; j++) {
          const t2 = lines[j].trim(); if (lines[j].includes('\t') || /being raided\s*$/.test(t2)) break;
          if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(t2)) e.t = t2; else if (/^[\d,.]+$/.test(t2)) nums.push(+t2.replace(/[,.]/g, ''));
        }
        if (nums.length >= 2) { e.tr = nums[0]; e.a = nums[1]; if (nums.length > 2) e.b = nums[2]; }
        cur.e.push(e);
      }
      if (ln.trim()) prev = ln.trim();
    });
    const f = from(), srcs = own.length ? own : (f ? [{ name: 'From', ...f }] : []);
    for (const L of lists) {
      let best = null;   // the list's own village: the one that matches the most rows
      for (const s of srcs) { const n = L.e.filter(e => matchEntry(e, s)).length; if (!best || n > best.n) best = { s, n }; }
      L.src = best ? best.s : null;
      L.e = L.e.map(e => { const m = L.src && matchEntry(e, L.src); return m ? { ...e, x: m.v[0], y: m.v[1], u: m.v[11], how: m.how } : e; });
    }
    // carry per unit: the best loot per unit in the paste (a full raid)
    let cap = 0; for (const L of lists) for (const e of L.e) if (e.tr) cap = Math.max(cap, e.a / e.tr);
    return { at: new Date().toISOString(), own: own.length, lists, cap: Math.round(cap) || 0 };
  }
  function indexLists() {
    flAt.clear();
    for (const L of myLists?.lists || []) for (const e of L.e) if (e.x != null) { const k = e.x + '|' + e.y, a = flAt.get(k) || []; if (!a.includes(L.name)) a.push(L.name); flAt.set(k, a); }
  }
  indexLists();
  const ST = {
    inactive: ['Inactive', 'new', 'The player (or village, depending on "Judged by") has not grown for the selected number of days'],
    growing: ['Growing', 'warn', 'Grew within the selected number of days: probably active again'],
    owner: ['New owner', 'bad', 'Someone else owns this village since you pasted the list (conquered)'],
    gone: ['Gone', 'bad', 'No longer on the map'],
    natars: ['Natars', '', 'Natars village'],
    notfound: ['Not found', '', 'No village with this name at this distance; it may be an oasis, or renamed and resized'],
  };
  // raid advice from the last raid: full bags -> more troops, under 30% -> fewer, nothing -> check or remove
  const ADV = {
    more: ['More', 'new', 'Came back full: the farm had more. Send more troops or raid it more often'],
    fewer: ['Fewer', 'warn', 'Came back under 30% full: send fewer troops or raid it less often'],
    empty: ['Empty', 'bad', 'Came back with nothing: someone else farms it, it is empty, or the troops died. Check the report or remove it'],
    remove: ['Remove', 'bad', 'The village is gone or has a new owner'],
    ok: ['OK', '', '30–95% full'],
  };
  const carry = () => +val('mCap') || myLists?.cap || 0;
  function raidOf(e, st) {
    if (st === 'owner' || st === 'gone') return { u: e.tr, a: e.a, t: e.t, fill: null, adv: 'remove', sug: 0 };
    const c = carry(); if (!e.tr || !c) return { fill: null, adv: '', sug: null };
    const fill = e.a / (e.tr * c);
    const adv = !e.a ? 'empty' : fill >= .95 ? 'more' : fill < .3 ? 'fewer' : 'ok';
    const sug = adv === 'more' ? Math.ceil(e.tr * 1.5) : adv === 'fewer' ? Math.max(1, Math.ceil(e.a * 1.25 / c)) : adv === 'empty' ? 0 : e.tr;
    return { u: e.tr, a: e.a, t: e.t, fill, adv, sug };
  }
  const advTag = k => k ? `<span class="tag ${ADV[k][1]}" title="${esc(ADV[k][2])}">${ADV[k][0]}</span>` : '';
  const stTag = k => `<span class="tag ${ST[k][1]}" title="${esc(ST[k][2])}">${ST[k][0]}</span>`;
  // filters: {list: index or ALL, status, adv, q}; ALL everywhere = every row (for the summary counts)
  function myFarmRows({ list = ALL, status = ALL, adv = ALL, q = '' } = {}) {
    const minIdle = +val('fIdle') || 2, judge = val('fJudge'), out = [];
    q = q.trim().toLowerCase();
    (myLists?.lists || []).forEach((L, li) => {
      if (list !== ALL && String(li) !== list) return;
      for (const e of L.e) {
        const v = e.x != null ? TA.villageAt(e.x, e.y) : null, i = v ? V.indexOf(v) : -1;
        let st, id = null;
        if (e.x == null) st = 'notfound'; else if (!v) st = 'gone'; else if (v[11] !== e.u) st = 'owner';
        else if (v[11] === 1 || v[3] === 5) st = 'natars';
        else { id = judge === 'village' ? idleOf(H.vp[i]) : plIdle.get(v[11]); st = id && id.days >= minIdle ? 'inactive' : 'growing'; }
        if (status !== ALL && st !== status && !(status === 'check' && ['growing', 'owner', 'gone', 'notfound'].includes(st))) continue;
        const rd = raidOf(e, st); if (adv !== ALL && rd.adv !== adv) continue;
        const p = v ? plInfo.get(v[11]) : null;
        const r = {
          list: L.name, st, vname: v ? v[4] : e.n, x: e.x, y: e.y, xy: e.x != null ? `${e.x}|${e.y}` : '', region: e.x != null ? TA.regionAt(e.x, e.y) : '',
          player: v ? v[5] : '', ally: v ? v[6] : '', pop: v ? v[7] : e.p, dist: e.d, idle: id ? id.days : -1, atLeast: id?.atLeast, s: i >= 0 ? H.vp[i] : null, ppop: p ? p.pop : 0, ...rd,
        };
        if (q && !`${r.vname} ${r.player} ${r.ally} ${r.region} ${r.xy} ${r.list}`.toLowerCase().includes(q)) continue;
        out.push(r);
      }
    });
    return out;
  }
  const myCols = () => [
    { k: 'list', t: 'Farm list' }, { k: 'st', t: 'Status', f: r => stTag(r.st), sv: r => Object.keys(ST).indexOf(r.st), txt: r => ST[r.st][0] },
    { k: 'vname', t: 'Village', f: r => esc(r.vname) }, { ...xyCol, f: r => r.xy ? xyCol.f(r) : '' },
    { k: 'player', t: 'Player' }, { k: 'ally', t: 'Alliance' },
    { k: 'dist', t: 'Dist.', num: 1, title: "Distance from the farm list's village, as Travian shows it", f: r => r.dist.toFixed(1) },
    { k: 'pop', t: 'Pop', num: 1 },
    { k: 't', t: 'Raided', title: 'Time of the last raid (server time) when you pasted the list', f: r => r.t || '' },
    { k: 'u', t: 'Troops', num: 1, f: r => r.u ?? '', sv: r => r.u ?? -1 },
    { k: 'a', t: 'Loot', num: 1, f: r => r.a == null ? '' : fmt(r.a), sv: r => r.a ?? -1 },
    { k: 'fill', t: 'Full', num: 1, title: 'Loot ÷ (troops × carry per unit)', f: r => r.fill == null ? '' : `<span class="${r.fill >= .95 ? 'up' : r.fill < .3 ? 'down' : ''}">${Math.round(100 * r.fill)}%</span>`, sv: r => r.fill ?? -1, txt: r => r.fill == null ? '' : Math.round(100 * r.fill) + '%' },
    { k: 'adv', t: 'Advice', f: r => advTag(r.adv), sv: r => ['remove', 'empty', 'fewer', 'more', 'ok', ''].indexOf(r.adv), txt: r => r.adv ? ADV[r.adv][0] : '' },
    { k: 'sug', t: 'Send', num: 1, title: 'Suggested troops for the next raid', f: r => r.sug == null || r.sug === r.u ? '' : `<b>${r.sug}</b>`, sv: r => r.sug ?? -1 },
    { k: 'idle', t: 'Idle', title: 'Days without population growth', num: 1, f: r => r.idle < 0 ? '' : (r.atLeast ? '≥ ' : '') + r.idle + ' d', txt: r => r.idle < 0 ? '' : (r.atLeast ? '>=' : '') + r.idle },
    ...dayCols(HL - 2),   // last 3 days only: this table is about raids
    { k: 'ppop', t: 'Pl. pop', title: 'Player population', num: 1, f: r => r.ppop ? fmt(r.ppop) : '' },
  ];
  let mSort = { k: 'st', d: 1 }, mLimit = 200, mShown = [], mColsNow = [];
  function raidSummary(rows) {
    const R = rows.filter(r => r.u && r.fill != null);
    if (!R.length) return myLists?.lists?.length ? '<br>No raid results in this paste. Paste the Farm List page again (with the lists unfolded) to see loot and advice.' : '';
    const c = carry(), by = new Map();
    for (const r of R) { const g = by.get(r.list) || { u: 0, a: 0, n: 0, full: 0, empty: 0 }; g.u += r.u; g.a += r.a; g.n++; if (r.adv === 'more') g.full++; if (r.adv === 'empty') g.empty++; by.set(r.list, g); }
    const tot = { u: 0, a: 0 }; for (const g of by.values()) { tot.u += g.u; tot.a += g.a; }
    const pct = g => Math.round(100 * g.a / (g.u * c));
    return `<br>Last raids: <b>${fmt(tot.a)}</b> loot with ${fmt(tot.u)} troops, <b>${pct(tot)}% full</b> (${c} per unit) · `
      + [...by].map(([n, g]) => `${esc(n)} <b class="${pct(g) < 30 ? 'down' : ''}">${pct(g)}%</b>${g.empty ? ` <span class="note">${g.empty} empty</span>` : ''}`).join(' · ');
  }
  function renderMyFarms() {
    const ls = myLists?.lists || [], keep = val('mList');
    $('mCap').placeholder = String(myLists?.cap || '');
    $('mList').innerHTML = `<wa-option value="${ALL}">all lists</wa-option>` + ls.map((L, i) => `<wa-option value="${i}">${esc(L.name)}</wa-option>`).join('');
    $('mList').value = keep && (keep === ALL || +keep < ls.length) ? keep : ALL;
    if (!ls.length) {
      $('mSum').innerHTML = 'No farm lists yet. Click <b>Paste farm lists</b>.'; $('mPaste').hidden = false;
      $('mTab').tHead.innerHTML = ''; $('mTab').tBodies[0].innerHTML = ''; $('mMore').hidden = true; return;
    }
    const total = ls.reduce((n, L) => n + L.e.length, 0), rowsAll = myFarmRows(), cnt = {};
    for (const r of rowsAll) cnt[r.st] = (cnt[r.st] || 0) + 1;
    $('mSum').innerHTML = `${ls.length} lists · ${fmt(total)} targets · pasted ${new Date(myLists.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · `
      + Object.keys(ST).filter(k => cnt[k]).map(k => `${stTag(k)} ${cnt[k]}`).join(' &nbsp;') + raidSummary(rowsAll);
    mColsNow = myCols();
    const rows = sortRows(myFarmRows({ list: val('mList'), status: val('mStatus'), adv: val('mAdv'), q: String(val('mQ')) }), mColsNow, mSort); mShown = rows;
    showTable('mTab', mColsNow, rows, mLimit, mSort, 'mMore');
  }
  function readFarmLists() {
    const res = parseFarmLists($('mText').value), n = res.lists.reduce((s, L) => s + L.e.length, 0);
    if (!res.lists.length || !n) { $('mMsg').className = 'pmsg err'; $('mMsg').textContent = 'No farm list rows found. In the rally point, open Farm List, press Ctrl/⌘+A, Ctrl/⌘+C and paste the whole page here.'; return; }
    if (!res.own && !from()) { $('mMsg').className = 'pmsg err'; $('mMsg').textContent = "Couldn't find your villages' coordinates in the text. Copy the whole page (including the village list on the right), or enter your village in From first."; return; }
    myLists = res; try { localStorage.setItem(FL_KEY, JSON.stringify(myLists)); } catch (e) { /* full */ }
    indexLists(); $('mText').value = ''; $('mPaste').hidden = true;
    const found = res.lists.reduce((s, L) => s + L.e.filter(e => e.x != null).length, 0), src = res.lists.find(L => L.src)?.src;
    if (src && !String(val('fFrom')).trim()) { $('fFrom').value = `${src.x}|${src.y}`; TA.xySet($('fFromXY'), src); save(); }
    $('mMsg').className = 'pmsg ok';
    $('mMsg').textContent = `Read ${res.lists.length} farm lists with ${n} targets; found ${found} on the map` + (n > found ? `, ${n - found} not found (oases or renamed)` : '') + '.';
    render(); TA.syncUrl();
  }

  // ----- the tab -----
  function render() {
    $('fHist').textContent = H.dates.length ? `Data as of the end of ${dayOf(H.dates[HL])} (map.sql is made at midnight UTC; downloaded ${TA.data.updated}) · ${H.dates.length} daily snapshot${H.dates.length > 1 ? 's' : ''}, end of ${dayOf(H.dates[0])} – ${dayOf(H.dates[HL])}` : '';
    renderFarmTable(); renderMyFarms(); renderChanges();
  }
  function changed() { fLimit = 200; cLimit = 200; save(); render(); TA.syncUrl(); }

  // ----- events -----
  for (const id of Object.keys(FDEF)) $(id).addEventListener($(id).localName === 'wa-select' ? 'change' : 'input', changed);
  TA.wireXY($('fFromXY'), xy => { const v = xy ? xy.x + '|' + xy.y : ''; if (v === val('fFrom')) return; $('fFrom').value = v; changed(); });
  $('fMore').addEventListener('click', () => { fLimit = 1e9; renderFarmTable(); });
  $('cMore').addEventListener('click', () => { cLimit = 1e9; renderChanges(); });
  $('mMore').addEventListener('click', () => { mLimit = 1e9; renderMyFarms(); });
  $('cSum').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    cType = b.dataset.ct; cSort = cType === 'drop' ? { k: 'extra', d: -1 } : { k: 'date', d: -1 }; cLimit = 200; renderChanges();
  });
  sortOnClick('fTab', () => fSort, s => { fSort = s; }, ['pop', 'idle', 'pn', 'ppop'], renderFarmTable);
  sortOnClick('cTab', () => cSort, s => { cSort = s; }, ['pop', 'extra', 'pct', 'trend', 'nv'], renderChanges);
  sortOnClick('mTab', () => mSort, s => { mSort = s; }, ['pop', 'idle', 'ppop'], renderMyFarms);
  $('fCopy').addEventListener('click', e => copyWithFeedback(e.currentTarget, tsv(fCols, fShown)));
  $('mCopy').addEventListener('click', e => copyWithFeedback(e.currentTarget, tsv(mColsNow, mShown)));
  $('mPasteBtn').addEventListener('click', () => { $('mPaste').hidden = !$('mPaste').hidden; if (!$('mPaste').hidden) $('mText').focus(); });
  $('mRead').addEventListener('click', readFarmLists);
  $('mClear').addEventListener('click', async () => {
    if (!await askConfirm('Forget the pasted farm lists in this browser?', { ok: 'Forget' })) return;
    myLists = null; try { localStorage.removeItem(FL_KEY); } catch (e) { /* none */ }
    indexLists(); $('mMsg').textContent = ''; render();
  });
  for (const id of ['mList', 'mStatus', 'mAdv']) $(id).addEventListener('change', () => { mLimit = 200; renderMyFarms(); });
  for (const id of ['mCap', 'mQ']) $(id).addEventListener('input', () => { mLimit = 200; renderMyFarms(); });

  // the cards fold open/closed by clicking their header (remembered per browser)
  const CARD_KEY = TA.SK('farmcards');
  let closed = new Set(); try { closed = new Set(JSON.parse(localStorage.getItem(CARD_KEY) || '[]')); } catch (e) { /* none */ }
  document.querySelectorAll('.fcard').forEach(card => {
    card.classList.toggle('closed', closed.has(card.dataset.card));
    card.querySelector('header').addEventListener('click', e => {
      if (e.target.closest('button, input, select, label, a, textarea, wa-button, wa-input, wa-select, wa-checkbox')) return;
      card.classList.toggle('closed'); closed[card.classList.contains('closed') ? 'add' : 'delete'](card.dataset.card);
      try { localStorage.setItem(CARD_KEY, JSON.stringify([...closed])); } catch (_) { /* full */ }
    });
  });

  TA.tabs.farms = { render, urlParams };
}
