import { initTrade } from './tabs/trade.js';
import { initBuilder } from './tabs/builder.js';
import { initOases } from './tabs/oases.js';
import { initFarms } from './tabs/farms.js';
import { initAttacks } from './tabs/attacks.js';
import { initPlans } from './tabs/plans.js';
// the original app: still one classic script (global names, inline handlers), so it is loaded by URL, not imported
import appUrl from './legacy/app.js?url';
// TravAtlas loader: pick the world, fetch its data from the data repo, then start the app.
// The app (src/legacy/app.js) is still one global script, so what it uses from here goes on window.
// Builds the same DATA the page used to get inlined: villages, region outlines, 8 days of history, renames.
const DATA_URL='https://rokskrbec.github.io/travatlas-data/', HOME_WORLD='rog.x2.europe', HIST_DAYS=8;
const WORLD=(new URLSearchParams(location.search).get('w') || (()=>{ try{ return localStorage.getItem('travatlas-world'); }catch(e){} })() || HOME_WORLD).toLowerCase();
// storage key per world; the first world keeps the keys it had before TravAtlas
const SK=k=>WORLD===HOME_WORLD ? 'travian-rog-x2-'+k : 'travatlas:'+WORLD+':'+k;
const taGet=u=>fetch(DATA_URL+u).then(r=>{ if (!r.ok) throw new Error(u+': '+r.status); return r.json(); });
const taDayCache=new Map(), taDay=d=>{ if (!taDayCache.has(d)) taDayCache.set(d, taGet(WORLD+'/days/'+d+'.json').catch(e=>{ taDayCache.delete(d); throw e; })); return taDayCache.get(d); };
let TA_SIZE=200, TA_LATEST=null;
const taXY=f=>{ const W=2*TA_SIZE+1; return [(f-1)%W-TA_SIZE, TA_SIZE-Math.floor((f-1)/W)]; };
// latest.json villages by tile, for names and tribes that the slim days leave out
let taByField=new Map(), taTribeOf=new Map();
// a slim day as old-style rows: [villageId, x, y, playerId, tribe, pop, village, player, alliance]
function taRows(j){
  const out=[], v=j.v;
  for (let i=0;i<v.length;i+=3){ const f=v[i], pid=v[i+1], pop=v[i+2], t=taByField.get(f), pl=j.p[pid]||['',0], [x,y]=taXY(f);
    const same=t&&t[3]===pid;
    out.push([t?t[1]:-f, x, y, pid, t?t[2]:(taTribeOf.get(pid)||0), pop, t?t[5]:'', pl[0], j.a[pl[1]]||'']); }
  return out;
}
function taHistory(days){   // days: [[date, rows]] oldest first; port of the old build's history()
  const byF=days.map(([,rows])=>new Map(rows.map(r=>[r[1]+'|'+r[2], r])));
  const players=byF.map(d=>{ const p=new Map(); for (const r of d.values()){ let e=p.get(r[3]); if(!e) p.set(r[3], e=[0,r[8],r[7]]); e[0]+=r[5]; } return p; });
  const last=byF.length-1, ev=[], grew=new Map();
  for (let i=1;i<=last;i++){ const a=byF[i-1], b=byF[i], pa=players[i-1], pb=players[i];
    for (const [k,r] of b){ const o=a.get(k);
      if ((o && (o[3]!==r[3] || r[5]>o[5])) || (!o && pa.has(r[3]))){ let g=grew.get(r[3]); if(!g) grew.set(r[3], g=new Set()); g.add(i); }
      if (!o) ev.push(['new', i, r[1], r[2], r[6], r[7], r[8], r[5], r[4], pa.has(r[3])?0:1]);
      else if (o[3]!==r[3]) ev.push(['conq', i, r[1], r[2], r[6], r[7], r[8], r[5], r[4], o[7]+(o[8]?' ['+o[8]+']':'')]); }
    for (const [k,r] of a) if (!b.has(k)) ev.push(['gone', i, r[1], r[2], r[6], r[7], r[8], r[5], r[4], pb.has(r[3])?0:1]);
    for (const [uid,e] of pb){ const o=pa.get(uid); if (o && o[1]!==e[1]) ev.push(['ally', i, 0, 0, '', e[2], e[1], e[0], 0, o[1]]); } }
  const pp={}, pg={};
  for (const uid of players[last].keys()){ pp[uid]=players.map(p=>p.has(uid)?p.get(uid)[0]:-1);
    pg[uid]=players.map((_,i)=>grew.get(uid)?.has(i)?'1':'0').join(''); }
  return {dates:days.map(d=>d[0]), byF, pp, pg, ev};
}
async function taBoot(){
  const sub=document.getElementById('worldSub'), sel=document.getElementById('worldSel');
  sub.textContent='Loading '+WORLD+' …';
  // GitHub Pages caches for 10 min, so servers.json gets a new key every 5 min
  const REGIONS_ALL=await fetch(new URL('data/regions.json', document.baseURI)).then(r=>r.json());
  const servers=await taGet('servers.json?t='+Math.floor(Date.now()/3e5)), worlds=servers.worlds.filter(w=>w.days&&w.days.length);
  const world=worlds.find(w=>w.id===WORLD);
  const nat=new Intl.Collator('en',{numeric:true}), taLabel=w=>{ const b=w.name.replace(/ - x\d+$/,''); return b+(/ x\d+$/.test(b)?'':' x'+w.speed)+(w.id.startsWith('rog.')?' · regions':'')+(w.ended?' (ended)':''); };
  worlds.sort((a,b)=>(!!a.ended-!!b.ended)||nat.compare(taLabel(a),taLabel(b)));
  // grouped by game region; wa-select needs wa-option elements
  const GROUPS=['International','Europe','America','Asia','Arabics'], groupOf=w=>GROUPS.find(g=>w.name.startsWith(g))||'Other';
  const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  sel.innerHTML=[...GROUPS,'Other'].map(g=>{ const ws=worlds.filter(w=>groupOf(w)===g); return ws.length ? `<small>${g}</small>`+ws.map(w=>`<wa-option value="${esc(w.id)}">${esc(taLabel(w))}</wa-option>`).join('') : ''; }).join('');
  sel.value=WORLD;
  sel.addEventListener('change',()=>{ if (sel.value===WORLD) return; try{ localStorage.setItem('travatlas-world', sel.value); }catch(e){} location.href=location.pathname+'?w='+encodeURIComponent(sel.value); });
  if (!world){ sub.textContent='No data for "'+WORLD+'". Pick a game world above.'; return; }
  try{ localStorage.setItem('travatlas-world', WORLD); }catch(e){}
  const L=await taGet(WORLD+'/latest.json?v='+(world.hash||world.date)); TA_LATEST=L; TA_SIZE=L.size||200;
  for (const r of L.v){ taByField.set(r[0], r); if (!taTribeOf.has(r[3])) taTribeOf.set(r[3], r[2]); }
  // [x, y, region, tribe, villageName, player, alliance, population, flags, victoryPoints, villageId, playerId]
  const v=L.v.map(r=>{ const [x,y]=taXY(r[0]), pl=L.p[r[3]]||['',0]; return [x, y, r[8]||'', r[2], r[5], pl[0], L.a[pl[1]]||'', r[4], r[6], r[7], r[1], r[3]]; });
  // region outlines are the official ones of the Reign of Gods map; only worlds whose villages carry those regions get them
  const regNames=new Set(v.map(r=>r[2]).filter(Boolean)), regions=REGIONS_ALL.filter(r=>regNames.has(r.n));
  // history: the last HIST_DAYS days (older ones load on demand under "Day & changes")
  const dates=world.days.slice(-HIST_DAYS), today=dates[dates.length-1];
  const old=await Promise.all(dates.slice(0,-1).map(d=>taDay(d).then(taRows).catch(()=>null)));
  const todayRows=L.v.map(r=>{ const [x,y]=taXY(r[0]), pl=L.p[r[3]]||['',0]; return [r[1], x, y, r[3], r[2], r[4], r[5], pl[0], L.a[pl[1]]||'']; });
  const days=dates.slice(0,-1).map((d,i)=>[d, old[i]]).filter(d=>d[1]).concat([[L.date||today, todayRows]]);
  const h=taHistory(days);
  h.vp=v.map(r=>{ const k=r[0]+'|'+r[1]; return h.byF.map(d=>d.has(k)?d.get(k)[5]:-1); }); delete h.byF;
  // alliance renames: same alliance id, new tag (exact, thanks to the ids in the data)
  const ren=[]; let prevA=null;
  for (const d of world.days.slice(-HIST_DAYS)){ const j=d===L.date?L:await taDay(d).catch(()=>null); if (!j) continue;
    if (prevA) for (const [id,tag] of Object.entries(j.a)) if (prevA[id] && prevA[id]!==tag) ren.push([prevA[id], tag, d]);
    prevA=j.a; }
  const speed=world.speed||1;
  window.__TA={regions, v, h, ren, days:world.days, updated:(world.date||L.date), url:world.url,
    troopSpeed: speed>=10?4:speed>=2?2:1, plans: WORLD===HOME_WORLD, world};
  document.title=`${world.name} – TravAtlas`;
  sub.textContent=`${world.url.replace('https://','')} · ${regions.length?'official region outlines · ':''}map.sql of ${L.date}`;
  if (!window.__TA.plans){ document.querySelector('[data-tab=plans]')?.remove(); document.getElementById('apBtn').style.display='none';
    document.getElementById('ovBadge').closest('.panel').hidden=true; }
  const s=document.createElement('script'); s.src=appUrl;   // a hashed file name in the build, so a deploy never mixes old and new code
  s.onload=()=>initTabs(window.TA); document.body.append(s);
}
Object.assign(window, {WORLD, SK, taDay, taRows});
// Tabs that live in src/tabs/: they register in TA.tabs once the app script has made TA.
function initTabs(TA){
  initPlans(TA); initFarms(TA); initAttacks(TA); initTrade(TA); initBuilder(TA); initOases(TA);
  if (TA.tabs[TA.curTab]) TA.tabs[TA.curTab].render();   // opened straight on one of these tabs (#trade, #builder, #oases)
  else if (TA.curTab==='map') TA.draw();                  // the routes on the map
}
export const boot=()=>taBoot().catch(e=>{ document.getElementById('worldSub').textContent='Could not load the map data: '+e.message; console.error(e); });
