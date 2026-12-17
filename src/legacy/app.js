// The original app (one global script). Tabs move out of here into src/ one by one.
const DATA = window.__TA;
const N = 401, MIN = -200, S = N / 185;
const REG = DATA.regions, names = REG.map(r => r.n), NR = names.length;
const nameIdx = Object.fromEntries(names.map((n, i) => [n, i]));
// village row: [x, y, regionIdx, tribe, villageName, player, alliance, population, flags(1=capital,2=city,4=harbor), victoryPoints, villageId, playerId]
const V = DATA.v.map(a => [a[0], a[1], nameIdx[a[2]] ?? -1, ...a.slice(3)]);
const TRIBES = {1:['Romans','#e5534b'],2:['Teutons','#4f8fe6'],3:['Gauls','#3fcf6e'],5:['Natars','#a0a0a0'],6:['Egyptians','#f0cf3a'],7:['Huns','#b56cf0'],8:['Spartans','#f58b35']};
// The bridge the tab modules in src/tabs/ use. They register in TA.tabs as {render, drawMap?, hitHtml?}.
const TA = window.TA = {
  tabs: {}, TRIBES, SK,
  get V(){ return V; },
  get curTab(){ return curTab; }, setTab: t=>setTab(t), draw: ()=>draw(),
  get dragging(){ return !!drag; },
  names, url: DATA.url, data: DATA, get plan(){ return plan; }, set plan(p){ plan=p; }, planLoaded(){ renderOverlayPanel(); if (main.clientWidth){ paintBase(); draw(); } },
  nameIdx, get allies(){ return allies; }, get allyByTag(){ return allyByTag; }, get regStats(){ return regStats; }, get allyVP(){ return allyVP; },
  defaultColor: (tag,kind,list)=>defaultColor(tag,kind,list), ovSw: (ai,st)=>ovSw(ai,st),
  gotoRegion(rn){ const r=nameIdx[rn]; setTab('map'); if (anchor[r]){ checked.add(r); refresh(); centerOn(anchor[r].col,anchor[r].row); } }, syncUrl: ()=>syncUrlSoon(), xyHtml: a=>xyHtml(a), wireXY: (box, onChange, onEnter)=>wireXY(box, onChange, onEnter), parseXY: t=>parseXY(t), regionAt: (x,y)=>regionAt(x,y), villageAt: (x,y)=>vAt.get((200-y)*N+(x-MIN)),
  get lastRow(){ return lastRow; }, get highlighted(){ return [...checked].map(r=>names[r]); },   // the last clicked table row; regions highlighted on the map
  buildPicker: (id, onAdd, mode)=>buildPicker(id, onAdd, mode), xyOf: box=>xyOf(box), xySet: (box, xy)=>xySet(box, xy),   // village picker (alliance → player → village, or x|y)
  get ctx(){ return ctx; }, get scale(){ return scale; },
  toScreen: (x,y)=>[ox+(x-MIN+.5)*scale, oy+(200-y+.5)*scale],
  fitTiles(keys){   // zoom the map to a list of "x|y" tiles, with a small margin
    if (!keys.length) return; const P=keys.map(k=>k.split('|').map(Number)), xs=P.map(p=>p[0]), ys=P.map(p=>p[1]);
    const x0=Math.min(...xs)-4, x1=Math.max(...xs)+4, y0=Math.min(...ys)-4, y1=Math.max(...ys)+4;
    scale=Math.max(1, Math.min(40, Math.min(main.clientWidth/(x1-x0+1), main.clientHeight/(y1-y0+1))));
    ox=main.clientWidth/2-((x0+x1)/2-MIN+.5)*scale; oy=main.clientHeight/2-(200-(y0+y1)/2+.5)*scale; draw(); },
};
const vAt = new Map(); for (const v of V) vAt.set((200-v[1])*N + (v[0]-MIN), v);
// the villages the map shows: today's, or an older snapshot picked under "Day & changes"
let MV = V, mvAt = vAt;
// alliance renames found by the build (old tag → new tag, recognised by the players moving together); older days use the newest name
const ALLY_REN = new Map(); for (const [o,n] of (DATA.ren||[])) ALLY_REN.set(o,n);
const allyCanon = t => { let x=t, k=0; while (ALLY_REN.has(x) && k++<20) x=ALLY_REN.get(x); return x; };


// ---------- colours ----------
const colors = names.map((_, i) => {
  const h = (i * 137.508) % 360, s = 45 + (i % 3) * 12, l = 42 + ((i * 7) % 4) * 6;
  return `hsl(${h.toFixed(1)},${s}%,${l}%)`;
});
function hslToRgb(str){ const c=document.createElement('canvas').getContext('2d'); c.fillStyle=str; const h=c.fillStyle; return [parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]; }
const rgb = colors.map(hslToRgb);
const counts = new Array(NR).fill(0);
for (const [, , r] of V) if (r >= 0) counts[r]++;

// ---------- rasterise the official region outlines onto the 401x401 tile grid ----------
const grid = new Int16Array(N*N).fill(-1);   // index = row*N+col, row 0 = y 200 (north)
{
  const oc = document.createElement('canvas'); oc.width = N; oc.height = N;
  const octx = oc.getContext('2d', { willReadFrequently: true });
  REG.forEach((reg, r) => {
    octx.setTransform(1,0,0,1,0,0); octx.clearRect(0,0,N,N);
    octx.setTransform(S,0,0,S,0,0); octx.fillStyle = '#000';
    for (const d of reg.d) octx.fill(new Path2D(d), 'evenodd');
    const px = octx.getImageData(0,0,N,N).data;
    for (let i = 0; i < N*N; i++) if (px[i*4+3] >= 128) grid[i] = r;
  });
}
// close hairline gaps between neighbouring outlines (does not grow into open sea)
for (let pass = 0; pass < 2; pass++) {
  const g2 = grid.slice();
  for (let row=1; row<N-1; row++) for (let col=1; col<N-1; col++) {
    const i=row*N+col; if (grid[i]>=0) continue;
    const c={}; let best=-1, bc=0;
    for (let dy=-1; dy<=1; dy++) for (let dx=-1; dx<=1; dx++) { const r=grid[i+dy*N+dx]; if(r<0) continue; c[r]=(c[r]||0)+1; if(c[r]>bc){bc=c[r];best=r;} }
    if (bc >= 5) g2[i] = best;
  }
  grid.set(g2);
}
// check against the server's own village list, then let villages override (they are ground truth)
let agree = 0, nVil = 0;
for (const [x,y,r] of V) {
  if (r<0) continue; const i=(200-y)*N+(x-MIN); nVil++;
  if (grid[i]===r) { agree++; continue; }
  // The outline is a smoothed drawing, so a few villages sit 1-3 tiles outside their region.
  // Repaint the shortest tile path from the village back to its region, so the correction joins
  // the region instead of leaving a lone coloured tile that looks like a village dot.
  const prev=new Map([[i,-1]]); let q=[i], found=-1;
  for (let d=0; d<6 && found<0 && q.length; d++) {
    const nq=[];
    for (const j of q) { const row=(j/N)|0, col=j%N;
      for (const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1]]) { const rr=row+dr, cc=col+dc;
        if (rr<0||cc<0||rr>=N||cc>=N) continue; const k=rr*N+cc; if (prev.has(k)) continue;
        prev.set(k,j); if (grid[k]===r) { found=k; break; } nq.push(k); }
      if (found>=0) break; }
    q=nq;
  }
  if (found<0) continue;   // far from its outline (rare): leave the map alone; the tooltip still shows the village's own region
  for (let j=prev.get(found); j!==-1; j=prev.get(j)) grid[j]=r;
}
// Merge tiny leftover slivers (no village on them) into the region around them, so the map has no
// stray single-tile specks that could be mistaken for village markers.
{
  const hasV=new Uint8Array(N*N); for (const [x,y] of V) hasV[(200-y)*N+(x-MIN)]=1;
  const seen=new Uint8Array(N*N), D4=[[1,0],[-1,0],[0,1],[0,-1]];
  for (let i=0;i<N*N;i++){
    if (seen[i]||grid[i]<0) continue;
    const r=grid[i], comp=[i], st=[i]; seen[i]=1; let vil=false;
    while (st.length){ const j=st.pop(); if (hasV[j]) vil=true; const row=(j/N)|0, col=j%N;
      for (const [dr,dc] of D4){ const rr=row+dr, cc=col+dc; if(rr<0||cc<0||rr>=N||cc>=N) continue; const k=rr*N+cc;
        if (!seen[k]&&grid[k]===r){ seen[k]=1; st.push(k); comp.push(k); } } }
    if (comp.length>3 || vil) continue;
    const c={}; let best=-1, bc=0;
    for (const j of comp){ const row=(j/N)|0, col=j%N;
      for (const [dr,dc] of D4){ const rr=row+dr, cc=col+dc; if(rr<0||cc<0||rr>=N||cc>=N) continue; const n=grid[rr*N+cc];
        if (n<0||n===r) continue; c[n]=(c[n]||0)+1; if (c[n]>bc){ bc=c[n]; best=n; } } }
    if (best>=0) for (const j of comp) grid[j]=best;
  }
}
const ACCURACY = { agree, checked: nVil };

// ---------- label anchor: interior tile (max distance to border) per region ----------
const dist = new Int16Array(N*N);
{
  const q = [];
  for (let row=0; row<N; row++) for (let col=0; col<N; col++) {
    const i=row*N+col, r=grid[i]; if (r<0) continue;
    let edge = row==0||col==0||row==N-1||col==N-1;
    if (!edge) edge = grid[i-1]!==r||grid[i+1]!==r||grid[i-N]!==r||grid[i+N]!==r;
    if (edge) { dist[i]=1; q.push(i); } else dist[i]=0;
  }
  for (let h=0; h<q.length; h++) { const i=q[h], r=grid[i];
    for (const j of [i-1,i+1,i-N,i+N]) if (j>=0&&j<N*N&&grid[j]===r&&dist[j]===0) { dist[j]=dist[i]+1; q.push(j); } }
}
const anchor = new Array(NR).fill(null), area = new Array(NR).fill(0);
for (let i=0;i<N*N;i++){ const r=grid[i]; if(r<0) continue; area[r]++; if(!anchor[r]||dist[i]>anchor[r].d) anchor[r]={d:dist[i],row:Math.floor(i/N),col:i%N}; }

// ---------- base image ----------
const base = document.createElement('canvas'); base.width=N; base.height=N;
// ---------- light / dark theme (saved in this browser; the first visit follows the system setting) ----------
const LIGHT=()=>document.documentElement.dataset.theme==='light';
function setTheme(t){ document.documentElement.dataset.theme=t; try{ localStorage.setItem('travian-rog-x2-theme',t); }catch(e){}
  const b=document.getElementById('themeBtn'); b.textContent=t==='light'?'☾':'☀'; b.title=t==='light'?'Switch to dark':'Switch to light';
  if (typeof paintBase==='function' && typeof grid!=='undefined'){ paintBase(); if (curTab==='map') draw(); } }
document.getElementById('themeBtn').onclick=()=>setTheme(LIGHT()?'dark':'light');
{ const b=document.getElementById('themeBtn'); b.textContent=LIGHT()?'☾':'☀'; b.title=LIGHT()?'Switch to dark':'Switch to light'; }
function paintBase(){
  const bctx=base.getContext('2d'), img=bctx.createImageData(N,N);
  ovRegions=overlayRegions(); const ovOn=ovRegions.size>0, ovRgb={};
  for (const l of ovRegions.values()) for (const e of l){ const k=e.ai+e.st; if(!ovRgb[k]) ovRgb[k]=ovRgbOf(e.ai,e.st); }
  const L=LIGHT(), sea=L?[176,202,226]:[28,46,66];
  for (let i=0;i<N*N;i++){ const r=grid[i], o=i*4;
    if (r<0){ img.data[o]=sea[0]; img.data[o+1]=sea[1]; img.data[o+2]=sea[2]; img.data[o+3]=255; continue; }
    if (ovOn){   // plan overlay: plan regions in alliance shades (diagonal stripes when shared), the rest grey
      const l=ovRegions.get(r), dim=checked.size && !checked.has(r);
      if (!l){ const g=L?(dim?196:214):(dim?36:44); img.data[o]=g; img.data[o+1]=g+2; img.data[o+2]=g+6; img.data[o+3]=255; continue; }
      const row=i/N|0, col=i%N, e=l.length>1 ? l[Math.floor((row+col)/4)%l.length] : l[0], c=ovRgb[e.ai+e.st];
      let f=dim?.5:1; if (e.st==='enemy' && ((row-col)%5+5)%5===0) f*=.3;   // enemy: dark hatching
      img.data[o]=c[0]*f; img.data[o+1]=c[1]*f; img.data[o+2]=c[2]*f; img.data[o+3]=255; continue; }
    // Region colours off: plain grey land so village colours stand out (highlighted regions a bit lighter)
    if (!opt('optColors')){ const g = L ? (checked.size && checked.has(r) ? 236 : 204) : (checked.size && checked.has(r) ? 92 : 58);
      img.data[o]=g; img.data[o+1]=g+2; img.data[o+2]=g+6; img.data[o+3]=255; continue; }
    let [a,b,c]=rgb[r];
    if (opt('optVillages') && opt('optMute') && !(checked.size && checked.has(r))){ if (L){ a=a*.55+105; b=b*.55+108; c=c*.55+112; } else { a=a*.55+25; b=b*.55+28; c=c*.55+32; } }
    if (checked.size && !checked.has(r)){ const k=L?160:20; a=a*.35+k; b=b*.35+k; c=c*.35+k; }
    img.data[o]=a; img.data[o+1]=b; img.data[o+2]=c; img.data[o+3]=255; }
  bctx.putImageData(img,0,0);
}
// ---------- alliance plans overlay ----------
// friendly alliances get cool colours, enemies warm ones (far-apart hues first)
// Each plan alliance has its own colour (hex, saved in plans.json and editable in the Plans tab).
// The coalition's alliances use the colours from its own map; others get a generated one:
// cool colours for friendly alliances, warm ones for enemies.
const OV_ST=['taken','settling','planned'];
const KNOWN_COLORS={'B.U.':'#4f96d9','BUPhx':'#a12c93','BU-UN':'#4fa72e','NEFES':'#ffffff','NnFn':'#bf0000','C&D':'#cccd02'};
const GEN_HUES={friend:[135,215,185,265,95,160,240,200], enemy:[0,30,55,320,345,15,42,295]};
const toHex=c=>'#'+c.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
const hexRgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
function defaultColor(tag,kind,list){
  if (KNOWN_COLORS[tag]) return KNOWN_COLORS[tag];
  const used=new Set(list.map(a=>(a.color||'').toLowerCase()).concat(Object.values(KNOWN_COLORS))), H=GEN_HUES[kind==='enemy'?'enemy':'friend'];
  for (let k=0;k<32;k++){ const hex=toHex(hslToRgb(`hsl(${H[k%H.length]+(k>=H.length?12*Math.floor(k/H.length):0)},${kind==='enemy'?85:75}%,${k>=H.length?42:50}%)`)); if (!used.has(hex)) return hex; }
  return '#888888';
}
// shades of an alliance's colour: taken = the colour itself, settling now = darker, planned next = lighter; enemies = the colour (hatched)
const mixRgb=(c,t,f)=>c.map((v,i)=>v+(t[i]-v)*f);
const OV_MIX={taken:null, enemy:null, settling:[[0,0,0],.42], planned:[[255,255,255],.55]};
function ovRgbOf(ai,st){ const a=plan.alliances[ai], c=hexRgb(a&&a.color||'#888888'), m=OV_MIX[st]; return m?mixRgb(c,m[0],m[1]):c; }
const ovCss=(ai,st)=>toHex(ovRgbOf(ai,st));
const ovSw=(ai,st)=>st==='enemy' ? `repeating-linear-gradient(135deg,${ovCss(ai,st)} 0 3px,rgba(0,0,0,.65) 3px 4.5px)` : ovCss(ai,st);
const OV_KEY=SK('overlay');
let ovOff=new Set(); try{ ovOff=new Set(JSON.parse(localStorage.getItem(OV_KEY)||'[]')); }catch(e){}   // alliances the viewer unticked
// region index -> [{ai, tag, st, team, n}] for the alliances shown on the map (best status per alliance)
function overlayRegions(){
  const m=new Map(); if (typeof plan==='undefined') return m;
  plan.alliances.forEach((a,ai)=>{ if (ovOff.has(a.tag)) return;
    const put=(rn,st,extra)=>{ const r=nameIdx[rn]; if (r==null) return; let l=m.get(r); if(!l){ l=[]; m.set(r,l); }
      const e=l.find(x=>x.ai===ai);
      if (!e) l.push({ai,tag:a.tag,st,...extra}); else if (OV_ST.indexOf(st)<OV_ST.indexOf(e.st)) Object.assign(e,{st,...extra}); else if (st==='settling'&&e.st==='settling') e.team+=', '+extra.team; };
    if (a.kind==='enemy'){ a.taken.forEach(rn=>put(rn,'enemy',{})); return; }
    a.taken.forEach(rn=>put(rn,'taken',{}));
    a.teams.forEach(t=>put(t.region,'settling',{team:t.name}));
    a.planned.forEach((p,i)=>put(p.region,'planned',{n:i+1, team:p.team}));
  });
  return m;
}
let ovRegions=new Map();
const ovText=e=>e.tag+': '+(e.st==='enemy'?'enemy-held':e.st==='taken'?'taken':e.st==='settling'?'settling'+(e.team?' ('+e.team+')':''):'planned #'+e.n+(e.team?' ('+e.team+')':''));
const STORE=SK('highlighted');
const checked=new Set((()=>{ try{ return JSON.parse(localStorage.getItem(STORE)||'[]').map(n=>nameIdx[n]).filter(r=>r!=null); }catch(e){ return []; } })());

// ---------- view ----------
const main=document.getElementById('main'), cv=document.getElementById('cv'), ctx=cv.getContext('2d'), tip=document.getElementById('tip');
let scale=2, ox=0, oy=0; const dpr=window.devicePixelRatio||1;
const opt = id => document.getElementById(id).checked;
function fit(){ const w=main.clientWidth,h=main.clientHeight; if (!w||!h){ needFit=true; return; } scale=Math.min(w,h)/N*0.97; ox=(w-N*scale)/2; oy=(h-N*scale)/2; }
// Keep the map on screen: if it is smaller than the view along an axis, centre it on that axis;
// otherwise don't let its edge come in further than a small margin.
function clampView(w,h){
  const M=40, W=N*scale;
  ox = W<=w-2*M ? (w-W)/2 : Math.min(M, Math.max(w-M-W, ox));
  oy = W<=h-2*M ? (h-W)/2 : Math.min(M, Math.max(h-M-W, oy));
}
function draw(){
  const w=main.clientWidth,h=main.clientHeight; clampView(w,h); cv.width=w*dpr; cv.height=h*dpr; cv.style.width=w+'px'; cv.style.height=h+'px';
  ctx.setTransform(dpr,0,0,dpr,0,0); ctx.fillStyle=LIGHT()?'#e6eaef':'#14171c'; ctx.fillRect(0,0,w,h);
  ctx.imageSmoothingEnabled=false; ctx.drawImage(base,ox,oy,N*scale,N*scale);
  const c0=Math.max(0,Math.floor(-ox/scale)), c1=Math.min(N-1,Math.ceil((w-ox)/scale));
  const r0=Math.max(0,Math.floor(-oy/scale)), r1=Math.min(N-1,Math.ceil((h-oy)/scale));
  // 1px tile grid (like the in-game map), faded in as tiles get big enough to tell apart
  if (opt('optTiles') && scale >= 6) {
    const a = Math.min(1, (scale-6)/6) * .22, px = v => (Math.round(v*dpr)+.5)/dpr;
    ctx.save(); ctx.strokeStyle=`rgba(0,0,0,${a})`; ctx.lineWidth=1/dpr; ctx.beginPath();
    const yT=Math.max(0,oy+r0*scale), yB=Math.min(h,oy+(r1+1)*scale), xL=Math.max(0,ox+c0*scale), xR=Math.min(w,ox+(c1+1)*scale);
    for (let col=c0; col<=c1+1; col++){ const X=px(ox+col*scale); ctx.moveTo(X,yT); ctx.lineTo(X,yB); }
    for (let row=r0; row<=r1+1; row++){ const Y=px(oy+row*scale); ctx.moveTo(xL,Y); ctx.lineTo(xR,Y); }
    ctx.stroke(); ctx.restore();
  }
  if (opt('optBorders')) {
    ctx.strokeStyle='rgba(0,0,0,.75)'; ctx.lineWidth=Math.max(1,scale/6); ctx.beginPath();
    for (let row=r0;row<=r1;row++) for (let col=c0;col<=c1;col++){ const r=grid[row*N+col];
      if (col<N-1 && grid[row*N+col+1]!==r){ const X=ox+(col+1)*scale; ctx.moveTo(X,oy+row*scale); ctx.lineTo(X,oy+(row+1)*scale); }
      if (row<N-1 && grid[(row+1)*N+col]!==r){ const Y=oy+(row+1)*scale; ctx.moveTo(ox+col*scale,Y); ctx.lineTo(ox+(col+1)*scale,Y); } }
    ctx.stroke();
  }
  if (opt('optGrid')) {
    ctx.strokeStyle=LIGHT()?'rgba(0,0,0,.16)':'rgba(255,255,255,.12)'; ctx.lineWidth=1; ctx.beginPath(); ctx.font='11px system-ui'; ctx.fillStyle=LIGHT()?'rgba(0,0,0,.55)':'rgba(255,255,255,.45)';
    for (let v=-200; v<=200; v+=50){ const X=ox+(v-MIN+.5)*scale, Y=oy+(200-v+.5)*scale;
      ctx.moveTo(X,oy); ctx.lineTo(X,oy+N*scale); ctx.moveTo(ox,Y); ctx.lineTo(ox+N*scale,Y);
      ctx.fillText(v,X+3,Math.max(12,oy+12)); ctx.fillText(v,Math.max(3,ox+3),Y-3); }
    ctx.stroke();
  }
  if (opt('optVillages')) drawVillages(c0,c1,r0,r1);
  drawFocus();
  if (opt('optLabels')) {
    ctx.textAlign='center'; ctx.textBaseline='middle';
    for (let r=0;r<NR;r++){ const a=anchor[r]; if(!a) continue;
      const fs=Math.max(9,Math.min(22, scale*Math.sqrt(area[r])/5.5));
      ctx.font=`600 ${fs}px system-ui`; const X=ox+(a.col+.5)*scale, Y=oy+(a.row+.5)*scale;
      ctx.lineWidth=3; ctx.strokeStyle='rgba(0,0,0,.8)'; ctx.strokeText(names[r],X,Y);
      ctx.fillStyle= checked.has(r) ? '#f0c36a' : (checked.size ? 'rgba(255,255,255,.6)' : '#fff'); ctx.fillText(names[r],X,Y);
      const ol=ovRegions.get(r);
      if (ol && fs>=10){ const f2=Math.max(9,fs*.62); ctx.font=`500 ${f2}px system-ui`; const t=ol.map(ovText).join(' / ');
        ctx.strokeText(t,X,Y+fs*.6+f2*.6); ctx.fillStyle='rgba(255,255,255,.9)'; ctx.fillText(t,X,Y+fs*.6+f2*.6); } }
  }
  for (const t of Object.values(TA.tabs)) if (t.drawMap) try{ t.drawMap(); }catch(e){ console.error(e); }
  afterDraw(); captureView(); syncUrlSoon();
}
// ---------- villages ----------
const tribeOn = new Set(Object.keys(TRIBES).map(Number));
function vStatus(v){ return v[8]&2 ? 'city' : v[8]&1 ? 'capital' : 'normal'; }
function vVisible(v){
  const st=vStatus(v);
  if (st==='normal' && !opt('stNormal')) return false;
  if (st==='capital' && !opt('stCapital')) return false;
  if (st==='city' && !opt('stCity')) return false;
  if (!tribeOn.has(v[3])) return false;
  if (opt('optVP') && !(v[9]>0)) return false;
  if (opt('optInSel') && checked.size && !checked.has(v[2])) return false;
  if (v[7] < (+document.getElementById('minPop').value||0)) return false;
  const w=document.getElementById('who').value.trim().toLowerCase();
  if (w && !v[5].toLowerCase().includes(w)) return false;
  if (allyOn.size && !allyOn.has(allyCanon(v[6]))) return false;
  return true;
}
function drawVillages(c0,c1,r0,r1){
  const b=Math.max(2, scale*0.55), close=scale>=3, layers={normal:[],capital:[],city:[]};
  for (const v of visible()){ const col=v[0]-MIN, row=200-v[1]; if(col<c0||col>c1||row<r0||row>r1) continue; layers[vStatus(v)].push(v); }
  ctx.lineWidth=1; ctx.strokeStyle='rgba(0,0,0,.85)';
  for (const st of ['normal','capital','city']) for (const v of layers[st]){
    const X=ox+(v[0]-MIN+.5)*scale, Y=oy+(200-v[1]+.5)*scale; ctx.fillStyle=vColor(v);
    ctx.beginPath();
    if (st==='city'){ const s=b*1.8; ctx.rect(X-s/2,Y-s/2,s,s); }
    else ctx.arc(X,Y, st==='capital'? (close? b*.9 : b*.75) : b*.55, 0, Math.PI*2);
    ctx.fill(); ctx.stroke();
    if (st==='capital' && close){ ctx.beginPath(); ctx.arc(X,Y,b*.9+1.6,0,Math.PI*2); ctx.strokeStyle='#fff'; ctx.stroke(); ctx.strokeStyle='rgba(0,0,0,.85)'; }
    if (v[9]>0 && scale>=4){ ctx.beginPath(); ctx.arc(X,Y,b*1.25+2,0,Math.PI*2); ctx.strokeStyle='#f0c36a'; ctx.lineWidth=1.5; ctx.stroke(); ctx.lineWidth=1; ctx.strokeStyle='rgba(0,0,0,.85)'; }
  }
  if (cmp && cmpOn.has('gone')){                     // villages gone since the compared day: a cross where they were
    const s=Math.max(2.5, b*.7); ctx.lineWidth=Math.max(1.5, s/2.2); ctx.strokeStyle=CMP.gone[1]; ctx.beginPath();
    for (const v of cmp.gone){ const col=v[0]-MIN, row=200-v[1]; if(col<c0||col>c1||row<r0||row>r1||!vVisible(v)) continue;
      const X=ox+(col+.5)*scale, Y=oy+(row+.5)*scale; ctx.moveTo(X-s,Y-s); ctx.lineTo(X+s,Y+s); ctx.moveTo(X+s,Y-s); ctx.lineTo(X-s,Y+s); }
    ctx.stroke(); ctx.lineWidth=1; ctx.strokeStyle='rgba(0,0,0,.85)';
  }
}
// filtered village list, recomputed only when a filter actually changes
let visSig=null, visCache=[];
function filterSig(){
  return [opt('stNormal'),opt('stCapital'),opt('stCity'),[...tribeOn].sort().join(','),opt('optVP'),opt('optInSel'),
    opt('optInSel')?[...checked].sort().join(','):'', document.getElementById('minPop').value, document.getElementById('who').value.trim().toLowerCase(),
    [...allyOn].sort().join('|'), dayKey()].join(';');
}
function visible(){ const s=filterSig(); if (s!==visSig){ visSig=s; visCache=MV.filter(v=>vVisible(v) && cmpShown(v)); } return visCache; }

// villages picked from the list get a ring on the map
let focus=[];
function drawFocus(){
  if (!focus.length) return;
  const b=Math.max(2, scale*0.55);
  ctx.lineWidth=2.5; ctx.strokeStyle='#f0c36a';
  for (const v of focus){ const X=ox+(v[0]-MIN+.5)*scale, Y=oy+(200-v[1]+.5)*scale;
    ctx.beginPath(); ctx.arc(X,Y,b*1.6+5,0,Math.PI*2); ctx.stroke(); }
  ctx.lineWidth=1;
}

function afterDraw(){
  const vis=visible();
  document.getElementById('vcount').textContent=`Showing ${vis.length} of ${MV.length} villages`;
  const tribesOff=Object.keys(TRIBES).length-tribeOn.size, stOff=['stNormal','stCapital','stCity'].filter(id=>!opt(id)).length;
  document.getElementById('typeBadge').textContent = tribesOff||stOff ? 'filtered' : '';
  const nf=[document.getElementById('who').value.trim(), +document.getElementById('minPop').value>0, opt('optVP'), opt('optInSel')&&checked.size].filter(Boolean).length;
  document.getElementById('filtBadge').textContent = nf ? `${nf} active` : '';
  document.getElementById('regBadge').textContent = checked.size ? `${checked.size} highlighted` : '';
  if (!document.getElementById('res').hidden && resSig!==visSig) renderResults();
}

// ---------- players & villages list ----------
const TYPE_NAME={normal:'Village',capital:'Capital',city:'City'};
const RES_COLS={
  players:[
    {k:'name',  h:'Player',   get:p=>p.name},
    {k:'ally',  h:'Alliance', get:p=>p.ally},
    {k:'tribe', h:'Tribe',    get:p=>p.tribe},
    {k:'n',     h:'Vill.',    get:p=>p.n,   num:1},
    {k:'pop',   h:'Pop.',     get:p=>p.pop, num:1},
    {k:'vp',    h:'VP',       get:p=>p.vp,  num:1}],
  villages:[
    {k:'name',  h:'Village',  get:v=>v[4]},
    {k:'xy',    h:'x|y',      get:v=>`${v[0]}|${v[1]}`, sort:v=>v[0]*1000+v[1]},
    {k:'player',h:'Player',   get:v=>v[5]},
    {k:'ally',  h:'Alliance', get:v=>v[6]},
    {k:'region',h:'Region',   get:v=>v[2]>=0?names[v[2]]:''},
    {k:'type',  h:'Type',     get:v=>TYPE_NAME[vStatus(v)]},
    {k:'pop',   h:'Pop.',     get:v=>v[7], num:1},
    {k:'vp',    h:'VP',       get:v=>v[9], num:1}],
};
const resSort={players:{k:'pop',dir:-1}, villages:{k:'pop',dir:-1}};
let resSig=null, resLimit=300, resRows=[];
const resTab=()=>document.querySelector('input[name=resTab]:checked').value;
function playersOf(vis){
  const m=new Map();
  for (const v of vis){ let p=m.get(v[5]); if(!p){ p={name:v[5],ally:v[6],tribes:new Set(),n:0,pop:0,vp:0,vs:[]}; m.set(v[5],p); }
    p.tribes.add(v[3]); p.n++; p.pop+=v[7]; p.vp+=v[9]; p.vs.push(v); }
  for (const p of m.values()) p.tribe=[...p.tribes].map(t=>(TRIBES[t]||['?'])[0]).join(', ');
  return [...m.values()];
}
function renderResults(){
  resSig=visSig;
  const tab=resTab(), cols=cmp&&tab==='villages' ? [...RES_COLS.villages, CHG_COL] : RES_COLS[tab], so=resSort[tab], vis=visible();
  let rows = tab==='players' ? playersOf(vis) : vis.slice();
  const q=document.getElementById('resQ').value.trim().toLowerCase();
  if (q) rows=rows.filter(r=> tab==='players' ? (r.name+' '+r.ally).toLowerCase().includes(q)
    : (r[4]+' '+r[5]+' '+r[6]+' '+`${r[0]}|${r[1]}`).toLowerCase().includes(q));
  const col=cols.find(c=>c.k===so.k)||cols[0], key=col.sort||col.get;
  rows.sort((a,b)=>{ const x=key(a), y=key(b); return (typeof x==='number' ? x-y : String(x).localeCompare(String(y)))*so.dir; });
  resRows=rows;
  const players = tab==='players' ? rows.length : new Set(rows.map(v=>v[5])).size;
  document.getElementById('resNote').textContent = tab==='players'
    ? `${rows.length} players · ${rows.reduce((s,p)=>s+p.n,0)} villages · ${rows.reduce((s,p)=>s+p.pop,0)} population. Click a player to show their villages on the map.`
    : `${rows.length} villages of ${players} players. Click a village to jump to it.`;
  document.querySelector('#resTable thead').innerHTML='<tr>'+cols.map(c=>`<th data-k="${c.k}" class="${c.num?'num':''}${c.k===so.k?' on':''}">${c.h}${c.k===so.k?(so.dir>0?' ▲':' ▼'):''}</th>`).join('')+'</tr>';
  const shown=rows.slice(0,resLimit);
  document.querySelector('#resTable tbody').innerHTML=shown.map((r,i)=>'<tr data-i="'+i+'">'+cols.map(c=>{
    let val=c.get(r);
    if (c.k==='name' && tab==='villages') val=`<span class="sw" style="background:${vColor(r)}"></span>${esc(val)}`;
    else if (c.k==='tribe' && tab==='players') val=[...r.tribes].map(t=>`<span class="sw" style="background:${(TRIBES[t]||['','#fff'])[1]}"></span>`).join('')+esc(val);
    else val=esc(val);
    return `<td class="${c.num?'num':''}" title="${typeof c.get(r)==='string'?esc(c.get(r)):''}">${val}</td>`; }).join('')+'</tr>').join('');
  const more=document.getElementById('resMore');
  more.hidden = rows.length<=resLimit; more.textContent=`Show all ${rows.length}`;
}
document.querySelector('#resTable thead').addEventListener('click',e=>{
  const th=e.target.closest('th'); if(!th) return; const so=resSort[resTab()];
  if (so.k===th.dataset.k) so.dir*=-1; else { so.k=th.dataset.k; so.dir = ([...RES_COLS[resTab()], CHG_COL].find(c=>c.k===so.k)||{}).num ? -1 : 1; }
  renderResults();
});
document.querySelector('#resTable tbody').addEventListener('click',e=>{
  const tr=e.target.closest('tr'); if(!tr) return; const r=resRows[+tr.dataset.i];
  if (resTab()==='villages'){ focus=[r]; scale=Math.max(scale,8); ox=main.clientWidth/2-(r[0]-MIN+.5)*scale; oy=main.clientHeight/2-(200-r[1]+.5)*scale; draw(); return; }
  focus=r.vs; let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
  for (const v of r.vs){ x0=Math.min(x0,v[0]); x1=Math.max(x1,v[0]); y0=Math.min(y0,v[1]); y1=Math.max(y1,v[1]); }
  const w=main.clientWidth, h=main.clientHeight;
  scale=Math.max(1, Math.min(14, Math.min(w/(x1-x0+16), h/(y1-y0+16))));
  ox=w/2-((x0+x1)/2-MIN+.5)*scale; oy=h/2-(200-(y0+y1)/2+.5)*scale; draw();
});
document.getElementById('resMore').onclick=()=>{ resLimit=1e9; renderResults(); };
document.querySelectorAll('input[name=resTab]').forEach(r=>r.addEventListener('change',()=>{ resLimit=300; renderResults(); }));
document.getElementById('resQ').addEventListener('input',()=>renderResults());
// right-hand panels: Players & villages ('res') or Alliance plans ('ap'), one at a time
function setSidePanel(which){
  const cx=(main.clientWidth/2-ox)/scale;              // keep the same map point centred
  document.getElementById('res').hidden=which!=='res'; document.getElementById('resBtn').hidden=which==='res';
  document.getElementById('ap').hidden=which!=='ap'; document.getElementById('apBtn').hidden=which==='ap';
  ox=main.clientWidth/2-cx*scale;
  try{ localStorage.setItem(SK('list'), which==='res'?'1':''); localStorage.setItem(SK('ap'), which==='ap'?'1':''); }catch(e){}
  if (which==='ap') renderApPanel();
  resSig=null; draw();
}
const setResOpen=open=>setSidePanel(open?'res':'');
document.getElementById('resBtn').onclick=()=>setResOpen(true);
document.getElementById('resClose').onclick=()=>{ focus=[]; setResOpen(false); };
document.getElementById('resCopy').onclick=async e=>{
  const tab=resTab(), cols=RES_COLS[tab];
  const tsv=[cols.map(c=>c.h).join('\t'), ...resRows.map(r=>cols.map(c=>String(c.get(r)).replace(/[\t\n]/g,' ')).join('\t'))].join('\n');
  const btn=e.currentTarget, old=btn.textContent;
  try { await navigator.clipboard.writeText(tsv); btn.textContent=`Copied ${resRows.length} rows`; }
  catch(err){ const ta=document.createElement('textarea'); ta.value=tsv; document.body.appendChild(ta); ta.select();
    let ok=false; try{ ok=document.execCommand('copy'); }catch(_){} ta.remove();
    if (ok) btn.textContent=`Copied ${resRows.length} rows`;
    else { const box=document.getElementById('copyBox'); box.hidden=false; const a=box.querySelector('textarea'); a.value=tsv; a.focus(); a.select(); return; } }
  setTimeout(()=>btn.textContent=old, 1800);
};

// expansion panels remember whether they're open
{
  const KEY=SK('panels'); let st={}; try{ st=JSON.parse(localStorage.getItem(KEY)||'{}'); }catch(e){}
  document.querySelectorAll('.panel[data-k]').forEach(d=>{   // <wa-details> in the sidebar
    if (d.dataset.k in st) d.open=st[d.dataset.k];
    const save=open=>e=>{ if (e.target!==d) return; st[d.dataset.k]=open; try{ localStorage.setItem(KEY, JSON.stringify(st)); }catch(e){} };
    d.addEventListener('wa-show',save(true)); d.addEventListener('wa-hide',save(false));
  });
}
// reset every village filter (region highlights stay)
document.getElementById('resetAll').onclick=()=>{
  for (const id of ['stNormal','stCapital','stCity']) document.getElementById(id).checked=true;
  for (const id of ['optVP','optInSel']) document.getElementById(id).checked=false;
  document.getElementById('minPop').value=0; document.getElementById('who').value='';
  Object.keys(TRIBES).forEach(id=>tribeOn.add(+id)); document.querySelectorAll('#tribeF input').forEach(i=>i.checked=true);
  allyOn.clear(); focus=[]; allyChanged();
};
{
  const tf=document.getElementById('tribeF'), tc={}; for (const v of V) tc[v[3]]=(tc[v[3]]||0)+1;
  for (const [id,[nm,col]] of Object.entries(TRIBES)){
    const l=document.createElement('label'); l.innerHTML=`<input type="checkbox" checked><span class="sw" style="background:${col}"></span>${nm} <span style="opacity:.6">${tc[id]||0}</span>`;
    l.querySelector('input').onchange=e=>{ e.target.checked?tribeOn.add(+id):tribeOn.delete(+id); draw(); };
    tf.appendChild(l);
  }
  document.querySelectorAll('.vf').forEach(el=>el.addEventListener('input',draw));
}
// ---------- alliances ----------
const ALLY_STORE=SK('alliances');
const PAL=['#ff4d4d','#4dd2ff','#ffd24d','#7dff4d','#ff4dd2','#b54dff','#ff9a4d','#4dffb8','#ffffff','#4d7dff','#c8ff4d','#ff8fb3','#8fe3ff','#e0b0ff','#ffe08f','#9aff9a'];
const allies = (()=>{ const m=new Map(); for (const v of V){ const k=v[6]; const a=m.get(k)||{tag:k,n:0,pop:0,players:new Set()}; a.n++; a.pop+=v[7]; a.players.add(v[5]); m.set(k,a); }
  return [...m.values()].sort((a,b)=>b.n-a.n||b.pop-a.pop); })();
const allyRank = new Map(allies.map((a,i)=>[a.tag,i]));
const allyOn = new Set((()=>{ try{ return JSON.parse(localStorage.getItem(ALLY_STORE)||'[]').filter(t=>allyRank.has(t)); }catch(e){ return []; } })());
function allyColor(tag){
  if (allyOn.size){ const i=[...allyOn].indexOf(tag); return i<0 ? '#6b7280' : PAL[i%PAL.length]; }
  const r=allyRank.get(tag); return tag && r<PAL.length ? PAL[r] : '#6b7280';
}
function vColor(v){ if (cmp) return CMP[cmpType(v)][1]; return document.querySelector('input[name=colorBy]:checked').value==='ally' ? allyColor(allyCanon(v[6])) : (TRIBES[v[3]]||['','#fff'])[1]; }
// the list follows the day on the map: an older day lists its alliances under today's name (renamed ones show the old name too),
// and alliances that no longer exist are listed with their old name
let mapAlliesSrc=null, mapAlliesList=allies;
function mapAllies(){
  if (MV===V) return allies; if (mapAlliesSrc===MV) return mapAlliesList;
  const m=new Map(); for (const v of MV){ const k=allyCanon(v[6]); const a=m.get(k)||{tag:k,n:0,pop:0,players:new Set(),was:new Set()}; a.n++; a.pop+=v[7]; a.players.add(v[5]); if (v[6]!==k) a.was.add(v[6]); m.set(k,a); }
  mapAlliesSrc=MV; mapAlliesList=[...m.values()].sort((a,b)=>b.n-a.n||b.pop-a.pop); return mapAlliesList;
}
function renderAllies(){
  const q=document.getElementById('allyQ').value.trim().toLowerCase(), el=document.getElementById('allyList'); el.innerHTML='';
  const byAlly=document.querySelector('input[name=colorBy]:checked').value==='ally', old=MV!==V;
  for (const a of mapAllies()){
    const was=a.was?[...a.was]:[], gone=old&&a.tag&&!allyRank.has(a.tag);
    if (q && !a.tag.toLowerCase().includes(q) && !was.some(w=>w.toLowerCase().includes(q))) continue;
    const l=document.createElement('label'); if (allyOn.has(a.tag)) l.className='on';
    l.title=`${a.players.size} players · ${a.n} villages · ${a.pop} population${old?' on this day':''}`+(was.length?`\nCalled ${was.join(', ')} on this day, renamed since`:'')+(gone?'\nThis alliance name no longer exists today':'');
    const extra=(was.length?` <span class="was">was ${was.map(esc).join(', ')}</span>`:'')+(gone?' <span class="was">old</span>':'');
    l.innerHTML=`<input type="checkbox"${allyOn.has(a.tag)?' checked':''}>${byAlly?`<span class="sw" style="background:${allyColor(a.tag)}"></span>`:''}<span class="t">${a.tag?esc(a.tag):'<i>(no alliance)</i>'}${extra}</span><span>${a.n} · ${a.pop}</span>`;
    l.querySelector('input').onchange=e=>{ e.target.checked?allyOn.add(a.tag):allyOn.delete(a.tag); allyChanged(); };
    el.appendChild(l);
  }
}
function allyChanged(){
  try{ localStorage.setItem(ALLY_STORE, JSON.stringify([...allyOn])); }catch(e){}
  document.getElementById('allySel').textContent = allyOn.size ? `${allyOn.size} selected` : '';
  document.getElementById('allyClear').disabled = !allyOn.size;
  renderAllies(); draw();
}
document.getElementById('allyQ').addEventListener('input',renderAllies);
document.getElementById('allyClear').onclick=()=>{ allyOn.clear(); allyChanged(); };
document.querySelectorAll('input[name=colorBy]').forEach(r=>r.addEventListener('change',()=>{ renderAllies(); draw(); }));

const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function tileAt(px,py){ const col=Math.floor((px-ox)/scale), row=Math.floor((py-oy)/scale); if(col<0||row<0||col>=N||row>=N) return null; return {col,row,x:col+MIN,y:200-row,r:grid[row*N+col]}; }

// pan / zoom
let drag=null, moved=false;
main.addEventListener('wheel',e=>{ e.preventDefault(); const f=Math.exp(-e.deltaY*0.0015), ns=Math.min(40,Math.max(0.8,scale*f)), rect=main.getBoundingClientRect(), mx=e.clientX-rect.left, my=e.clientY-rect.top;
  ox=mx-(mx-ox)*ns/scale; oy=my-(my-oy)*ns/scale; scale=ns; draw(); },{passive:false});
main.addEventListener('mousedown',e=>{ drag={x:e.clientX,y:e.clientY,ox,oy}; moved=false; main.classList.add('drag'); });
window.addEventListener('mouseup',e=>{ if(drag&&!moved){ const rect=main.getBoundingClientRect(); const t=tileAt(e.clientX-rect.left,e.clientY-rect.top); if(t&&e.target===cv) { if(t.r>=0) toggle(t.r); } } drag=null; main.classList.remove('drag'); });
window.addEventListener('mousemove',e=>{
  if(drag){ const dx=e.clientX-drag.x, dy=e.clientY-drag.y; if(Math.abs(dx)+Math.abs(dy)>3) moved=true; ox=drag.ox+dx; oy=drag.oy+dy; draw(); drag.ox=ox-dx; drag.oy=oy-dy; }  // re-anchor after clamping so dragging back responds at once
  const rect=main.getBoundingClientRect(), t=tileAt(e.clientX-rect.left,e.clientY-rect.top);
  const th = e.target===cv && !drag ? Object.values(TA.tabs).map(t=>t.hitHtml?.(e.clientX-rect.left, e.clientY-rect.top)).find(Boolean) : '';
  if (th){ tip.style.display='block'; tip.innerHTML=th; placeTip(e,rect); return; }
  if(!t||e.target!==cv){ tip.style.display='none'; return; }
  tip.style.display='block';
  const v=mvAt.get(t.row*N+t.col), gv=!v && cmp ? cmp.goneAt.get(t.row*N+t.col) : null, rr = v && v[2]>=0 ? v[2] : t.r;
  let html=`(${t.x}|${t.y})  ${rr>=0?esc(names[rr]):'sea / outside all regions'}`;
  if (rr>=0 && ovRegions.get(rr)) html+='\nPlan: '+ovRegions.get(rr).map(e=>esc(ovText(e))).join(' · ');
  if (v){ const st={normal:'Village',capital:'Capital',city:'City'}[vStatus(v)]+(v[8]&4?' · harbor':'');
    html+=`\n<b>${esc(v[4])}</b>  (${st})\nPlayer: ${esc(v[5])}${v[6]?`  [${esc(v[6])}]`:''}\nTribe: ${(TRIBES[v[3]]||['?'])[0]} · Population: ${v[7]}${v[9]>0?`\nVictory points: ${v[9]}`:''}`;
    if (cmp){ html+='\n'+cmpText(v); const g=cmp.goneAt.get(t.row*N+t.col);      // a village that was here before and is gone
      if (g) html+=`\n<span style="color:${CMP.gone[1]}">Before:</span> ${esc(g[4])} (${esc(g[5])}${g[6]?` [${esc(g[6])}]`:''}, pop ${g[7]}) stood here and is gone`; } }
  else if (gv) html+=`\n<b>${esc(gv[4])}</b>  <span style="color:${CMP.gone[1]}">gone</span>\nWas: ${esc(gv[5])}${gv[6]?`  [${esc(gv[6])}]`:''} · pop ${gv[7]} at the end of ${dayOf(cmpDate)}`;
  tip.innerHTML=html; placeTip(e,rect);
});
function placeTip(e,rect){
  let tx=e.clientX-rect.left+14, ty=e.clientY-rect.top+14;
  if (tx+tip.offsetWidth>main.clientWidth-4) tx=e.clientX-rect.left-14-tip.offsetWidth;
  if (ty+tip.offsetHeight>main.clientHeight-4) ty=e.clientY-rect.top-14-tip.offsetHeight;
  tip.style.left=Math.max(4,tx)+'px'; tip.style.top=Math.max(4,ty)+'px';
}
window.addEventListener('resize',()=>{ if (!main.clientWidth){ needFit=true; return; } if (needFit||!(scale>0)){ fit(); applyView(); if (scale>0) needFit=false; } else fit(); draw(); });
for (const id of ['optLabels','optBorders','optGrid','optTiles']) document.getElementById(id).addEventListener('change',draw);
for (const id of ['optVillages','optMute','optColors']) document.getElementById(id).addEventListener('change',()=>{ paintBase(); draw(); });

// sidebar
const list=document.getElementById('list');
document.getElementById('cnt').textContent=NR ? `${NR} regions · ${ACCURACY.agree}/${ACCURACY.checked} villages match the outlines (${(100*ACCURACY.agree/ACCURACY.checked).toFixed(1)}%)` : `${V.length.toLocaleString('en')} villages`;
function renderList(f=''){
  list.innerHTML=''; f=f.toLowerCase();
  [...names.keys()].sort((a,b)=>names[a].localeCompare(names[b])).filter(r=>names[r].toLowerCase().includes(f)).forEach(r=>{
    const d=document.createElement('div'); d.className='item'+(checked.has(r)?' sel':''); d.title='Click the name to zoom to this region';
    d.innerHTML=`<input type="checkbox"${checked.has(r)?' checked':''}><span class="sw" style="background:${colors[r]}"></span><span class="n">${names[r]}</span><span class="c">${counts[r]}</span>`;
    const cb=d.querySelector('input'); cb.onclick=e=>e.stopPropagation(); cb.onchange=()=>toggle(r);
    d.onclick=()=>{ if(anchor[r]) centerOn(anchor[r].col,anchor[r].row); };
    list.appendChild(d); });
}
function centerOn(col,row){ scale=Math.max(scale,4); ox=main.clientWidth/2-(col+.5)*scale; oy=main.clientHeight/2-(row+.5)*scale; draw(); }
function refresh(){
  try{ localStorage.setItem(STORE, JSON.stringify([...checked].map(r=>names[r]))); }catch(e){}
  const n=checked.size, vil=[...checked].reduce((s,r)=>s+counts[r],0);
  document.getElementById('selcount').textContent = n ? `${n} highlighted · ${vil} villages` : 'No regions highlighted';
  document.getElementById('clearSel').disabled = !n;
  paintBase(); renderList(document.getElementById('q').value); draw();
}
function toggle(r){ checked.has(r)?checked.delete(r):checked.add(r); refresh(); }
document.getElementById('clearSel').onclick=()=>{ checked.clear(); refresh(); };
document.getElementById('q').addEventListener('input',e=>{ const v=e.target.value, m=v.match(/^\s*\(?(-?\d+)\s*[|,\s]\s*(-?\d+)\)?\s*$/);
  if(m){ const x=+m[1], y=+m[2]; if(Math.abs(x)<=200&&Math.abs(y)<=200) centerOn(x-MIN,200-y); } else renderList(v); });
try{ if (localStorage.getItem(SK('list'))){ document.getElementById('res').hidden=false; document.getElementById('resBtn').hidden=true; }
     else if (localStorage.getItem(SK('ap'))){ document.getElementById('ap').hidden=false; document.getElementById('apBtn').hidden=true; } }catch(e){}

// ---------- tabs ----------
let needFit=false;
let curTab='map';
function setTab(t){
  if (!['map','plans','farms','oases','attacks','builder','trade'].includes(t)) t='map'; curTab=t;
  document.getElementById('app').hidden=t!=='map'; document.getElementById('plans').hidden=t!=='plans'; document.getElementById('farms').hidden=t!=='farms'; document.getElementById('oases').hidden=t!=='oases'; document.getElementById('attacks').hidden=t!=='attacks'; document.getElementById('builder').hidden=t!=='builder'; document.getElementById('trade').hidden=t!=='trade';
  document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on', b.dataset.tab===t));
  const hash=t==='map'?'':'#'+t;
  if (location.hash !== hash) history.replaceState(null,'', location.pathname+location.search+hash);
  if (t==='plans' || t==='attacks' || t==='farms' || t==='builder' || t==='trade' || t==='oases') TA.tabs[t]?.render(); else { if (needFit||!(scale>0.5)) { fit(); needFit=false; } applyView(); renderOverlayPanel(); paintBase(); draw(); }
}
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));

// ---------- alliance plans on the map: overlay list and side panel (the Alliance plans tab is src/tabs/plans.js) ----------
// the plan itself is loaded and edited by the tab module, which sets it through TA.plan
const fmt=n=>Number(n).toLocaleString('en-US');
// villages / population / VP per region, split by alliance
const regStats=names.map(()=>({n:0,pop:0,by:new Map()}));
const allyVP=new Map();
for (const v of V){ allyVP.set(v[6],(allyVP.get(v[6])||0)+v[9]); if (v[2]<0) continue;
  const s=regStats[v[2]]; s.n++; s.pop+=v[7];
  let a=s.by.get(v[6]); if(!a){ a={n:0,pop:0,vp:0}; s.by.set(v[6],a); } a.n++; a.pop+=v[7]; a.vp+=v[9]; }
const allyByTag=new Map(allies.map(a=>[a.tag,a]));
document.getElementById('allyDL').innerHTML=allies.filter(a=>a.tag).map(a=>`<option value="${esc(a.tag)}">${a.n} villages · ${fmt(a.pop)} pop</option>`).join('');

let plan={alliances:[]};
function renderOverlayPanel(){
  if (curTab==='farms') TA.tabs.farms?.render();   // the farm list's alliance filter uses the plan
  const el=document.getElementById('ovList');
  if (!plan.alliances.length){ el.innerHTML='<div>No alliance plans yet. Add them in the <a href="#plans" style="color:var(--accent)">Alliance plans</a> tab.</div>'; document.getElementById('ovBadge').textContent=''; renderApPanel(); return; }
  const lbl=(a,ai)=>`<label><input type="checkbox" data-tag="${esc(a.tag)}"${ovOff.has(a.tag)?'':' checked'}>`+
    (a.kind==='enemy' ? `<span class="ovtri"><i style="width:27px;background:${ovSw(ai,'enemy')}"></i></span><span class="t">${esc(a.tag)}</span><span>${a.taken.length} held</span>`
      : `<span class="ovtri">${OV_ST.map(st=>`<i style="background:${ovCss(ai,st)}"></i>`).join('')}</span><span class="t">${esc(a.tag)}</span><span title="taken · settling · planned">${a.taken.length} · ${a.teams.filter(t=>t.region).length} · ${a.planned.length}</span>`)+`</label>`;
  const fr=plan.alliances.map((a,ai)=>[a,ai]).filter(([a])=>a.kind!=='enemy'), en=plan.alliances.map((a,ai)=>[a,ai]).filter(([a])=>a.kind==='enemy');
  el.innerHTML=(fr.length?'<div class="ovh">Friendly <span>taken · settling · planned</span></div>'+fr.map(x=>lbl(...x)).join(''):'')+
    (en.length?'<div class="ovh">Enemy</div>'+en.map(x=>lbl(...x)).join(''):'')+
    `<div class="bar"><span></span><span><button id="ovAll">All</button> <button id="ovNone">None</button></span></div>`;
  const shown=plan.alliances.filter(a=>!ovOff.has(a.tag)).length;
  document.getElementById('ovBadge').textContent = shown ? `${shown} shown` : '';
  el.querySelectorAll('input').forEach(i=>i.onchange=()=>{ i.checked?ovOff.delete(i.dataset.tag):ovOff.add(i.dataset.tag); ovChanged(); });
  document.getElementById('ovAll').onclick=()=>{ ovOff.clear(); ovChanged(); };
  document.getElementById('ovNone').onclick=()=>{ plan.alliances.forEach(a=>ovOff.add(a.tag)); ovChanged(); };
  el.querySelector('a')?.addEventListener('click',e=>{ e.preventDefault(); setTab('plans'); });
  renderApPanel();
}
function renderApPanel(){
  const el=document.getElementById('apList'); if (document.getElementById('ap').hidden) return;
  if (!plan.alliances.length){ el.innerHTML='<div class="note" style="margin-top:12px">No alliance plans yet. Add them in the Alliance plans tab.</div>'; return; }
  const row=(a,ai,st,rn,label)=>{ const r=nameIdx[rn]; if (r==null) return '';
    const s=regStats[r], me=s.by.get(a.tag)||{n:0,pop:0,vp:0}, sh=s.pop?Math.round(100*me.pop/s.pop):0; let rv=null;
    for (const [t,x] of s.by) if (t && t!==a.tag && (!rv||x.pop>rv.pop)) rv={tag:t,...x};
    const tip=`${rn}: ${a.tag} has ${me.n} of ${s.n} villages, ${fmt(me.pop)} of ${fmt(s.pop)} pop (${sh}%)${me.vp?`, ${fmt(me.vp)} VP`:''}`+(rv?`\nStrongest other alliance: ${rv.tag} (${rv.n} villages, ${fmt(rv.pop)} pop)`:'');
    return `<div class="aprow" data-r="${r}" title="${esc(tip)}"><i style="background:${ovSw(ai,st)}"></i><span>${label}</span><span class="r">${sh}% · ${me.n}/${s.n} vill.</span></div>`; };
  const order=plan.alliances.map((a,ai)=>[a,ai]).sort((x,y)=>(x[0].kind==='enemy')-(y[0].kind==='enemy'));
  let lastKind=null;
  el.innerHTML=order.map(([a,ai])=>{
    const info=allyByTag.get(a.tag), head=a.kind!==lastKind ? `<div class="apH">${a.kind==='enemy'?'Enemy alliances':'Friendly alliances'}</div>` : ''; lastKind=a.kind;
    const en=a.kind==='enemy';
    let h=head+`<div class="apA"><label><input type="checkbox" data-tag="${esc(a.tag)}"${ovOff.has(a.tag)?'':' checked'}><span class="ovtri">${en?`<i style="width:27px;background:${ovSw(ai,'enemy')}"></i>`:OV_ST.map(st=>`<i style="background:${ovCss(ai,st)}"></i>`).join('')}</span><b>${esc(a.tag)}</b>${en?'<span class="etag">enemy</span>':''}</label>`+
      `<div class="sub2">${info?`${info.players.size} players · ${info.n} villages · ${fmt(info.pop)} pop · ${fmt(allyVP.get(a.tag)||0)} VP`:'not in today\'s map.sql'}</div>`;
    if (en){ h+=`<div class="apSec">Holds (${a.taken.length})</div>`+(a.taken.map(rn=>row(a,ai,'enemy',rn,esc(rn))).join('')||'<div class="note">None listed.</div>');
      if (a.notes) h+=`<div class="apSec">Notes</div><div class="pnotesv" style="font-size:12.5px">${esc(a.notes)}</div>`; return h+'</div>'; }
    const set=a.teams.filter(t=>t.region);
    if (set.length) h+='<div class="apSec">Settling now</div>'+set.map(t=>row(a,ai,'settling',t.region,`${esc(t.region)} <span class="note">· ${esc(t.name)}</span>`)).join('');
    if (a.taken.length) h+=`<div class="apSec">Taken (${a.taken.length})</div>`+a.taken.map(rn=>row(a,ai,'taken',rn,esc(rn))).join('');
    if (a.planned.length) h+='<div class="apSec">Planned next</div>'+a.planned.map((p,i)=>row(a,ai,'planned',p.region,`${i+1}. ${esc(p.region)}${p.team?` <span class="note">· ${esc(p.team)}</span>`:''}`)).join('');
    if (a.notes) h+=`<div class="apSec">Notes</div><div class="pnotesv" style="font-size:12.5px">${esc(a.notes)}</div>`;
    if (!set.length && !a.taken.length && !a.planned.length) h+='<div class="note" style="margin-top:6px">No regions in this plan yet.</div>';
    return h+'</div>';
  }).join('')+'<div class="note" style="margin-top:8px">Numbers: this alliance\'s share of the region\'s population · its villages / all villages there.</div>';
  el.querySelectorAll('input[data-tag]').forEach(i=>i.onchange=()=>{ i.checked?ovOff.delete(i.dataset.tag):ovOff.add(i.dataset.tag); ovChanged(); });
  el.querySelectorAll('.aprow').forEach(d=>d.onclick=()=>{ const a=anchor[+d.dataset.r]; if (a) centerOn(a.col,a.row); });
}
document.getElementById('apBtn').onclick=()=>setSidePanel('ap');
document.getElementById('apClose').onclick=()=>setSidePanel('');
function ovChanged(){ try{ localStorage.setItem(OV_KEY, JSON.stringify([...ovOff])); }catch(e){} renderOverlayPanel(); paintBase(); draw(); }

// ---------- shared by the tables (the farms tab lives in src/tabs/farms.js) ----------
const dayNum = d => Date.UTC(+d.slice(0,4), +d.slice(5,7)-1, +d.slice(8,10)) / 864e5;
// map.sql is generated around midnight UTC, so the snapshot downloaded on day D shows the world at the end of D-1
const dayOf = d => new Date((dayNum(d)-1)*864e5).toLocaleDateString('en-GB', {day:'numeric', month:'short', timeZone:'UTC'});
const regionAt=(x,y)=>{ const r=grid[(200-y)*N+(x-MIN)]; return r>=0?names[r]:''; };
const TRAVIAN=DATA.url;
const fEl=id=>document.getElementById(id);
const parseXY=t=>{ const m=String(t).match(/^\s*\(?(-?\d+)\s*[|,\s]\s*(-?\d+)\)?\s*$/); return m?{x:+m[1],y:+m[2]}:null; };
// coordinates are typed in two fields, x and y; pasting "12|-39" (or "(12|−39)") into either fills both
const xyHtml=(a='')=>`<span class="xyp"><span class="xl">x</span><input type="text" inputmode="numeric" placeholder="x" data-c="x" ${a}><span class="xl">y</span><input type="text" inputmode="numeric" placeholder="y" data-c="y" ${a}></span>`;
const xyClean=t=>String(t).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[−–]/g,'-');
function xyOf(box){ const x=xyClean(box.querySelector('[data-c=x]').value).trim(), y=xyClean(box.querySelector('[data-c=y]').value).trim();
  return /^-?\d+$/.test(x) && /^-?\d+$/.test(y) ? {x:+x, y:+y} : null; }
function xySet(box, xy){ box.querySelector('[data-c=x]').value=xy?xy.x:''; box.querySelector('[data-c=y]').value=xy?xy.y:''; }
function wireXY(box, onChange, onEnter){
  for (const el of box.querySelectorAll('[data-c]')){
    el.addEventListener('input', ()=>{ const p=parseXY(xyClean(el.value)); if (p) xySet(box,p); if (onChange) onChange(xyOf(box)); });
    if (onEnter) el.addEventListener('keydown', e=>{ if (e.key==='Enter'){ e.preventDefault(); onEnter(xyOf(box)); } }); }
}
// map: go to coordinates
{ const box=document.getElementById('goXY'); box.innerHTML=xyHtml(); const go=()=>{ const p=xyOf(box); if (p && Math.abs(p.x)<=200 && Math.abs(p.y)<=200) centerOn(p.x-MIN,200-p.y); };
  wireXY(box, null, go); document.getElementById('goBtn').onclick=go; }

function gotoXY(x,y){
  setTab('map'); const v=vAt.get((200-y)*N+(x-MIN)); focus=v?[v]:[];
  scale=Math.max(scale,8); ox=main.clientWidth/2-(x-MIN+.5)*scale; oy=main.clientHeight/2-(200-y+.5)*scale; draw();
}
const LAST_KEY=SK('lastrow'); let lastRow=''; try{ lastRow=localStorage.getItem(LAST_KEY)||''; }catch(e){}
// the last village clicked (row or Travian link) stays highlighted in every table, remembered per browser
function markRow(tr){
  lastRow=tr.dataset.x+'|'+tr.dataset.y; try{ localStorage.setItem(LAST_KEY, lastRow); }catch(_){}
  document.querySelectorAll('.ftab tr.fr').forEach(r=>r.classList.toggle('last', r.dataset.x+'|'+r.dataset.y===lastRow));
}
for (const t of ['fTab','cTab','mTab','oTab']){
  const tb=fEl(t).tBodies[0];
  tb.onclick=e=>{ const tr=e.target.closest('tr.fr'); if (!tr) return; markRow(tr); if (!e.target.closest('a')) gotoXY(+tr.dataset.x, +tr.dataset.y); };
  tb.addEventListener('auxclick', e=>{ const tr=e.target.closest('tr.fr'); if (tr && e.target.closest('a')) markRow(tr); });
}

// ---------- village picker: alliance → player → village, or x|y (used by the Attacks and Oasis farm tabs) ----------
const PL=new Map();   // player → {ally, vs:[v]}
for (const v of V){ let p=PL.get(v[5]); if (!p) PL.set(v[5], p={ally:v[6], vs:[]}); p.vs.push(v); }
function buildPicker(id, onAdd, one){
  const el=fEl(id);
  el.innerHTML=`<select data-r="ally" title="Alliance"><option value="*">Any alliance</option><option value="">No alliance</option>${allies.filter(a=>a.tag).map(a=>`<option value="${esc(a.tag)}">${esc(a.tag)} (${a.players.size})</option>`).join('')}</select>
    <select data-r="pl" title="Player"></select><select data-r="vil" title="Village"></select>
    ${one==='bare'?'':`<button data-r="add1" title="${one?'Use the chosen village':'Add the chosen village'}">${one?'Use village':'+ Village'}</button>`}${one?'':'<button data-r="addAll" title="Add every village of the chosen player">+ All of player</button>'}
    <span class="or">or</span><span data-r="xy" title="Type coordinates (or paste x|y) and press Enter">${xyHtml()}</span>${one==='bare'?'':`<button data-r="addXY">${one?'Use':'Add'}</button>`}`;
  const q=r=>el.querySelector(`[data-r=${r}]`);
  const fillPl=()=>{ const a=q('ally').value; const ps=[...PL.entries()].filter(([,p])=>a==='*'||p.ally===a).sort((x,y)=>x[0].localeCompare(y[0]));
    q('pl').innerHTML=ps.map(([n,p])=>`<option value="${esc(n)}">${esc(n)} (${p.vs.length})</option>`).join(''); fillVil(); };
  const fillVil=()=>{ const p=PL.get(q('pl').value); q('vil').innerHTML=(p?p.vs:[]).slice().sort((a,b)=>b[7]-a[7]).map(v=>`<option value="${v[0]}|${v[1]}">${esc(v[4])} (${v[0]}|${v[1]}) ${v[7]}</option>`).join(''); };
  q('ally').onchange=fillPl; q('pl').onchange=fillVil; fillPl();
  if (one==='bare'){ q('ally').addEventListener('change',()=>onAdd(null)); q('pl').addEventListener('change',()=>onAdd(null)); q('vil').onchange=()=>onAdd(null); wireXY(q('xy'), ()=>onAdd(null)); return; }
  q('add1').onclick=()=>{ const xy=parseXY(q('vil').value); if (xy) onAdd([xy]); };
  if (!one) q('addAll').onclick=()=>{ const p=PL.get(q('pl').value); if (p) onAdd(p.vs.map(v=>({x:v[0],y:v[1]}))); };
  const addXY=()=>{ const xy=xyOf(q('xy')); if (!xy){ q('xy').querySelector('[data-c=x]').focus(); return; } onAdd([xy]); xySet(q('xy'), null); };
  q('addXY').onclick=addXY; wireXY(q('xy'), null, addXY);
}

// ---------- shareable links: map settings live in the URL's query string ----------
// Only settings that differ from the defaults are written. A link with any of these parameters
// replaces the settings saved in the browser; a plain link keeps them.
const URL_OPTS={labels:'optLabels',borders:'optBorders',grid:'optGrid',tiles:'optTiles',villages:'optVillages',colors:'optColors',mute:'optMute',
  normal:'stNormal',capital:'stCapital',city:'stCity',vp:'optVP',insel:'optInSel'};
const URL_KEYS=['v','o','by','r','t','p','pop','a','hide','panel','list','day','cmp'];
let pendingView=null, lastView=null, urlTimer=0;
function urlState(){
  const q=new URLSearchParams(); q.set('w', WORLD);
  if (lastView) q.set('v',lastView);
  const tog=Object.entries(URL_OPTS).filter(([,id])=>document.getElementById(id).checked!==document.getElementById(id).defaultChecked).map(([k])=>k);
  if (tog.length) q.set('o',tog.join(','));
  if (document.querySelector('input[name=colorBy]:checked').value!=='tribe') q.set('by','ally');
  if (checked.size) q.set('r',[...checked].map(r=>names[r]).sort().join(','));
  if (tribeOn.size!==Object.keys(TRIBES).length) q.set('t',[...tribeOn].sort().join(',')||'none');
  const who=document.getElementById('who').value.trim(); if (who) q.set('p',who);
  if (+document.getElementById('minPop').value>0) q.set('pop',document.getElementById('minPop').value);
  for (const tg of allyOn) q.append('a',tg);
  for (const tg of ovOff) q.append('hide',tg);
  const panel=!document.getElementById('res').hidden?'res':!document.getElementById('ap').hidden?'ap':''; if (panel) q.set('panel',panel);
  if (panel==='res' && resTab()!=='players') q.set('list',resTab());
  if (dayDate) q.set('day',dayDate); if (cmpDate) q.set('cmp',cmpDate);
  TA.tabs.farms?.urlParams(q);
  return q.toString().replace(/%2C/g,',').replace(/%7C/g,'|');
}
// remember the map centre (as x|y) and zoom whenever the map is drawn
function captureView(){ const w=main.clientWidth, h=main.clientHeight; if (!w || !h || !(scale>0)) return;
  lastView=`${Math.round((w/2-ox)/scale+MIN-.5)},${Math.round(200-((h/2-oy)/scale-.5))},${+scale.toFixed(2)}`; }
function syncUrl(){ const qs=urlState(), url=location.pathname+(qs?'?'+qs:'')+location.hash;
  if (url!==location.pathname+location.search+location.hash) history.replaceState(null,'',url); }
function syncUrlSoon(){ clearTimeout(urlTimer); urlTimer=setTimeout(syncUrl,250); }
function applyUrl(){
  const q=new URLSearchParams(location.search); if (!URL_KEYS.some(k=>q.has(k))) return false;
  const tog=new Set((q.get('o')||'').split(',').filter(Boolean));
  for (const [k,id] of Object.entries(URL_OPTS)){ const el=document.getElementById(id); el.checked = tog.has(k) ? !el.defaultChecked : el.defaultChecked; }
  document.querySelector(`input[name=colorBy][value=${q.get('by')==='ally'?'ally':'tribe'}]`).checked=true;
  checked.clear(); for (const n of (q.get('r')||'').split(',')) if (n in nameIdx) checked.add(nameIdx[n]);
  tribeOn.clear(); const ts=q.get('t'); for (const id of Object.keys(TRIBES)) if (!ts || ts.split(',').includes(id)) tribeOn.add(+id);
  document.querySelectorAll('#tribeF input').forEach((el,i)=>el.checked=tribeOn.has(+Object.keys(TRIBES)[i]));
  document.getElementById('who').value=q.get('p')||''; document.getElementById('minPop').value=q.get('pop')||0;
  allyOn.clear(); for (const tg of q.getAll('a')) if (allyRank.has(tg) || q.get('day')) allyOn.add(allyCanon(tg));   // old names are kept for links to an older day
  ovOff=new Set(q.getAll('hide')); try{ localStorage.setItem(OV_KEY, JSON.stringify([...ovOff])); }catch(e){}
  const v=(q.get('v')||'').split(',').map(Number);
  if (v.length===3 && v.every(Number.isFinite)) pendingView={x:v[0],y:v[1],z:Math.min(40,Math.max(0.8,v[2]))};
  if (q.get('list')==='villages') document.querySelector('input[name=resTab][value=villages]').checked=true;
  urlDay={day:q.get('day')||'', cmp:q.get('cmp')||''};
  const panel=q.get('panel'), set=(id,on)=>{ document.getElementById(id).hidden=!on; document.getElementById(id==='res'?'resBtn':'apBtn').hidden=on; };
  set('res',panel==='res'); set('ap',panel==='ap');
  try{ localStorage.setItem(SK('list'), panel==='res'?'1':''); localStorage.setItem(SK('ap'), panel==='ap'?'1':''); }catch(e){}
  return true;
}
function applyView(){ if (!pendingView || !main.clientWidth) return; const {x,y,z}=pendingView; pendingView=null;
  scale=z; ox=main.clientWidth/2-(x-MIN+.5)*scale; oy=main.clientHeight/2-(200-y+.5)*scale; }
document.getElementById('copyLink').onclick=async e=>{
  if (curTab==='attacks') return fEl('aLink').click();
  syncUrl(); const btn=e.currentTarget, old=btn.textContent;
  try{ await navigator.clipboard.writeText(location.href); btn.textContent='✓ Link copied'; }
  catch(_){ window.prompt('Copy this link:', location.href); }
  setTimeout(()=>btn.textContent=old,1600);
};
document.querySelectorAll('input[name=resTab]').forEach(r=>r.addEventListener('change',syncUrlSoon));

// ---------- Day & changes: show any saved day, and what changed since an earlier one ----------
// history/YYYY-MM-DD.json is the map.sql downloaded that day (= the world at the end of the day before);
// rows: [villageId, x, y, playerId, tribe, pop, village, player, alliance]. Village type and victory
// points aren't in the snapshots, so older days use today's.
const DAYS = DATA.days || [], LATEST = DAYS[DAYS.length-1];
const CMP = {new:['New','#3fdc6e','Not on the map on the compared day: founded since'], conq:['Conquered','#ffb020','Has a different owner than on the compared day'],
  grew:['Grew','#4da3ff','Population went up'], drop:['Dropped','#ff5ad2','Population went down'], same:['No change','#59606b','Same owner and population'],
  gone:['Gone','#ff4d4d','On the map on the compared day but not now (destroyed or deleted); shown as ×']};
let dayDate='', cmpDate='', cmp=null, urlDay=null;          // '' = latest
const cmpOn = new Set(['new','conq','drop','gone']);               // growth is normal, so Grew and No change start hidden
const snapCache = new Map(), todayById = new Map(V.map(v=>[v[10], v]));
const dayKey = () => dayDate+'>'+cmpDate+':'+[...cmpOn].sort().join(',');
async function loadSnap(d){
  if (!d || d===LATEST) return V;
  if (!snapCache.has(d)) snapCache.set(d, taDay(d).then(j=>taRows(j).map(r=>{ const t=todayById.get(r[0]), reg=t&&t[0]===r[1]&&t[1]===r[2] ? t[2] : grid[(200-r[2])*N+(r[1]-MIN)];
      return [r[1], r[2], reg, r[4], r[6], r[7], r[8], r[5], t?t[8]:0, t?t[9]:0, r[0], r[3]]; }))
    .catch(e=>{ snapCache.delete(d); throw e; }));
  return snapCache.get(d);
}
function cmpType(v){ const c=cmp.by.get(v[10]); return c ? c.t : 'same'; }
function cmpShown(v){ return !cmp || cmpOn.has(cmpType(v)); }
function cmpText(v){ const c=cmp.by.get(v[10]), d=c&&c.d;
  if (!c) return `<span style="color:${CMP.same[1]}">No change since ${dayOf(cmpDate)}</span>`;
  const col=CMP[c.t][1], sd=d?` (${d>0?'+':'−'}${Math.abs(d)})`:'';
  return c.t==='new' ? `<span style="color:${col}">New since ${dayOf(cmpDate)}</span>`
    : c.t==='conq' ? `<span style="color:${col}">Conquered</span> from ${esc(c.from)} · pop ${c.pop} → ${v[7]}`
    : `<span style="color:${col}">${CMP[c.t][0]}</span> since ${dayOf(cmpDate)}: ${c.pop} → ${v[7]}${sd}`;
}
const CHG_COL={k:'chg', h:'Change', num:1, get:v=>{ const c=cmp&&cmp.by.get(v[10]); return !c ? '' : c.t==='new' ? 'new' : c.t==='conq' ? 'conquered' : (c.d>0?'+':'')+c.d; },
  sort:v=>{ const c=cmp&&cmp.by.get(v[10]); return !c ? 0 : c.t==='new' ? 1e6 : c.t==='conq' ? 1e6-1 : c.d; }};
function buildCmp(A, B){
  const a=new Map(A.map(v=>[v[10], v])), by=new Map(), inB=new Set(), n={new:0,conq:0,grew:0,drop:0,same:0,gone:0};
  for (const v of B){ inB.add(v[10]); const o=a.get(v[10]); let c=null;
    if (!o) c={t:'new'}; else if (o[11]!==v[11]) c={t:'conq', from:o[5]+(o[6]?` [${o[6]}]`:''), pop:o[7], d:v[7]-o[7]};
    else if (v[7]!==o[7]) c={t:v[7]>o[7]?'grew':'drop', pop:o[7], d:v[7]-o[7]};
    if (c) by.set(v[10], c); n[c?c.t:'same']++; }
  const gone=A.filter(v=>!inB.has(v[10])); n.gone=gone.length;
  const goneAt=new Map(gone.map(v=>[(200-v[1])*N+(v[0]-MIN), v]));
  return {by, gone, goneAt, n};
}
function renderDayPanel(){
  const ds=fEl('daySel'), cs=fEl('cmpSel'), cur=dayDate||LATEST;
  ds.innerHTML=[...DAYS].reverse().map(d=>`<option value="${d===LATEST?'':d}"${d===cur?' selected':''}>${dayOf(d)}${d===LATEST?' (latest)':''}</option>`).join('');
  cs.innerHTML='<option value="">— nothing —</option>'+[...DAYS].reverse().filter(d=>d<cur).map(d=>`<option value="${d}"${d===cmpDate?' selected':''}>${dayOf(d)}</option>`).join('');
  fEl('cmpLeg').innerHTML = cmp ? Object.entries(CMP).map(([k,[t,c,tt]])=>`<label title="${esc(tt)}"><input type="checkbox" data-ct="${k}"${cmpOn.has(k)?' checked':''}><span class="sw" style="background:${c}"></span>${t}<span class="n">${fmt(cmp.n[k])}</span></label>`).join('') : '';
  fEl('dayNote').textContent = cmp ? `Changes from the end of ${dayOf(cmpDate)} to the end of ${dayOf(cur)}. Villages are coloured by change; untick a kind to hide it. Gone villages are drawn as ×.`
    : dayDate ? `The map shows the villages at the end of ${dayOf(cur)}. Village type and victory points are today's. The alliance list shows this day's alliances under today's names (renamed ones say what they were called).` : `Tracking started with the world at the end of ${dayOf(DAYS[0])}.`;
  fEl('dayBadge').textContent = cmp ? 'comparing' : dayDate ? dayOf(cur) : '';
}
let dayReq=0;
async function setDay(day, cmpWith){
  const req=++dayReq; dayDate=day===LATEST?'':day; cmpDate=cmpWith && cmpWith<(dayDate||LATEST) ? cmpWith : '';
  fEl('dayNote').textContent='Loading…';
  try{
    const [B, A]=await Promise.all([loadSnap(dayDate), cmpDate?loadSnap(cmpDate):null]); if (req!==dayReq) return;
    MV=B; mvAt=new Map(); for (const v of MV) mvAt.set((200-v[1])*N+(v[0]-MIN), v);
    cmp = A ? buildCmp(A, B) : null;
  }catch(e){ if (req!==dayReq) return; dayDate=''; cmpDate=''; MV=V; mvAt=vAt; cmp=null; renderDayPanel(); renderAllies(); fEl('dayNote').textContent="Couldn't load that day's snapshot."; draw(); return; }
  if (MV===V){ let n=allyOn.size; for (const t of [...allyOn]) if (!allyRank.has(t)) allyOn.delete(t); if (allyOn.size!==n){ allyChanged(); } }   // names that only existed on an older day
  visSig=null; resSig=null; renderDayPanel(); renderAllies(); draw();
}
fEl('daySel').onchange=e=>setDay(e.target.value, cmpDate);
fEl('cmpSel').onchange=e=>setDay(dayDate, e.target.value);
fEl('cmpLeg').onchange=e=>{ const k=e.target.dataset.ct; if (!k) return; e.target.checked?cmpOn.add(k):cmpOn.delete(k); renderDayPanel(); draw(); };
renderDayPanel();

applyUrl();
if (urlDay && (urlDay.day || urlDay.cmp)) setDay(DAYS.includes(urlDay.day)?urlDay.day:'', DAYS.includes(urlDay.cmp)?urlDay.cmp:'');
fit(); applyView(); allyChanged(); refresh();
if ((DATA.plans?['#plans']:[]).concat(['#farms','#oases','#attacks','#builder','#trade']).includes(location.hash)) setTab(location.hash.slice(1));   // the map was already sized above, so no re-fit is needed later
