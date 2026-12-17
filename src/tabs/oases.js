// Oasis farm: free oases with animals, from the game map's "position" responses the user loads (HAR file) or pastes.
// Each tile is stored by its coordinates; a newer load replaces older data for that tile. Kept in localStorage only.
import { $, esc, fmt } from '../lib/util.js';
import { askConfirm } from '../lib/confirm.js';

const ANIMALS = { 31: ['Rat', 1], 32: ['Spider', 1], 33: ['Snake', 1], 34: ['Bat', 1], 35: ['Wild boar', 2], 36: ['Wolf', 2], 37: ['Bear', 3], 38: ['Crocodile', 3], 39: ['Tiger', 3], 40: ['Elephant', 5] };
const RES_NAME = { 1: 'wood', 2: 'clay', 3: 'iron', 4: 'crop' };

// ----- reading the map data -----
// "07.12.26, 17:02" / "today, 09:31" / "yesterday, 22:10" → ms timestamp (relative days count from the load time)
function reportTime(t, now) {
  let m = t.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4}),?\s*(\d{1,2}):(\d{2})/);
  if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return new Date(y, m[2] - 1, +m[1], +m[4], +m[5]).getTime(); }
  m = t.match(/(today|yesterday)\D*(\d{1,2}):(\d{2})/i);
  if (m) { const d = new Date(now); d.setHours(+m[2], +m[3], 0, 0); if (m[1].toLowerCase() === 'yesterday') d.setDate(d.getDate() - 1); return d.getTime(); }
  return null;
}
function parseTile(t, now) {
  const raw = String(t.text || ''), txt = raw.replace(/&#x[0-9a-f]+;/gi, '').replace(/&minus;/g, '-');
  const o = { x: t.position.x, y: t.position.y, oasis: false, free: false, bonus: [], animals: {}, seen: now };
  if (t.did === -1 || /\{k\.(fo|bt)\}/.test(t.title || '')) { o.oasis = true; o.free = !t.uid && /\{k\.fo\}/.test(t.title || ''); }
  if (!o.oasis) return o;
  for (const m of txt.matchAll(/\{a\.r(\d)\}\s*(\d+)%/g)) o.bonus.push([+m[1], +m[2]]);
  for (const m of txt.matchAll(/unit u(\d+)"><\/i><span class="value\s*">\s*(\d+)/g)) if (ANIMALS[m[1]]) o.animals[m[1]] = (o.animals[m[1]] || 0) + +m[2];
  const r = txt.match(/\{b:ri1\}\s*(.*?)\s*\{b\.ri1\}/); if (r) { o.repTxt = r[1]; o.rep = reportTime(r[1], now); }
  const b = txt.match(/\{b:bi1\}\s*(\d+)\s*\/\s*(\d+)/); if (b) { o.loot = +b[1]; o.loot2 = +b[2]; }
  return o;
}
// a HAR file, or one or many pasted responses (also with other text between them)
export function parseMapData(text) {
  const now = Date.now(), out = [];
  if (/^\s*\{\s*"log"/.test(text)) {   // a HAR file: read every response body that is map tile data
    let har = null; try { har = JSON.parse(text); } catch (e) { return { tiles: [], blocks: 0, bad: 1, har: true }; }
    let blocks = 0, bad = 0;
    for (const en of har?.log?.entries || []) {
      const c = en?.response?.content; if (!c || !c.text) continue;
      let body = c.text;
      if (c.encoding === 'base64') { try { body = new TextDecoder().decode(Uint8Array.from(atob(body), ch => ch.charCodeAt(0))); } catch (e) { continue; } }
      if (!/^\s*\{\s*"tiles"/.test(body)) continue;
      try { const j = JSON.parse(body); blocks++; for (const t of j.tiles || []) if (t && t.position) out.push(parseTile(t, now)); } catch (e) { bad++; }
    }
    return { tiles: out, blocks, bad, har: true };
  }
  let i = text.indexOf('{"tiles"'), blocks = 0, bad = 0;
  while (i >= 0) {
    const next = text.indexOf('{"tiles"', i + 1); const chunk = text.slice(i, next < 0 ? undefined : next).trim(); let j = null;
    for (let end = chunk.length, k = 0; end > 1 && !j && k < 40; end = chunk.lastIndexOf('}', end - 2) + 1, k++) { try { j = JSON.parse(chunk.slice(0, end)); } catch (e) { /* shorter */ } }
    if (j && Array.isArray(j.tiles)) { blocks++; for (const t of j.tiles) if (t && t.position) out.push(parseTile(t, now)); } else bad++;
    i = next;
  }
  return { tiles: out, blocks, bad };
}
const upkeep = o => Object.entries(o.animals).reduce((s, [u, n]) => s + ANIMALS[u][1] * n, 0);
const count = o => Object.values(o.animals).reduce((s, n) => s + n, 0);
const ago = ms => { const h = (Date.now() - ms) / 36e5; return h < 1 ? Math.max(0, Math.round(h * 60)) + ' min ago' : h < 48 ? Math.round(h) + ' h ago' : Math.round(h / 24) + ' days ago'; };

export function initOases(TA) {
  const OA_KEY = TA.SK('oases'), OSET_KEY = TA.SK('oasisset');
  let oases = {}; try { oases = JSON.parse(localStorage.getItem(OA_KEY) || '{}') || {}; } catch (e) { /* none */ }
  let sort = { k: 'dist', d: 1 }, shown = [];
  // raiding villages: each has its own regions; the current one sets the distances and the region filter
  let pre = [], cur = 0;
  const reg = new Set();   // the current village's regions (names); empty = all
  const from = () => pre[cur] || null;

  function save() {
    if (pre[cur]) pre[cur].reg = [...reg];
    try { localStorage.setItem(OSET_KEY, JSON.stringify({ pre, cur, min: $('oMin').value, dist: $('oDist').value, stale: $('oStale').value, hideStale: $('oHideStale').checked })); } catch (e) { /* full */ }
  }
  function use(i) {
    cur = Math.max(0, Math.min(i, pre.length - 1)); reg.clear();
    for (const r of from()?.reg || []) if (TA.names.includes(r)) reg.add(r);
  }
  function addVillage({ x, y }, regions) {
    let i = pre.findIndex(p => p.x === x && p.y === y);
    if (i < 0) { pre.push({ x, y, reg: [] }); i = pre.length - 1; }
    if (pre[cur]) pre[cur].reg = [...reg];
    use(i); reg.clear(); for (const r of regions) reg.add(r);
    save(); render();
  }
  {   // saved settings
    let o = {}; try { o = JSON.parse(localStorage.getItem(OSET_KEY) || '{}') || {}; } catch (e) { /* none */ }
    pre = Array.isArray(o.pre) ? o.pre.filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)) : [];
    if (!o.pre && o.from) { const xy = TA.parseXY(o.from); if (xy) pre = [{ x: xy.x, y: xy.y, reg: o.reg || [] }]; }   // older settings: one village
    use(+o.cur || 0);
    $('oMin').value = o.min || ''; $('oDist').value = o.dist || ''; $('oStale').value = o.stale ?? ''; $('oHideStale').checked = !!o.hideStale;
  }
  const staleMs = () => ($('oStale').value === '' ? 6 : +$('oStale').value) * 36e5;
  const villageName = (x, y) => TA.villageAt(x, y)?.[4] || '?';

  const cols = [
    { k: 'dist', t: 'Dist.', num: 1, sv: r => r.dist ?? 1e9, f: r => r.dist == null ? '' : r.dist.toFixed(1) },
    { k: 'xy', t: 'x|y', sv: r => r.x * 1000 + r.y, title: 'Opens the oasis on travian.com in a new tab', f: r => `<a class="tv" href="${TA.url}/position_details.php?x=${r.x}&amp;y=${r.y}" target="_blank" rel="noopener">${r.x}|${r.y} ↗</a>`, txt: r => r.x + '|' + r.y },
    { k: 'region', t: 'Region' },
    { k: 'bonus', t: 'Bonus', sv: r => r.bonusTxt, f: r => esc(r.bonusTxt) },
    { k: 'up', t: 'Crop upkeep', num: 1, title: 'Total crop upkeep of the animals = hero XP for killing them all' },
    { k: 'n', t: 'Animals', num: 1, title: 'Number of animals' },
    { k: 'an', t: 'Which', sv: r => r.anTxt, f: r => `<span class="an">${esc(r.anTxt)}</span>`, txt: r => r.anTxt },
    { k: 'rep', t: 'Last report', sv: r => r.rep ?? -1, title: 'Your last report on this oasis, as the map showed it', f: r => r.repTxt ? esc(r.repTxt) : '<span class="note">none</span>', txt: r => r.repTxt || '' },
    { k: 'loot', t: 'Loot', num: 1, sv: r => r.loot ?? -1, title: 'The numbers the map shows with your last report on this oasis', f: r => r.loot == null ? '' : fmt(r.loot) + (r.loot2 ? ` / ${fmt(r.loot2)}` : ''), txt: r => r.loot == null ? '' : r.loot + '/' + r.loot2 },
    { k: 'seen', t: 'Data from', sv: r => r.seen, title: 'When this tile was loaded; animals change, so load fresh data before raiding', f: r => `<span class="tr">${ago(r.seen)}</span>` + (r.stale ? '<span class="tag warn">stale</span>' : ''), txt: r => new Date(r.seen).toISOString() },
  ];

  function rows() {
    const f = from(), min = +$('oMin').value || 0, maxD = +$('oDist').value || 0, out = [];
    for (const o of Object.values(oases)) {
      if (!o.oasis || !o.free) continue;
      const up = upkeep(o); if (!up || up < min) continue;
      const region = TA.regionAt(o.x, o.y); if (reg.size && !reg.has(region)) continue;
      const dist = f ? Math.hypot(o.x - f.x, o.y - f.y) : null; if (maxD && dist != null && dist > maxD) continue;
      const stale = staleMs() > 0 && Date.now() - o.seen > staleMs(); if (stale && $('oHideStale').checked) continue;
      out.push({
        ...o, xy: 1, region, dist, up, n: count(o), stale,
        bonusTxt: o.bonus.map(([r, p]) => `${RES_NAME[r] || 'r' + r} ${p}%`).join(' + '),
        anTxt: Object.entries(o.animals).sort((a, b) => a[0] - b[0]).map(([u, n]) => `${n} ${ANIMALS[u][0].toLowerCase()}`).join(', '),
      });
    }
    const c = cols.find(c => c.k === sort.k) || cols[0], key = c.sv || (r => r[c.k]);
    return out.sort((a, b) => { const x = key(a), y = key(b); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sort.d || (a.dist ?? 0) - (b.dist ?? 0); });
  }

  // region checklist: ticked first, then regions with loaded oases (with their count), then the rest
  function regChecklist(set, q) {
    const cnt = new Map();
    for (const o of Object.values(oases)) if (o.oasis && o.free && upkeep(o) > 0) { const r = TA.regionAt(o.x, o.y); cnt.set(r, (cnt.get(r) || 0) + 1); }
    q = q.trim().toLowerCase();
    const list = [...new Set([...cnt.keys(), ...TA.names])].filter(r => r && (!q || r.toLowerCase().includes(q)))
      .sort((a, b) => (set.has(b) - set.has(a)) || ((cnt.get(b) || 0) - (cnt.get(a) || 0)) || a.localeCompare(b));
    if (cnt.has('') && (!q || 'outside any region'.includes(q))) list.push('');
    return list.map(r => `<label class="${cnt.get(r) ? '' : 'zero'}"><input type="checkbox" data-r="${esc(r)}"${set.has(r) ? ' checked' : ''}>${r ? esc(r) : '<i>outside any region</i>'}<span class="n">${cnt.get(r) || ''}</span></label>`).join('');
  }

  function renderVillages() {
    $('oPre').innerHTML = pre.map((p, i) => `<wa-option value="${i}">${esc(villageName(p.x, p.y))} (${p.x}|${p.y})${p.reg && p.reg.length ? ' · ' + p.reg.length + ' region' + (p.reg.length > 1 ? 's' : '') : ''}</wa-option>`).join('');
    $('oPre').value = pre.length ? String(cur) : '';
    $('oPre').disabled = !pre.length;
    $('oPreDel').hidden = !pre.length;
  }
  function renderRegions() {
    $('oRegList').innerHTML = regChecklist(reg, $('oRegQ').value);
    const b = $('oRegBtn');
    b.classList.toggle('on', reg.size > 0);
    b.textContent = (reg.size === 0 ? 'all' : reg.size === 1 ? ([...reg][0] || 'outside') : reg.size + ' regions') + ' ▾';
    b.title = reg.size ? 'Only oases in: ' + [...reg].map(r => r || 'outside any region').join(', ') : 'Only oases in the regions you pick';
  }
  function render() {
    renderVillages(); renderRegions();
    const all = Object.values(oases), oa = all.filter(o => o.oasis), free = oa.filter(o => o.free), wild = free.filter(o => upkeep(o) > 0);
    const list = rows(); shown = list;
    $('oNote').innerHTML = all.length
      ? `${fmt(list.length)} oas${list.length === 1 ? 'is' : 'es'} listed` + (list.some(r => r.stale) ? ` (<span class="warn">${fmt(list.filter(r => r.stale).length)} stale</span>)` : '')
        + ` · loaded data covers ${fmt(all.length)} tiles: ${fmt(oa.length)} oases, ${fmt(free.length)} free, ${fmt(wild.length)} free with animals (empty and occupied oases are left out)`
        + (from() ? '' : ' · <span class="warn">add the village you raid from to see distances</span>')
      : 'No map data yet. Load a HAR file or paste map data.';
    $('oTab').tHead.innerHTML = '<tr>' + cols.map(c => `<th data-k="${c.k}"${c.title ? ` title="${esc(c.title)}"` : ''} class="${[c.num ? 'num' : '', sort.k === c.k ? 'sorted' : ''].join(' ').trim()}">${c.t}${sort.k === c.k ? (sort.d > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('') + '</tr>';
    $('oTab').tBodies[0].innerHTML = list.map(r => `<tr class="fr${r.x + '|' + r.y === TA.lastRow ? ' last' : ''}${r.stale ? ' stale' : ''}" data-x="${r.x}" data-y="${r.y}">`
      + cols.map(c => `<td class="${c.num ? 'num' : ''}">${c.f ? c.f(r) : esc(r[c.k] ?? '')}</td>`).join('') + '</tr>').join('');
  }

  function load(text, src) {
    const { tiles, blocks, bad, har } = parseMapData(text);
    if (!blocks) {
      $('oMsg').textContent = har ? `No map data in ${src || 'the HAR file'}. Record it with the Network tab open while you move around the map, then save all as HAR.`
        : 'No map data found. Paste the response of the "position" request: it starts with {"tiles":';
      return false;
    }
    for (const t of tiles) oases[t.x + '|' + t.y] = t;
    try { localStorage.setItem(OA_KEY, JSON.stringify(oases)); } catch (e) { $('oMsg').textContent = 'Could not save in this browser (storage full?)'; }
    const n = tiles.filter(t => t.oasis).length, uniq = new Set(tiles.map(t => t.x + '|' + t.y)).size;
    $('oMsg').textContent = (src ? src + ': ' : '') + `read ${blocks} map response${blocks > 1 ? 's' : ''}, ${fmt(uniq)} tiles, ${fmt(n)} oases.` + (bad ? ` ${bad} response${bad > 1 ? 's' : ''} couldn't be read.` : '');
    render();
    return true;
  }
  async function loadFiles(files) { for (const f of files) load(await f.text(), f.name); }

  // ----- events -----
  $('oTab').tHead.addEventListener('click', e => {
    const k = e.target.closest('th')?.dataset.k; if (!k) return;
    sort = sort.k === k ? { k, d: -sort.d } : { k, d: ['up', 'n', 'loot', 'rep', 'seen'].includes(k) ? -1 : 1 };
    render();
  });
  $('oRegBtn').addEventListener('click', e => {
    e.stopPropagation();
    const p = $('oRegPop'); p.hidden = !p.hidden;
    if (!p.hidden) { renderRegions(); $('oRegQ').focus(); }
  });
  document.addEventListener('click', e => { if (!$('oRegPop').hidden && !e.target.closest('.rpick')) $('oRegPop').hidden = true; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $('oRegPop').hidden = true; });
  $('oRegQ').addEventListener('input', renderRegions);
  $('oRegList').addEventListener('change', e => { const r = e.target.dataset.r; if (r == null) return; e.target.checked ? reg.add(r) : reg.delete(r); save(); render(); });
  $('oRegPop').querySelector('.rbar').addEventListener('click', e => {
    const f = e.target.dataset.f; if (!f) return;
    reg.clear(); if (f === 'map') for (const r of TA.highlighted) reg.add(r);
    save(); render();
  });
  $('oPre').addEventListener('change', e => {
    if (e.target.value === '' || +e.target.value === cur) return;
    save(); use(+e.target.value); save(); render();
  });
  $('oPreDel').addEventListener('click', async () => {
    const p = from(); if (!p) return;
    if (!await askConfirm(`Remove ${p.x}|${p.y} and its regions from the list?`, { ok: 'Remove' })) return;
    pre.splice(cur, 1); use(0); save(); render();
  });
  for (const id of ['oMin', 'oDist', 'oStale']) $(id).addEventListener('input', () => { save(); render(); });
  $('oHideStale').addEventListener('change', () => { save(); render(); });
  setInterval(() => { if (TA.curTab === 'oases') render(); }, 60000);   // keep "x min ago" and stale marks current

  $('oPasteBtn').addEventListener('click', () => { const p = $('oPaste'); p.hidden = !p.hidden; if (!p.hidden) $('oText').focus(); });
  $('oRead').addEventListener('click', () => { if (load($('oText').value)) { $('oText').value = ''; $('oPaste').hidden = true; } });
  $('oHarBtn').addEventListener('click', () => $('oHar').click());
  $('oHar').addEventListener('change', e => { loadFiles([...e.target.files]); e.target.value = ''; });
  $('oases').addEventListener('dragover', e => { e.preventDefault(); });
  $('oases').addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files.length) loadFiles([...e.dataTransfer.files]); });
  $('oClear').addEventListener('click', async () => {
    if (!await askConfirm('Forget all loaded oasis data in this browser?', { ok: 'Forget all' })) return;
    oases = {}; try { localStorage.removeItem(OA_KEY); } catch (e) { /* none */ }
    $('oMsg').textContent = ''; render();
  });
  $('oCopy').addEventListener('click', async e => {
    const text = [cols.map(c => c.t).join('\t'), ...shown.map(r => cols.map(c => c.txt ? c.txt(r) : c.k === 'dist' ? (r.dist == null ? '' : r.dist.toFixed(1)) : r[c.k]).join('\t'))].join('\n');
    const btn = e.currentTarget, old = btn.textContent;
    try { await navigator.clipboard.writeText(text); btn.textContent = '✓ Copied'; } catch (_) { window.prompt('Copy:', text); }
    setTimeout(() => { btn.textContent = old; }, 1600);
  });

  // ----- "Add village" dialog: the chosen village (typed x|y wins over the dropdowns) and its regions; its own region starts ticked -----
  const dlg = $('oDlg'), dlgReg = new Set(); let dlgAuto = '';
  const pick = $('oPick');
  const dlgXY = () => TA.xyOf(pick.querySelector('[data-r=xy]')) || TA.parseXY(pick.querySelector('[data-r=vil]').value);
  function dlgSync() {
    const xy = dlgXY(), own = xy ? TA.regionAt(xy.x, xy.y) : '';
    if (own !== dlgAuto) { if (dlgAuto) dlgReg.delete(dlgAuto); if (own) dlgReg.add(own); dlgAuto = own; }
    const known = xy && pre.some(p => p.x === xy.x && p.y === xy.y);
    $('oDlgSel').innerHTML = xy ? `Chosen: <b>${esc(villageName(xy.x, xy.y))}</b> (${xy.x}|${xy.y})${own ? ' in ' + esc(own) : ''}${known ? ' · <span class="warn">already in your list: its regions will be replaced</span>' : ''}` : '<span class="warn">Pick a village or type x|y</span>';
    $('oDlgOk').textContent = known ? 'Save village' : 'Add village';
    $('oDlgReg').innerHTML = regChecklist(dlgReg, $('oDlgQ').value);
  }
  TA.buildPicker('oPick', dlgSync, 'bare');
  function dlgOk() {
    const xy = dlgXY(); if (!xy) { dlgSync(); return; }
    dlg.open = false; addVillage(xy, [...dlgReg]);
  }
  $('oAddBtn').addEventListener('click', () => {
    dlgReg.clear(); dlgAuto = ''; TA.xySet(pick.querySelector('[data-r=xy]'), null); $('oDlgQ').value = '';
    dlgSync(); dlg.open = true;
  });
  $('oDlgQ').addEventListener('input', () => { $('oDlgReg').innerHTML = regChecklist(dlgReg, $('oDlgQ').value); });
  $('oDlgReg').addEventListener('change', e => { const r = e.target.dataset.r; if (r == null) return; e.target.checked ? dlgReg.add(r) : dlgReg.delete(r); });
  $('oDlgOk').addEventListener('click', dlgOk);
  $('oDlgCancel').addEventListener('click', () => { dlg.open = false; });
  // Enter in a text field adds the village (the region filter only filters)
  dlg.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type === 'text') { e.preventDefault(); if (e.target.id !== 'oDlgQ') dlgOk(); }
  });

  TA.tabs.oases = { render };
}
