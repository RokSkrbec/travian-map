// Trade routes: pasted from the game's Marketplace → Trade routes page; kept in this browser only.
// trd.v: source village "x|y" → {name, at, routes:[{to:"x|y"|null, name, travel:sec, rows:[[wood,clay,iron,crop,startMinute,merchants,off?]]}]}
// Each row runs once a day at its start time (server time); merchants travel there and back in 2 × travel time.
import { $, esc, fmt, pad, hms, xyKey, stored } from '../lib/util.js';
import { askConfirm } from '../lib/confirm.js';

const RES = [['Wood', '#a8743f'], ['Clay', '#d9773b'], ['Iron', '#9aa4ad'], ['Crop', '#e2c044']];

export function initTrade(TA) {
  const store = stored(TA.SK('trade'), { v: {}, tz: 0, map: 1 }), trd = store.value;
  let trSel = '';               // village key the routes list is narrowed to
  const trOpen = new Set();     // route groups with their single start times shown
  let trHits = [];              // merchant markers drawn on the map, for the tooltip

  function save() {
    if (store.save()) return;
    $('trMsg').className = 'pmsg err';
    $('trMsg').textContent = 'Could not save in this browser (storage full?)';
  }

  // ----- reading the pasted page -----
  function parse(text) {
    const L = text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/−/g, '-').split(/\r?\n/).map(s => s.trim());
    const own = {}; let src = '', tz = null, m;
    L.forEach((s, i) => {
      if ((m = s.match(/^\((-?\d+)\s*\|\s*(-?\d+)\)$/)) && i && L[i - 1]) own[L[i - 1]] = xyKey(+m[1], +m[2]);
      if (/^Population:/.test(s) && i) src = L[i - 1];
      if ((m = s.match(/^Server time:.*\(UTC\s*([+-]\s*\d+)?/))) tz = +(m[1] || '0').replace(/\s/g, '');
    });
    const routes = []; let cur = null, nums = [], wantN = false;
    for (const s of L) {
      if ((m = s.match(/^To:\s*(.+)$/))) { cur = { name: m[1].trim(), to: null, travel: 0, rows: [] }; routes.push(cur); nums = []; wantN = false; continue; }
      if (!cur) continue;
      if ((m = s.match(/^Travel time:\s*(\d+):(\d{2}):(\d{2})/))) { cur.travel = +m[1] * 3600 + +m[2] * 60 + +m[3]; continue; }
      if (/^(Add route|No trade route selected|Activate all|Create new trade route)/.test(s)) { cur = null; continue; }
      if ((m = s.match(/^(\d{1,2}):(\d{2})$/))) { if (nums.length >= 4) { cur.rows.push([...nums.slice(-4), +m[1] * 60 + +m[2], 0]); wantN = true; } nums = []; continue; }
      if (/^\d[\d,.\s]*$/.test(s)) { const n = +s.replace(/[,.\s]/g, ''); if (wantN) { cur.rows[cur.rows.length - 1][5] = n; wantN = false; } else nums.push(n); }
    }
    return { own, src, tz, routes: routes.filter(r => r.rows.length) };
  }

  let byXY = null, byXYFor = null;   // "x|y" → map village (rebuilt if the village list changes)
  const vil = k => {
    if (byXYFor !== TA.V) { byXY = new Map(); for (const v of TA.V) byXY.set(xyKey(v[0], v[1]), v); byXYFor = TA.V; }
    return byXY.get(k);
  };

  function read() {
    const msg = $('trMsg'), res = parse($('trText').value);
    if (!res.routes.length) { msg.className = 'pmsg err'; msg.textContent = 'No trade routes found. Open Marketplace → Trade routes in the game, press ⌘A / Ctrl+A, copy and paste the whole page.'; return false; }
    const sk = res.own[res.src];
    if (!sk) { msg.className = 'pmsg err'; msg.textContent = "Couldn't tell which village these routes are from. Copy the whole page, including the village list on the right (⌘A / Ctrl+A)."; return false; }
    const me = vil(sk), lost = [];
    for (const r of res.routes) {
      r.to = res.own[r.name] || null;
      if (!r.to) {   // not one of your villages: find it on the map by name (yours first)
        const c = TA.V.filter(v => v[4] === r.name), mine = me ? c.filter(v => v[5] === me[5]) : [];
        const v = (mine.length === 1 ? mine : c.length === 1 ? c : [])[0];
        if (v) r.to = xyKey(v[0], v[1]); else lost.push(r.name);
      }
    }
    if (res.tz != null) trd.tz = res.tz;
    const first = !Object.keys(trd.v).length;
    const was = new Set();   // keep what was switched off
    for (const r of (trd.v[sk] || { routes: [] }).routes) for (const row of r.rows) if (row[6]) was.add(r.name + '@' + row[4]);
    for (const r of res.routes) for (const row of r.rows) if (was.has(r.name + '@' + row[4])) row[6] = 1;
    trd.v[sk] = { name: res.src, at: Date.now(), routes: res.routes };
    if (first) trd.map = 1;
    save();
    const n = res.routes.reduce((s, r) => s + r.rows.length, 0);
    msg.className = lost.length ? 'pmsg warn' : 'pmsg ok';
    msg.textContent = `${res.src} (${sk}): read ${res.routes.length} route${res.routes.length > 1 ? 's' : ''} with ${n} deliveries a day.`
      + (lost.length ? ` Not found on the map: ${lost.join(', ')} (no line drawn for ${lost.length > 1 ? 'them' : 'it'}).` : '');
    render();
    return true;
  }

  // ----- times: start minutes are server time; trd.tz is the server's UTC offset (read from the pasted page) -----
  const tzMs = () => (+trd.tz || 0) * 36e5;
  const dayStart = now => Math.floor((now + tzMs()) / 864e5) * 864e5 - tzMs();   // this server day's midnight
  const clock = ms => { const d = new Date(ms + tzMs()); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds()); };
  const local = ms => new Date(ms).toLocaleTimeString('en-GB');
  const hm = min => pad(Math.floor(min / 60)) + ':' + pad(min % 60);
  const active = row => !row[6];   // row[6]=1: switched off by hand
  const sum4 = rows => rows.reduce((a, row) => { for (let k = 0; k < 4; k++) a[k] += row[k]; return a; }, [0, 0, 0, 0]);

  function trips(now) {   // every delivery on the road now: out = loaded on the way there, else returning empty
    const out = [], d0 = dayStart(now);
    for (const sk in trd.v) for (const r of trd.v[sk].routes) {
      const T = r.travel * 1000; if (!T) continue;
      for (const row of r.rows.filter(active)) for (const d of [-1, 0]) {
        const dep = d0 + d * 864e5 + row[4] * 6e4, t = now - dep;
        if (t >= 0 && t < 2 * T) out.push({ sk, r, row, dep, T, out: t < T, f: t < T ? t / T : (t - T) / T });
      }
    }
    return out;
  }
  function nextArrival(r, now) {
    let best = Infinity; const d0 = dayStart(now);
    for (const row of r.rows.filter(active)) for (const d of [-1, 0, 1]) {
      const a = d0 + d * 864e5 + row[4] * 6e4 + r.travel * 1000;
      if (a > now && a < best) best = a;
    }
    return best === Infinity ? null : best;
  }
  function startTimes(mins) {   // 24 starts an hour apart → "every hour", else the list with hourly runs joined
    mins = [...mins].sort((a, b) => a - b);
    if (mins.length === 24 && mins.every((m, i) => m === mins[0] + i * 60)) return mins[0] ? `every hour at :${pad(mins[0])}` : 'every hour';
    const out = [];
    for (let i = 0; i < mins.length;) {
      let j = i; while (j + 1 < mins.length && mins[j + 1] === mins[j] + 60) j++;
      out.push(j - i >= 2 ? `${hm(mins[i])}–${hm(mins[j])} hourly` : mins.slice(i, j + 1).map(hm).join(', '));
      i = j + 1;
    }
    return out.join(', ');
  }
  const nameOf = k => {
    for (const sk in trd.v) if (sk === k) return trd.v[sk].name;
    for (const sk in trd.v) for (const r of trd.v[sk].routes) if (r.to === k) return r.name;
    const v = vil(k); return v ? v[4] : k;
  };
  const resCells = (a, cls = '') => a.map(n => `<td class="num${n ? '' : ' z'}${cls}">${n ? fmt(Math.round(n)) : '–'}</td>`).join('')
    + `<td class="num tot${cls}">${fmt(Math.round(a[0] + a[1] + a[2] + a[3]))}</td>`;
  const resHead = () => RES.map(([n, c]) => `<th class="num"><span class="rd" style="background:${c}"></span>${n}</th>`).join('') + '<th class="num">Total</th>';

  // ----- the tab -----
  function setMap(on) {
    trd.map = on ? 1 : 0; save();
    $('trMap').checked = $('optTrade').checked = !!on;
    if (TA.curTab === 'map') TA.draw();
  }

  function render() {
    $('trMap').checked = $('optTrade').checked = !!trd.map;
    const srcs = Object.keys(trd.v), now = Date.now();
    $('trVilBox').hidden = !srcs.length;
    if (!srcs.length) { $('trSum').innerHTML = ''; $('trRoutes').innerHTML = '<div class="empty">No trade routes yet. Paste a village\'s Trade routes page above.</div>'; return; }
    if (trSel && !srcs.includes(trSel) && !srcs.some(sk => trd.v[sk].routes.some(r => (r.to || '?' + r.name) === trSel))) trSel = '';
    const day = trd.per === 'd', F = day ? 1 : 1 / 24, PER = day ? 'per day' : 'per hour';   // a day's deliveries, or / 24 for an hour
    $('trPer').value = day ? 'd' : 'h';
    $('trVilH').textContent = `Resources ${PER}, by village`;

    // per village: what arrives and what leaves
    const byVil = new Map(), at = k => { if (!byVil.has(k)) byVil.set(k, { in: [0, 0, 0, 0], out: [0, 0, 0, 0], nIn: 0, nOut: 0 }); return byVil.get(k); };
    let deliveries = 0, merch = 0; const all = [0, 0, 0, 0];
    for (const sk of srcs) for (const r of trd.v[sk].routes) {
      const on = r.rows.filter(active); if (!on.length) continue;
      const s = sum4(on), a = at(sk), b = at(r.to || '?' + r.name);
      for (let k = 0; k < 4; k++) { a.out[k] += s[k] * F; b.in[k] += s[k] * F; all[k] += s[k] * F; }
      a.nOut++; b.nIn++; deliveries += on.length;
    }
    const road = trips(now); for (const t of road) merch += t.row[5];
    const st = (l, v, sub = '', cls = '') => `<div class="st${cls ? ' ' + cls : ''}"><span>${l}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
    $('trSum').innerHTML =
      st('Active routes', srcs.reduce((s, sk) => s + trd.v[sk].routes.filter(r => r.rows.some(active)).length, 0), `from ${srcs.length} village${srcs.length > 1 ? 's' : ''}`)
      + st('Deliveries a day', fmt(deliveries))
      + st('Shipped ' + PER, fmt(Math.round(all[0] + all[1] + all[2] + all[3])), RES.map(([n], k) => all[k] ? `${n.toLowerCase()} ${fmt(Math.round(all[k]))}` : '').filter(Boolean).join(' · '), 'hot')
      + st('Merchants on the road', fmt(merch), `${road.filter(t => t.out).length} loaded · ${road.filter(t => !t.out).length} returning`)
      + st('Server time', `<span class="trClk">${clock(now)}</span>`, `UTC${trd.tz >= 0 ? '+' : ''}${+trd.tz || 0}`);

    const total = x => x[0] + x[1] + x[2] + x[3];
    const keys = [...byVil.keys()].sort((a, b) => { const A = byVil.get(a), B = byVil.get(b); return total(B.in) - total(A.in) || total(B.out) - total(A.out) || nameOf(a).localeCompare(nameOf(b)); });
    $('trVil').querySelector('thead').innerHTML = `<tr><th rowspan="2">Village</th><th rowspan="2">x|y</th><th colspan="5" class="grp">Arriving ${PER}</th><th colspan="5" class="grp">Leaving ${PER}</th><th rowspan="2" class="num" title="Arriving minus leaving, all resources">Net</th></tr><tr>${resHead()}${resHead()}</tr>`;
    $('trVil').querySelector('tbody').innerHTML = keys.map(k => {
      const o = byVil.get(k), net = Math.round(total(o.in)) - Math.round(total(o.out)), unk = k[0] === '?';
      return `<tr class="fr${trSel === k ? ' sel' : ''}" data-k="${esc(k)}" title="${o.nIn} route${o.nIn === 1 ? '' : 's'} in · ${o.nOut} out · click to show only these"><td>${esc(unk ? k.slice(1) : nameOf(k))}</td><td>${unk ? '<span class="tag warn">not on map</span>' : esc(k)}</td>${resCells(o.in)}${resCells(o.out)}<td class="num tot ${net > 0 ? 'up' : net < 0 ? 'down' : ''}">${net > 0 ? '+' : ''}${fmt(Math.round(net))}</td></tr>`;
    }).join('');

    // routes, one card per pasted village
    let html = trSel ? `<div class="bar" style="justify-content:flex-start;gap:8px;margin:14px 0 0"><span class="note">Showing routes from or to <b>${esc(trSel[0] === '?' ? trSel.slice(1) : nameOf(trSel))}</b></span><wa-button size="s" appearance="plain" data-all>Show all</wa-button></div>` : '';
    for (const sk of srcs) {
      const S = trd.v[sk], rs = S.routes.filter(r => !trSel || trSel === sk || (r.to || '?' + r.name) === trSel);
      if (!rs.length) continue;
      html += `<div class="pcard"><header><h3>${esc(S.name)} <span class="note">(${esc(sk)})</span></h3><span class="note">${S.routes.length} route${S.routes.length > 1 ? 's' : ''} · pasted ${new Date(S.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span><wa-button size="s" appearance="plain" data-del="${esc(sk)}" style="margin-left:auto" title="Forget this village's routes">Remove</wa-button></header>
        <div class="tw"><table class="ptab ftab rlist2"><thead><tr><th>To</th><th>Travel</th><th>Starts (server time)</th><th class="num">Merch.</th>${RES.map(([n, c]) => `<th class="num"><span class="rd" style="background:${c}"></span>${n}</th>`).join('')}<th class="num" title="${day ? 'Resources per day on this route, all active deliveries' : 'Resources per hour on this route: a day\'s deliveries / 24'}">${day ? 'Per day' : 'Per hour'}</th><th>Next arrival</th></tr></thead><tbody>`;
      for (const r of rs) {
        const ri = S.routes.indexOf(r), groups = new Map(), on = r.rows.filter(active);   // rows with the same load are shown together
        for (const row of r.rows) { const g = row.slice(0, 4).concat(row[5]).join(','); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(row); }
        const nx = nextArrival(r, now), perAmount = sum4(on).reduce((a, b) => a + b, 0) * F, n = groups.size;
        let first = true;
        for (const [g, rows] of groups) {
          const R = rows[0], ga = rows.filter(active), id = sk + '#' + ri + '#' + g, open = trOpen.has(id);
          const span = n + [...groups.keys()].filter(k => trOpen.has(sk + '#' + ri + '#' + k)).length;
          html += `<tr class="${ga.length ? '' : 'off'}">${first ? `<td class="to${on.length ? '' : ' off'}" rowspan="${span}"><input type="checkbox" class="rt" data-sk="${esc(sk)}" data-ri="${ri}"${on.length ? ' checked' : ''}${on.length && on.length < r.rows.length ? ' data-mixed="1"' : ''} title="Route active: untick to leave it out of the totals and the map">${esc(r.name)} ${r.to ? `<span class="note">(${esc(r.to)})</span>` : '<span class="tag warn">not on map</span>'}</td><td rowspan="${span}">${hms(r.travel)}</td>` : ''}`
            + `<td class="g">${n > 1 ? `<input type="checkbox" class="rt" data-sk="${esc(sk)}" data-ri="${ri}" data-g="${g}"${ga.length ? ' checked' : ''}${ga.length && ga.length < rows.length ? ' data-mixed="1"' : ''} title="These start times active">` : ''}${ga.length ? startTimes(ga.map(x => x[4])) : 'off'} <span class="note">· ${ga.length}×/day${ga.length < rows.length && ga.length ? ` · ${rows.length - ga.length} off` : ''}</span><button class="ghost hbtn" data-open="${esc(id)}" title="Switch single start times on or off">${open ? 'hide' : 'times'} ▾</button></td><td class="num">${R[5] || '?'}</td>${R.slice(0, 4).map(v => `<td class="num${v ? '' : ' z'}">${v ? fmt(v) : '–'}</td>`).join('')}`
            + (first ? `<td class="num tot" rowspan="${span}">${fmt(Math.round(perAmount))}</td><td rowspan="${span}">${nx ? `${clock(nx)} <span class="note cd" data-t="${nx}">in ${hms((nx - now) / 1000)}</span>` : '–'}</td>` : '') + '</tr>';
          if (open) html += `<tr><td colspan="6"><div class="hcs">${[...rows].sort((a, b) => a[4] - b[4]).map(x => `<button class="hc${active(x) ? '' : ' off'}" data-sk="${esc(sk)}" data-ri="${ri}" data-m="${x[4]}" data-g="${g}" title="${active(x) ? 'Active: click to switch off' : 'Off: click to switch on'}">${hm(x[4])}</button>`).join('')}</div></td></tr>`;
          first = false;
        }
      }
      html += '</tbody></table></div></div>';
    }
    $('trRoutes').innerHTML = html;
    $('trRoutes').querySelectorAll('input.rt[data-mixed]').forEach(cb => { cb.indeterminate = true; });
  }

  // ----- events -----
  const readAndClear = () => { if (read()) $('trText').value = ''; };
  $('trRead').addEventListener('click', readAndClear);
  $('trText').addEventListener('paste', () => setTimeout(readAndClear, 0));
  $('trClear').addEventListener('click', async () => {
    if (!await askConfirm('Forget all pasted trade routes in this browser?', { ok: 'Forget all' })) return;
    trd.v = {}; trSel = ''; save(); $('trMsg').textContent = ''; render();
  });
  $('trPer').addEventListener('change', e => { trd.per = e.target.value; save(); render(); });
  $('trMap').addEventListener('change', e => setMap(e.target.checked));
  $('optTrade').addEventListener('change', e => setMap(e.target.checked));
  $('trShow').addEventListener('click', () => {
    setMap(1); TA.setTab('map');
    const pts = []; for (const sk in trd.v) { pts.push(sk); for (const r of trd.v[sk].routes) if (r.to) pts.push(r.to); }
    TA.fitTiles(pts);
  });
  $('trVil').addEventListener('click', e => {
    const tr = e.target.closest('tr.fr'); if (!tr) return;
    trSel = trSel === tr.dataset.k ? '' : tr.dataset.k; render();
  });
  const rowsOf = el => {
    const r = trd.v[el.dataset.sk].routes[+el.dataset.ri], g = el.dataset.g;
    return g == null ? r.rows : r.rows.filter(x => x.slice(0, 4).concat(x[5]).join(',') === g);
  };
  $('trRoutes').addEventListener('change', e => {
    const cb = e.target.closest('input.rt'); if (!cb) return;
    for (const x of rowsOf(cb)) { if (cb.checked) x.length = Math.min(x.length, 6); else x[6] = 1; }
    save(); render();
  });
  $('trRoutes').addEventListener('click', async e => {
    const el = e.target.closest('button.hc, [data-open], [data-del], [data-all]'); if (!el) return;
    if (el.matches('button.hc')) {
      const x = rowsOf(el).find(x => x[4] === +el.dataset.m); if (!x) return;
      if (x[6]) x.length = 6; else x[6] = 1;
      save(); render();
    } else if (el.dataset.open != null) {
      const k = el.dataset.open; trOpen.has(k) ? trOpen.delete(k) : trOpen.add(k); render();
    } else if (el.dataset.del != null) {
      const k = el.dataset.del;
      if (!await askConfirm(`Forget the trade routes of ${trd.v[k].name}?`, { ok: 'Forget' })) return;
      delete trd.v[k]; save(); render();
    } else { trSel = ''; render(); }
  });

  // clocks and countdowns tick; the merchants on the map move
  setInterval(() => {
    if (!Object.keys(trd.v).length) return;
    if (TA.curTab === 'trade') {
      const now = Date.now(); let stale = false;
      document.querySelectorAll('#trade .trClk').forEach(el => { el.textContent = clock(now); });
      document.querySelectorAll('#trRoutes .cd').forEach(el => { const t = +el.dataset.t; if (t <= now) stale = true; else el.textContent = 'in ' + hms((t - now) / 1000); });
      if (stale) render();
    } else if (TA.curTab === 'map' && trd.map && !TA.dragging) TA.draw();
  }, 2000);

  // ----- on the Map tab: a line per route (offset to its right, so routes both ways stay apart) and a marker per group of merchants -----
  function drawMap() {
    trHits = [];
    if (!trd.map) return;
    const srcs = Object.keys(trd.v); if (!srcs.length) return;
    const ctx = TA.ctx, scale = TA.scale, P = k => { const [x, y] = k.split('|').map(Number); return TA.toScreen(x, y); };
    const off = Math.max(2, Math.min(6, scale * .35)), seg = {};
    ctx.save(); ctx.lineCap = 'round';
    for (const sk of srcs) for (const r of trd.v[sk].routes) {
      if (!r.to || r.to === sk || !r.rows.some(active)) continue;
      const [a, b] = P(sk), [c, d] = P(r.to), L = Math.hypot(c - a, d - b) || 1, nx = -(d - b) / L * off, ny = (c - a) / L * off;
      const x1 = a + nx, y1 = b + ny, x2 = c + nx, y2 = d + ny, ang = Math.atan2(y2 - y1, x2 - x1), rr = Math.max(4, scale * .7), hl = Math.max(6, Math.min(11, scale));
      const ex = x2 - Math.cos(ang) * rr, ey = y2 - Math.sin(ang) * rr; seg[sk + '>' + r.to] = [x1, y1, x2, y2];
      ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = 'rgba(95,205,210,.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.fillStyle = 'rgba(95,205,210,.95)'; ctx.beginPath(); ctx.moveTo(ex, ey);
      ctx.lineTo(ex - hl * Math.cos(ang - .45), ey - hl * Math.sin(ang - .45)); ctx.lineTo(ex - hl * Math.cos(ang + .45), ey - hl * Math.sin(ang + .45)); ctx.closePath(); ctx.fill();
    }
    const ends = new Set();
    for (const sk of srcs) for (const r of trd.v[sk].routes) if (r.to && r.rows.some(active)) { ends.add(sk); ends.add(r.to); }
    for (const k of ends) {   // a ring on every village a route starts or ends at
      const [x, y] = P(k), rr = Math.max(5, scale * .75);
      ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(95,205,210,.95)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.stroke();
    }
    const R = Math.max(5, Math.min(12, scale * .45));
    for (const t of trips(Date.now())) {
      const s = seg[t.sk + '>' + t.r.to]; if (!s) continue;
      const f = t.out ? t.f : 1 - t.f, x = s[0] + (s[2] - s[0]) * f, y = s[1] + (s[3] - s[1]) * f;
      if (t.out) {   // a small pie of what it carries
        const tot = t.row[0] + t.row[1] + t.row[2] + t.row[3] || 1; let a0 = -Math.PI / 2;
        for (let k = 0; k < 4; k++) { if (!t.row[k]) continue; const a1 = a0 + t.row[k] / tot * Math.PI * 2; ctx.fillStyle = RES[k][1]; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, R, a0, a1); ctx.closePath(); ctx.fill(); a0 = a1; }
        ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.arc(x, y, R * .7, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      }
      trHits.push({ x, y, r: t.out ? R : R * .7, t });
    }
    ctx.restore();
  }

  function hitHtml(mx, my) {
    if (!trHits.length) return '';
    const now = Date.now(), hits = trHits.filter(h => Math.hypot(h.x - mx, h.y - my) <= h.r + 3);
    if (!hits.length) return '';
    return hits.slice(0, 4).map(({ t }) => {
      const S = trd.v[t.sk], load = t.row.slice(0, 4).map((n, k) => n ? `${fmt(n)} ${RES[k][0].toLowerCase()}` : '').filter(Boolean).join(', ') || 'nothing';
      if (t.out) { const a = t.dep + t.T; return `<b>Merchants → ${esc(t.r.name)}</b>\nfrom ${esc(S.name)} (${esc(t.sk)})\n${t.row[5] || '?'} merchants carrying ${load}\nleft ${clock(t.dep)} · arrives <b>${clock(a)}</b> server time (in ${hms((a - now) / 1000)})\nyour time ${local(a)}`; }
      const b = t.dep + 2 * t.T;
      return `<b>Merchants returning → ${esc(S.name)}</b>\ndelivered ${load} to ${esc(t.r.name)} at ${clock(t.dep + t.T)}\n${t.row[5] || '?'} merchants, empty · back <b>${clock(b)}</b> server time (in ${hms((b - now) / 1000)})`;
    }).join('\n\n') + (hits.length > 4 ? `\n\n+${hits.length - 4} more here` : '');
  }

  $('optTrade').checked = !!trd.map;
  TA.tabs.trade = { render, drawMap, hitHtml };
}
