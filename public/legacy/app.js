// The original app (one global script). Tabs move out of here into src/ one by one.
const DATA = window.__TA;
const N = 401, MIN = -200, S = N / 185;
const REG = DATA.regions, names = REG.map(r => r.n), NR = names.length;
const nameIdx = Object.fromEntries(names.map((n, i) => [n, i]));
// village row: [x, y, regionIdx, tribe, villageName, player, alliance, population, flags(1=capital,2=city,4=harbor), victoryPoints, villageId, playerId]
const V = DATA.v.map(a => [a[0], a[1], nameIdx[a[2]] ?? -1, ...a.slice(3)]);
const TRIBES = {1:['Romans','#e5534b'],2:['Teutons','#4f8fe6'],3:['Gauls','#3fcf6e'],5:['Natars','#a0a0a0'],6:['Egyptians','#f0cf3a'],7:['Huns','#b56cf0'],8:['Spartans','#f58b35']};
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
  try{ drawAtkLines(); }catch(e){}
  try{ drawTrade(); }catch(e){}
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
  const th = e.target===cv && !drag ? trHitHtml(e.clientX-rect.left, e.clientY-rect.top) : '';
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
  if (t==='plans') renderPlans(); else if (t==='farms') renderFarms(); else if (t==='oases') renderOases(); else if (t==='attacks') renderAttacks(); else if (t==='builder') renderBuilder(); else if (t==='trade') renderTrade(); else { if (needFit||!(scale>0.5)) { fit(); needFit=false; } applyView(); renderOverlayPanel(); paintBase(); draw(); }
}
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));

// ---------- alliance plans (shared through plans.json in the GitHub repo) ----------
const REPO='RokSkrbec/travian-map', API=`https://api.github.com/repos/${REPO}/contents/plans.json`;
const TOKEN_KEY=SK('gh-token'), DRAFT_KEY=SK('plan-draft');
let token=''; try{ token=localStorage.getItem(TOKEN_KEY)||''; }catch(e){}
const fmt=n=>Number(n).toLocaleString('en-US');
const regSorted=[...names].sort((a,b)=>a.localeCompare(b));
const regOptions=sel=>'<option value="">— choose region —</option>'+regSorted.map(n=>`<option${n===sel?' selected':''}>${esc(n)}</option>`).join('');
// villages / population / VP per region, split by alliance
const regStats=names.map(()=>({n:0,pop:0,by:new Map()}));
const allyVP=new Map();
for (const v of V){ allyVP.set(v[6],(allyVP.get(v[6])||0)+v[9]); if (v[2]<0) continue;
  const s=regStats[v[2]]; s.n++; s.pop+=v[7];
  let a=s.by.get(v[6]); if(!a){ a={n:0,pop:0,vp:0}; s.by.set(v[6],a); } a.n++; a.pop+=v[7]; a.vp+=v[9]; }
const allyByTag=new Map(allies.map(a=>[a.tag,a]));
document.getElementById('allyDL').innerHTML=allies.filter(a=>a.tag).map(a=>`<option value="${esc(a.tag)}">${a.n} villages · ${fmt(a.pop)} pop</option>`).join('');

let plan={alliances:[]}, loadedText=null, savedSig='[]', confirmDel=-1;
const sig=()=>JSON.stringify(plan.alliances);
const dirty=()=>loadedText!==null && sig()!==savedSig;
function normPlan(p){
  const out={updated:p&&p.updated||'', alliances:[]};
  for (const a of (p&&Array.isArray(p.alliances)?p.alliances:[])) out.alliances.push({
    tag:String(a.tag||''), kind:a.kind==='enemy'?'enemy':'friend', color:/^#[0-9a-f]{6}$/i.test(a.color||'')?a.color.toLowerCase():'',
    teams:(a.teams||[]).map(t=>({name:String(t.name||''), region:String(t.region||'')})),
    taken:(a.taken||[]).map(String),
    planned:(a.planned||[]).map(x=>({region:String(x.region||''), team:String(x.team||'')})),
    notes:String(a.notes||'') });
  for (const a of out.alliances) if (!a.color) a.color=defaultColor(a.tag,a.kind,out.alliances);   // older plans had no colours
  return out;
}
const b64dec=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));
const b64enc=s=>{ const b=new TextEncoder().encode(s); let r=''; for (let i=0;i<b.length;i+=0x8000) r+=String.fromCharCode.apply(null,b.subarray(i,i+0x8000)); return btoa(r); };
const ghHeaders=()=>Object.assign({Accept:'application/vnd.github+json'}, token?{Authorization:'Bearer '+token}:{});
function pMsg(html,kind=''){ const m=document.getElementById('pMsg'); m.className='pmsg '+kind; m.innerHTML=html; }

// returns the file text currently on GitHub ('' if there is no plans.json yet)
async function fetchPlanText(){
  let r;
  try { r=await fetch(API+'?ref=main', {headers:ghHeaders(), cache:'no-store'}); } catch(e){ r=null; }
  if (r && r.status===404) return '';
  if (r && r.ok) return b64dec((await r.json()).content);
  if (r && r.status===401) throw new Error('GitHub rejected the saved token (expired or revoked). Open Editor access and paste a new one.');
  // anonymous API limit is 60 requests an hour per network: fall back to the raw file
  const raw=await fetch(`https://raw.githubusercontent.com/${REPO}/main/plans.json?t=${Date.now()}`, {cache:'no-store'});
  if (raw.status===404) return '';
  if (!raw.ok) throw new Error(`GitHub answered ${r?r.status:'(no answer)'} / ${raw.status}`);
  return await raw.text();
}
async function loadPlan(keepDraft=true){
  pMsg('Loading plans…');
  try {
    const text=await fetchPlanText();
    loadedText=text; plan=normPlan(text?JSON.parse(text):null); savedSig=sig(); pMsg('');
    let d=null; try{ d=JSON.parse(localStorage.getItem(DRAFT_KEY)||'null'); }catch(e){}
    if (d && keepDraft && token){
      if (d.base===text){ plan.alliances=normPlan(d).alliances; if (dirty()) pMsg('Restored your unsaved changes from last time.','warn'); }
      else { try{ localStorage.removeItem(DRAFT_KEY); }catch(e){}
        pMsg('Someone saved the plans after your last unsaved edits, so those edits were dropped and you see the latest version.','warn'); }
    }
  } catch(e){ pMsg('Could not load the plans: '+esc(e.message),'err'); }
  renderPlans(); renderOverlayPanel(); if (main.clientWidth){ paintBase(); draw(); }
}
function changed(){
  try{ if (dirty()) localStorage.setItem(DRAFT_KEY, JSON.stringify({base:loadedText, alliances:plan.alliances}));
       else localStorage.removeItem(DRAFT_KEY); }catch(e){}
  renderPlans();
}
async function savePlan(force=false){
  if (!token) return;
  const btn=document.getElementById('pSave'); btn.disabled=true; pMsg('Saving…');
  try {
    const cur=await fetch(API+'?ref=main', {headers:ghHeaders(), cache:'no-store'});
    let sha, text='';
    if (cur.ok){ const j=await cur.json(); sha=j.sha; text=b64dec(j.content); }
    else if (cur.status!==404) throw new Error(cur.status===401 ? 'GitHub rejected the token (expired or revoked).' : `GitHub answered ${cur.status}.`);
    if (!force && text!==loadedText){
      pMsg('Someone else saved the plans after you loaded them. <button id="pTheirs">Load their version (drop my changes)</button><button id="pMine">Overwrite with mine</button>','warn');
      document.getElementById('pTheirs').onclick=()=>{ try{ localStorage.removeItem(DRAFT_KEY); }catch(e){} loadPlan(false); };
      document.getElementById('pMine').onclick=()=>savePlan(true);
      btn.disabled=false; return;
    }
    const out={updated:new Date().toISOString(), alliances:plan.alliances}, newText=JSON.stringify(out,null,2)+'\n';
    const body={message:'Update alliance plans [skip ci]', content:b64enc(newText), branch:'main'}; if (sha) body.sha=sha;
    const r=await fetch(API, {method:'PUT', headers:Object.assign(ghHeaders(),{'Content-Type':'application/json'}), body:JSON.stringify(body)});
    if (!r.ok){
      if (r.status===409) return savePlan(false);   // changed between our check and the write: re-check
      throw new Error(r.status===401 ? 'GitHub rejected the token (expired or revoked).'
        : r.status===403||r.status===404 ? 'This token is not allowed to write to the repo. Check its permissions (Contents: Read and write).' : `GitHub answered ${r.status}.`);
    }
    loadedText=newText; plan.updated=out.updated; savedSig=sig();
    try{ localStorage.removeItem(DRAFT_KEY); }catch(e){}
    pMsg('Saved. Everyone sees the new plan when they open or reload this tab.','ok');
  } catch(e){ pMsg('Not saved: '+esc(e.message),'err'); }
  renderPlans();
}

// Best guess at the regions an alliance holds, from map.sql alone: regions where it has the most
// population of any alliance and at least 3 villages. map.sql can't show real control, so leaders edit this.
function suggestHeld(tag){
  const out=[];
  regStats.forEach((s,r)=>{ const me=s.by.get(tag); if (!me || me.n<3) return;
    for (const [t,x] of s.by) if (t && t!==tag && x.pop>me.pop) return;
    out.push([names[r], me.pop/s.pop]); });
  return out.sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
}
// which alliances mention each region, for clash warnings
function planIndex(){
  const m=new Map(), add=(rn,tag,st)=>{ if(!rn) return; if(!m.has(rn)) m.set(rn,[]); m.get(rn).push({tag,st}); };
  for (const a of plan.alliances){
    if (a.kind==='enemy'){ for (const r of a.taken) add(r,a.tag,'enemy, holds'); continue; }
    for (const r of a.taken) add(r,a.tag,'taken');
    for (const t of a.teams) add(t.region,a.tag,'settling'+(t.name?' · '+t.name:''));
    a.planned.forEach((p,i)=>add(p.region,a.tag,'planned #'+(i+1)));
  }
  return m;
}
const statTh=(w='Our')=>'<th class="num" title="Villages of this alliance / all villages in the region">Villages</th><th class="num">'+w+' pop.</th><th class="num">'+w+' VP</th><th title="This alliance\'s share of the region\'s population">Pop. share</th><th>Strongest other alliance</th><th>Also in plans of</th>', STAT_TH=statTh();
function statCells(tag,rn,idx){
  const r=nameIdx[rn]; if (r==null) return '<td colspan="6"></td>';
  const s=regStats[r], me=s.by.get(tag)||{n:0,pop:0,vp:0}, sh=s.pop?me.pop/s.pop:0; let rv=null;
  for (const [t,x] of s.by) if (t && t!==tag && (!rv||x.pop>rv.pop)) rv={tag:t,...x};
  const others=(idx.get(rn)||[]).filter(o=>o.tag!==tag);
  return `<td class="num">${me.n} / ${s.n}</td><td class="num">${fmt(me.pop)}</td><td class="num">${me.vp?fmt(me.vp):''}</td>`+
    `<td><span class="shb"><i style="width:${(sh*100).toFixed(1)}%"></i></span>${Math.round(sh*100)}%</td>`+
    `<td>${rv?`${esc(rv.tag)} <span class="note">${rv.n} vill. · ${fmt(rv.pop)} pop</span>`:'<span class="note">—</span>'}</td>`+
    `<td>${others.length?`<span class="warn">⚠ ${others.map(o=>esc(o.tag)+' <span class="note">('+esc(o.st)+')</span>').join(', ')}</span>`:''}</td>`;
}
const rlink=rn=>rn?`<a class="rg" data-act="goto" data-r="${esc(rn)}" title="Show on the map">${esc(rn)}</a>`:'<span class="note">—</span>';

function renderPlans(){
  const ed=!!token, idx=planIndex(), d=dirty();
  document.getElementById('pEdit').style.display = ed ? 'contents' : 'none';
  document.getElementById('pEditor').textContent = ed ? 'Editor access ✓' : 'Editor access';
  document.getElementById('pSave').disabled=!d; document.getElementById('pDiscard').disabled=!d;
  document.getElementById('pStatus').innerHTML = loadedText===null ? '' :
    (plan.updated ? `Last saved ${esc(plan.updated.replace('T',' ').slice(0,16))} UTC` : 'Nothing saved yet') +
    (d ? ' · <span class="warn">unsaved changes</span>' : '') + (ed ? '' : ' · view only');
  // regions that more than one alliance has in its plan
  const clash=[...idx].filter(([,l])=>new Set(l.map(o=>o.tag)).size>1).sort((a,b)=>a[0].localeCompare(b[0]));
  document.getElementById('pConf').innerHTML = clash.length ? `<div class="pconf"><b class="warn">⚠ Regions in more than one alliance's plan</b><br>`+
    clash.map(([rn,l])=>`${rlink(rn)}: ${l.map(o=>esc(o.tag)+' <span class="note">('+esc(o.st)+')</span>').join(', ')}`).join('<br>')+'</div>' : '';
  const el=document.getElementById('pList');
  if (!plan.alliances.length){
    el.innerHTML = loadedText===null ? '' : `<div class="empty">No alliances in the plan yet.${ed?' Add one with the box above.':' Leaders can add them with Editor access.'}</div>`; return; }
  const card=(a,ai)=>a.kind==='enemy' ? enemyCard(a,ai,ed,idx) : friendCard(a,ai,ed,idx);
  const fr=plan.alliances.map((a,ai)=>[a,ai]).filter(([a])=>a.kind!=='enemy'), en=plan.alliances.map((a,ai)=>[a,ai]).filter(([a])=>a.kind==='enemy');
  el.innerHTML = (fr.length?'<h3 class="psec">Friendly alliances</h3>'+fr.map(x=>card(...x)).join(''):'') +
                 (en.length?'<h3 class="psec">Enemy alliances</h3>'+en.map(x=>card(...x)).join(''):'');
}
function cardHeader(a,ai,ed){
  const info=allyByTag.get(a.tag), same=plan.alliances.map((x,j)=>[x,j]).filter(([x])=>x.kind===a.kind).map(([,j])=>j), k=same.indexOf(ai);
  return `<section class="pcard${a.kind==='enemy'?' enemy':''}" data-ai="${ai}"><header>${ed?`<input type="color" class="pcol" data-act="color" value="${a.color}" title="Alliance colour (${a.color}): click to change">`:`<span class="sw" style="background:${ovSw(ai,a.kind==='enemy'?'enemy':'taken')}" title="${a.color}"></span>`}<h3>${esc(a.tag)}</h3>${a.kind==='enemy'?'<span class="etag">enemy</span>':''}`+
    `<span class="note">${info?`${info.players.size} players · ${info.n} villages · ${fmt(info.pop)} pop · ${fmt(allyVP.get(a.tag)||0)} VP`:'not in today\'s map.sql (renamed or disbanded?)'}</span>`+
    (ed?`<span class="sp">${k>0?`<button data-act="aMove" data-to="${same[k-1]}" title="Move up">↑</button>`:''}${k<same.length-1?`<button data-act="aMove" data-to="${same[k+1]}" title="Move down">↓</button>`:''}`+
      `<button data-act="kind" title="Switch between friendly and enemy">${a.kind==='enemy'?'Make friendly':'Make enemy'}</button>`+
      `<button data-act="delAlly">${confirmDel===ai?'Click again to remove':'Remove alliance'}</button></span>`:'')+`</header>`;
}
function enemyCard(a,ai,ed,idx){
  let h=cardHeader(a,ai,ed);
  h+=`<h4>Regions they hold <span class="note">prefilled where they have the most population (3+ villages); map.sql can't show real control, so edit as needed</span></h4>`;
  h+= a.taken.length ? `<div class="tw"><table class="ptab"><tr><th>Region</th>${statTh('Their')}${ed?'<th></th>':''}</tr>`+
    a.taken.map((rn,i)=>`<tr><td>${rlink(rn)}</td>${statCells(a.tag,rn,idx)}${ed?`<td class="act"><button data-act="delTaken" data-i="${i}" title="Remove">✕</button></td>`:''}</tr>`).join('')+`</table></div>`
    : `<div class="note">None listed.</div>`;
  if (ed){ const miss=suggestHeld(a.tag).filter(r=>!a.taken.includes(r));
    h+=`<div class="bar" style="justify-content:flex-start"><select data-act="addTaken">${regOptions('').replace('— choose region —','+ Add region they hold…')}</select>`+
      (miss.length?`<button data-act="suggest" title="${esc(miss.join(', '))}">Add ${miss.length} more suggested from map.sql</button>`:'')+`</div>`; }
  h+=`<h4>Notes</h4>`+(ed?`<textarea class="pnotes" data-act="notes" placeholder="Strength, activity, diplomacy…">${esc(a.notes)}</textarea>`
    : (a.notes?`<div class="pnotesv">${esc(a.notes)}</div>`:'<div class="note">—</div>'));
  return h+'</section>';
}
function friendCard(a,ai,ed,idx){ {
    const teamOpts=sel=>'<option value="">— any team —</option>'+a.teams.map(t=>`<option${t.name===sel?' selected':''}>${esc(t.name)}</option>`).join('');
    let h=cardHeader(a,ai,ed);
    // teams
    h+=`<h4>Teams</h4><div class="chips">`+(a.teams.length||ed?'':'<span class="note">No teams.</span>')+
      a.teams.map((t,ti)=> ed ? `<span class="chip"><input type="text" data-act="teamName" data-i="${ti}" value="${esc(t.name)}" size="${Math.max(4,t.name.length)}" title="Rename team"><button data-act="delTeam" data-i="${ti}" title="Remove team">✕</button></span>`
                             : `<span class="chip">${esc(t.name)}</span>`).join('')+
      (ed?`<input type="text" class="newteam" data-act="newTeam" placeholder="New team (e.g. North)"><button data-act="addTeam">Add team</button>`:'')+`</div>`;
    // settling now: one region per team
    h+=`<h4>Settling now <span class="note">the region each team should settle next</span></h4>`;
    h+= a.teams.length ? `<div class="tw"><table class="ptab"><tr><th>Team</th><th>Region</th>${STAT_TH}</tr>`+
      a.teams.map((t,ti)=>`<tr><td>${esc(t.name)}</td><td>${ed?`<select data-act="teamRegion" data-i="${ti}">${regOptions(t.region)}</select> `:''}${t.region&&ed?rlink(t.region).replace('>'+esc(t.region)+'<','>↗<'):(ed?'':rlink(t.region))}</td>${t.region?statCells(a.tag,t.region,idx):'<td colspan="6"></td>'}</tr>`).join('')+`</table></div>`
      : `<div class="note">${ed?'Add a team above, then pick the region it should settle.':'No teams yet.'}</div>`;
    // taken
    h+=`<h4>Taken <span class="note">regions already claimed</span></h4>`;
    h+= a.taken.length ? `<div class="tw"><table class="ptab"><tr><th>Region</th>${STAT_TH}${ed?'<th></th>':''}</tr>`+
      a.taken.map((rn,i)=>`<tr><td>${rlink(rn)}</td>${statCells(a.tag,rn,idx)}${ed?`<td class="act"><button data-act="delTaken" data-i="${i}" title="Remove">✕</button></td>`:''}</tr>`).join('')+`</table></div>`
      : `<div class="note">None yet.</div>`;
    if (ed) h+=`<div class="bar" style="justify-content:flex-start"><select data-act="addTaken">${regOptions('').replace('— choose region —','+ Add taken region…')}</select></div>`;
    // planned
    h+=`<h4>Planned next <span class="note">in order</span></h4>`;
    h+= a.planned.length ? `<div class="tw"><table class="ptab"><tr><th>#</th><th>Region</th><th>Team</th>${STAT_TH}${ed?'<th></th>':''}</tr>`+
      a.planned.map((p,i)=>`<tr><td>${i+1}</td><td>${rlink(p.region)}</td><td>${ed?`<select data-act="planTeam" data-i="${i}">${teamOpts(p.team)}</select>`:(p.team?esc(p.team):'<span class="note">any</span>')}</td>${statCells(a.tag,p.region,idx)}`+
        (ed?`<td class="act">${i>0?`<button data-act="pUp" data-i="${i}" title="Move up">↑</button>`:''}${i<a.planned.length-1?`<button data-act="pDown" data-i="${i}" title="Move down">↓</button>`:''}<button data-act="pToTaken" data-i="${i}" title="Mark as taken">✓ taken</button><button data-act="delPlan" data-i="${i}" title="Remove">✕</button></td>`:'')+`</tr>`).join('')+`</table></div>`
      : `<div class="note">Nothing planned yet.</div>`;
    if (ed) h+=`<div class="bar" style="justify-content:flex-start"><select data-act="addPlan">${regOptions('').replace('— choose region —','+ Add planned region…')}</select></div>`;
    // notes
    h+=`<h4>Notes</h4>`+(ed?`<textarea class="pnotes" data-act="notes" placeholder="Anything the teams should know">${esc(a.notes)}</textarea>`
      : (a.notes?`<div class="pnotesv">${esc(a.notes)}</div>`:'<div class="note">—</div>'));
    return h+'</section>';
  }
}

// editing (all through event delegation on the list)
const pList=document.getElementById('pList');
function ctxOf(e){ const card=e.target.closest('.pcard'); if(!card) return null; const a=plan.alliances[+card.dataset.ai];
  return {a, ai:+card.dataset.ai, i:+e.target.dataset.i, act:e.target.dataset.act}; }
const swap=(arr,i,j)=>{ [arr[i],arr[j]]=[arr[j],arr[i]]; };
pList.addEventListener('click',e=>{
  const t=e.target.closest('[data-act]'); if(!t) return;
  if (t.dataset.act==='goto'){ e.preventDefault(); const r=nameIdx[t.dataset.r]; setTab('map'); if (anchor[r]){ checked.add(r); refresh(); centerOn(anchor[r].col,anchor[r].row); } return; }
  if (t.tagName!=='BUTTON') return;
  const c=ctxOf({target:t}); if(!c) return; const {a,ai,i}=c;
  switch(t.dataset.act){
    case 'delAlly': if (confirmDel!==ai){ confirmDel=ai; renderPlans(); return; } plan.alliances.splice(ai,1); break;
    case 'aMove': swap(plan.alliances,ai,+t.dataset.to); break;
    case 'kind': a.kind = a.kind==='enemy'?'friend':'enemy'; if (a.kind==='enemy' && !a.taken.length) a.taken=suggestHeld(a.tag); break;
    case 'suggest': for (const r of suggestHeld(a.tag)) if (!a.taken.includes(r)) a.taken.push(r); break;
    case 'addTeam': { const inp=t.parentElement.querySelector('.newteam'), n=inp.value.trim();
      if (!n || a.teams.some(x=>x.name.toLowerCase()===n.toLowerCase())) { inp.focus(); return; } a.teams.push({name:n,region:''}); break; }
    case 'delTeam': { const n=a.teams[i].name; a.teams.splice(i,1); a.planned.forEach(p=>{ if(p.team===n) p.team=''; }); break; }
    case 'delTaken': a.taken.splice(i,1); break;
    case 'delPlan': a.planned.splice(i,1); break;
    case 'pUp': swap(a.planned,i,i-1); break;
    case 'pDown': swap(a.planned,i,i+1); break;
    case 'pToTaken': { const rn=a.planned[i].region; a.planned.splice(i,1); if (!a.taken.includes(rn)) a.taken.push(rn); break; }
    default: return;
  }
  confirmDel=-1; changed();
});
pList.addEventListener('keydown',e=>{ if (e.key==='Enter' && e.target.dataset.act==='newTeam') e.target.nextElementSibling.click(); });
pList.addEventListener('change',e=>{
  const c=ctxOf(e); if(!c||!c.act) return; const {a,i}=c, v=e.target.value;
  switch(c.act){
    case 'teamName': { const n=v.trim(), old=a.teams[i].name;
      if (!n || a.teams.some((x,j)=>j!==i && x.name.toLowerCase()===n.toLowerCase())) { e.target.value=old; return; }
      a.teams[i].name=n; a.planned.forEach(p=>{ if(p.team===old) p.team=n; }); break; }
    case 'teamRegion': a.teams[i].region=v; break;
    case 'addTaken': if (!v) return; if (!a.taken.includes(v)) a.taken.push(v); a.planned=a.planned.filter(p=>p.region!==v); break;
    case 'addPlan': if (!v) return; if (!a.planned.some(p=>p.region===v)) a.planned.push({region:v,team:''}); break;
    case 'planTeam': a.planned[i].team=v; break;
    case 'notes': a.notes=v; break;
    case 'color': if (/^#[0-9a-f]{6}$/i.test(v)) a.color=v.toLowerCase(); break;
    case 'newTeam': return;
    default: return;
  }
  changed();
});
document.getElementById('pAddBtn').onclick=()=>{
  const inp=document.getElementById('pAddAlly'), tag=inp.value.trim();
  const real=allies.find(x=>x.tag && x.tag.toLowerCase()===tag.toLowerCase());
  if (!real){ pMsg(tag?`No alliance tagged “${esc(tag)}” in today's map.sql.`:'Type an alliance tag first.','err'); return; }
  if (plan.alliances.some(x=>x.tag===real.tag)){ pMsg(`${esc(real.tag)} is already in the plan.`,'warn'); return; }
  const kind=document.getElementById('pAddKind').value, held=kind==='enemy'?suggestHeld(real.tag):[];
  plan.alliances.push({tag:real.tag, kind, color:defaultColor(real.tag,kind,plan.alliances), teams:[], taken:held, planned:[], notes:''}); inp.value='';
  pMsg(kind==='enemy' ? `Added enemy ${esc(real.tag)} with ${held.length} region${held.length===1?'':'s'} where it has the most population (3+ villages). map.sql can't show real control, so check the list.` : ''); changed();
};
document.getElementById('pAddAlly').addEventListener('keydown',e=>{ if(e.key==='Enter') document.getElementById('pAddBtn').click(); });
document.getElementById('pSave').onclick=()=>savePlan(false);
document.getElementById('pDiscard').onclick=()=>{ plan=normPlan(loadedText?JSON.parse(loadedText):null); savedSig=sig(); confirmDel=-1; pMsg(''); changed(); };
document.getElementById('pReload').onclick=()=>{
  if (dirty()){ pMsg('You have unsaved changes. <button id="pRl">Reload anyway (drop them)</button>','warn');
    document.getElementById('pRl').onclick=()=>{ try{ localStorage.removeItem(DRAFT_KEY); }catch(e){} loadPlan(false); }; return; }
  loadPlan(false);
};
document.getElementById('pCopy').onclick=async e=>{
  const L=[];
  for (const a of plan.alliances.filter(a=>a.kind==='enemy')) L.push(`[${a.tag}] enemy, holds: ${a.taken.join(', ')||'—'}`+(a.notes?`\nNotes: ${a.notes}`:''), '');
  for (const a of plan.alliances){
    if (a.kind==='enemy') continue;
    L.push(`[${a.tag}]`);
    if (a.teams.length) L.push('Settling now: '+a.teams.map(t=>`${t.name} → ${t.region||'(not set)'}`).join(' · '));
    if (a.taken.length) L.push('Taken: '+a.taken.join(', '));
    if (a.planned.length) L.push('Planned next: '+a.planned.map((p,i)=>`${i+1}. ${p.region}${p.team?` (${p.team})`:''}`).join(', '));
    if (a.notes) L.push('Notes: '+a.notes);
    L.push('');
  }
  const btn=e.currentTarget, old=btn.textContent;
  try{ await navigator.clipboard.writeText(L.join('\n').trim()); btn.textContent='Copied'; }catch(_){ btn.textContent='Copy blocked by browser'; }
  setTimeout(()=>btn.textContent=old,1600);
};
// editor token
const tokBox=document.getElementById('pToken');
document.getElementById('pEditor').onclick=()=>{ tokBox.hidden=!tokBox.hidden; document.getElementById('pTokNote').textContent = token?'A token is saved in this browser.':''; };
document.getElementById('pTokClose').onclick=()=>{ tokBox.hidden=true; };
document.getElementById('pTokDel').onclick=()=>{ token=''; try{ localStorage.removeItem(TOKEN_KEY); }catch(e){} document.getElementById('pTokNote').textContent='Token removed. This browser is view-only now.'; renderPlans(); };
document.getElementById('pTokSave').onclick=async()=>{
  const inp=document.getElementById('pTokIn'), tk=inp.value.trim(), note=document.getElementById('pTokNote'); if(!tk) return;
  note.textContent='Checking token…';
  try{
    const r=await fetch(`https://api.github.com/repos/${REPO}`,{headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+tk}});
    if (!r.ok) throw new Error(r.status===401?'GitHub says this token is invalid.':`GitHub answered ${r.status}.`);
    const j=await r.json();
    if (!(j.permissions&&j.permissions.push)) throw new Error('This token can read the repo but not write to it.');
    token=tk; try{ localStorage.setItem(TOKEN_KEY,tk); }catch(e){} inp.value=''; tokBox.hidden=true;
    pMsg('Editor access on. Changes are only shared once you press “Save for everyone”.','ok'); renderPlans();
  }catch(err){ note.textContent=err.message; }
};
function renderOverlayPanel(){
  if (curTab==='farms') renderFarmTable();   // the farm list's alliance filter uses the plan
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
window.addEventListener('beforeunload',e=>{ if (dirty()){ e.preventDefault(); e.returnValue=''; } });

// ---------- farms & changes (daily snapshots of map.sql, saved by the nightly build) ----------
const H = DATA.h || {dates:[], vp:[], pp:{}, ev:[]};
const HL = H.dates.length - 1;                                   // index of today's snapshot
const dayNum = d => Date.UTC(+d.slice(0,4), +d.slice(5,7)-1, +d.slice(8,10)) / 864e5;
const shortDate = d => new Date(dayNum(d)*864e5).toLocaleDateString('en-GB', {day:'numeric', month:'short', timeZone:'UTC'});
// map.sql is generated around midnight UTC, so the snapshot downloaded on day D shows the world at the end of D-1
const dayOf = d => new Date((dayNum(d)-1)*864e5).toLocaleDateString('en-GB', {day:'numeric', month:'short', timeZone:'UTC'});
// days without growth: from the last snapshot where the population went up to today.
// If it never went up in the history we have, it's at least the whole span (atLeast=true).
function idleOf(s){
  if (!s || HL<1) return {days:0, atLeast:true, delta:0};
  let f=s.findIndex(x=>x>=0); if (f<0) f=HL;
  let k=HL; while (k>f && !(s[k]>=0 && s[k-1]>=0 && s[k]>s[k-1])) k--;
  return {days:dayNum(H.dates[HL])-dayNum(H.dates[k]), atLeast:k===f, delta:s[HL]-s[f], first:f};
}
const plIdle=new Map(), plInfo=new Map();
for (const v of V){ let p=plInfo.get(v[11]); if(!p){ p={n:0,pop:0}; plInfo.set(v[11],p); } p.n++; p.pop+=v[7]; }
// A player counts as growing on a day when any of their villages grew, or they founded or conquered one
// (H.pg, worked out by the build from every snapshot). Not by total population: catapult and conquest
// losses would hide growth elsewhere.
for (const uid of plInfo.keys()){ const pp=H.pp[uid], g=H.pg?.[uid]; if (!pp){ plIdle.set(uid, idleOf(null)); continue; }
  let c=0; plIdle.set(uid, idleOf(pp.map((x,k)=>x<0 ? -1 : (c+=(g && g[k]==='1' && k>0)?1:0)))); }
const regionAt=(x,y)=>{ const r=grid[(200-y)*N+(x-MIN)]; return r>=0?names[r]:''; };
// one column per snapshot day: that day's village population, with the change from the day before in ()
const dDelta=(s,k)=>s && k>0 && s[k]>=0 && s[k-1]>=0 ? s[k]-s[k-1] : null;
function dayCols(from){ const out=[];
  for (let k=Math.max(0,from);k<=HL;k++) out.push({k:'d'+k, t:dayOf(H.dates[k]), num:1, day:1,
    title:`Village population at the end of ${dayOf(H.dates[k])}`+(k>0?` (change during that day)`:''),
    sv:r=>dDelta(r.s,k)??(r.s&&r.s[k]>=0?0:-1e9),
    txt:r=>r.s&&r.s[k]>=0 ? r.s[k]+(dDelta(r.s,k)!=null?` (${dDelta(r.s,k)>0?'+':''}${dDelta(r.s,k)})`:'') : '',
    f:r=>{ if (!r.s || r.s[k]<0) return ''; const d=dDelta(r.s,k);
      const ch = d==null ? (k>0?' <span class="tr ch">(new)</span>':'') : ` <span class="ch ${d<0?'down':d>0?'up':'tr'}">(${d>0?'+':d<0?'−':''}${fmt(Math.abs(d))})</span>`;
      return fmt(r.s[k])+ch; }});
  return out; }
const TRAVIAN=DATA.url;
const xyCol={k:'xy', t:'x|y', sv:r=>r.x*1000+r.y, title:'Opens the village on travian.com in a new tab',
  f:r=>`<a class="tv" href="${TRAVIAN}/position_details.php?x=${r.x}&amp;y=${r.y}" target="_blank" rel="noopener">${r.x}|${r.y} ↗</a>`};

const FARM_KEY=SK('farms');
const fEl=id=>document.getElementById(id);
const FDEF={fFrom:'', fIdle:'2', fJudge:'player', fDist:'', fMin:'', fMax:'', fAlly:'nofriend', fIn:'', fQ:'', cSince:'1', cQ:''};
const FURL={fFrom:'from', fIdle:'idle', fJudge:'judge', fDist:'dist', fMin:'fmin', fMax:'fmax', fAlly:'fally', cSince:'since'};
let fSort={k:'dist', d:1}, fLimit=200, cLimit=200, cType='new';
function farmSave(){ const o={}; for (const k in FDEF) o[k]=fEl(k).value; try{ localStorage.setItem(FARM_KEY, JSON.stringify(o)); }catch(e){} }
function farmUrl(q){ for (const [id,k] of Object.entries(FURL)){ const v=fEl(id).value.trim(); if (v && v!==FDEF[id]) q.set(k,v); } }
function applyFarmUrl(){
  const sel=fEl('cSince'); sel.innerHTML='';
  for (let n=1;n<=Math.max(1,HL);n++) sel.add(new Option((H.dates[HL-n]?`end of ${dayOf(H.dates[HL-n])} `:'')+`(${n} day${n>1?'s':''})`, String(n)));
  let o={}; try{ o=JSON.parse(localStorage.getItem(FARM_KEY)||'{}'); }catch(e){}
  const q=new URLSearchParams(location.search);
  for (const id in FDEF){ const k=FURL[id]; fEl(id).value = (k && q.has(k)) ? q.get(k) : (o[id] ?? FDEF[id]); }
  if (!fEl('cSince').value) fEl('cSince').value='1';
  if (!fEl('fIdle').value) fEl('fIdle').value='2';
  xySet(fEl('fFromXY'), parseXY(fEl('fFrom').value));
}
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
function sortTable(rows, cols){
  const c=cols.find(c=>c.k===fSort.k)||cols[0], key=c.sv||(r=>r[c.k]);
  return rows.sort((a,b)=>{ const x=key(a), y=key(b); return (typeof x==='string' ? x.localeCompare(y) : x-y)*fSort.d; });
}
let FCOLS=[];
const LAST_KEY=SK('lastrow'); let lastRow=''; try{ lastRow=localStorage.getItem(LAST_KEY)||''; }catch(e){}
const flCol={k:'fl',t:'Farm list',title:'Which of your pasted farm lists has this village',f:r=>r.fl?`<span class="tag new">${esc(r.fl)}</span>`:''};
const flOf=(x,y)=>(flAt.get(x+'|'+y)||[]).join(', ');
const farmCols=()=>[
  {k:'dist',t:'Dist.',num:1,f:r=>r.dist==null?'':r.dist.toFixed(1), sv:r=>r.dist??1e9, txt:r=>r.dist==null?'':r.dist.toFixed(1)},
  {k:'vname',t:'Village'}, xyCol,
  flCol,
  {k:'region',t:'Region'}, {k:'player',t:'Player'}, {k:'ally',t:'Alliance'},
  {k:'tribe',t:'Tribe'},
  {k:'pop',t:'Pop',num:1},
  {k:'idle',t:'Idle',title:'Days without population growth',num:1,f:r=>(r.atLeast?'≥ ':'')+r.idle+' d', sv:r=>r.idle+(r.atLeast?.5:0), txt:r=>(r.atLeast?'>=':'')+r.idle},
  ...dayCols(HL-(+fEl('fIdle').value||2)),
  {k:'pn',t:'Vill.',title:"Player's villages",num:1}, {k:'ppop',t:'Pl. pop',title:'Player population',num:1},
];
function farmRows(){
  const from=parseXY(fEl('fFrom').value), N_=+fEl('fIdle').value||2, judge=fEl('fJudge').value;
  const maxD=+fEl('fDist').value||0, mn=+fEl('fMin').value||0, mx=+fEl('fMax').value||0, am=fEl('fAlly').value, fin=fEl('fIn').value, q=fEl('fQ').value.trim().toLowerCase();
  const friends=new Set(plan.alliances.filter(a=>a.kind!=='enemy').map(a=>a.tag)), enemies=new Set(plan.alliances.filter(a=>a.kind==='enemy').map(a=>a.tag));
  const out=[];
  V.forEach((v,i)=>{
    if (v[11]===1 || v[3]===5) return;                                      // Natars
    if (am==='nofriend' && friends.has(v[6])) return; if (am==='none' && v[6]) return; if (am==='enemy' && !enemies.has(v[6])) return;
    if (mn && v[7]<mn) return; if (mx && v[7]>mx) return;
    const fl=flOf(v[0],v[1]); if (fin==='in' && !fl) return; if (fin==='out' && fl) return;
    const id = judge==='village' ? idleOf(H.vp[i]) : plIdle.get(v[11]);
    if (!id || id.days<N_) return;
    const dist = from ? Math.hypot(v[0]-from.x, v[1]-from.y) : null; if (maxD && dist!=null && dist>maxD) return;
    const p=plInfo.get(v[11]), r={dist, vname:v[4], x:v[0], y:v[1], xy:`${v[0]}|${v[1]}`, region:v[2]>=0?names[v[2]]:'', player:v[5], ally:v[6],
      tribe:(TRIBES[v[3]]||['?'])[0], pop:v[7], idle:id.days, atLeast:id.atLeast, delta:id.delta,
      s:H.vp[i], pn:p.n, ppop:p.pop, fl};
    if (q && !`${r.vname} ${r.player} ${r.ally} ${r.region} ${r.xy}`.toLowerCase().includes(q)) return;
    out.push(r);
  });
  return out;
}
// long names are cut with … (full text on hover) so the tables fit the window
const CUT=new Set(['vname','player','ally','region','list','fl']);
// with more than 4 date columns the change goes under the population, so the table still fits
const stackDays=(id, cols)=>fEl(id).classList.toggle('stack', cols.filter(c=>c.day).length>4);
function tableHtml(cols, rows, limit){
  const th=cols.map(c=>`<th data-k="${c.k}"${c.title?` title="${esc(c.title)}"`:''} class="${[c.num?'num':'',c.day?'day':'',fSort.k===c.k?'sorted':''].join(' ').trim()}">${c.t}${fSort.k===c.k?(fSort.d>0?' ▲':' ▼'):''}</th>`).join('');
  const tb=rows.slice(0,limit).map(r=>`<tr${r.xy?` class="fr${r.x+'|'+r.y===lastRow?' last':''}" data-x="${r.x}" data-y="${r.y}"`:''}>`+cols.map(c=>`<td class="${[c.num?'num':'',c.day?'day':'',CUT.has(c.k)?'cut':''].join(' ').trim()}"${CUT.has(c.k)&&r[c.k]?` title="${esc(r[c.k])}"`:''}>${c.f?c.f(r):esc(r[c.k]??'')}</td>`).join('')+'</tr>').join('');
  return [`<tr>${th}</tr>`, tb];
}
let fRowsCache=[];
function renderFarmTable(){
  if (HL<1){ fEl('fNote').innerHTML=`Tracking started with the world at the end of <b>${dayOf(H.dates[0]||new Date().toISOString())}</b>. Each night's map.sql is saved, so players who stop growing show up here once there are at least two days of history.`;
    fEl('fTab').tHead.innerHTML=''; fEl('fTab').tBodies[0].innerHTML=''; fEl('fMore').hidden=true; return; }
  FCOLS=farmCols(); const rows=sortTable(farmRows(), FCOLS); fRowsCache=rows;
  const from=parseXY(fEl('fFrom').value), N_=+fEl('fIdle').value;
  const pl=new Set(rows.map(r=>r.player)).size;
  fEl('fNote').innerHTML=`${fmt(rows.length)} villages of ${fmt(pl)} players`+(HL+1<=N_?` · <span class="warn">only ${HL+1} days of history so far, so nobody can show ${N_}+ days yet</span>`:'')+
    (from?'':' · enter your coordinates in <b>From</b> to sort by distance')+' · click a row to see it on the map';
  const [h,b]=tableHtml(FCOLS, rows, fLimit); fEl('fTab').tHead.innerHTML=h; fEl('fTab').tBodies[0].innerHTML=b; stackDays('fTab', FCOLS);
  fEl('fMore').hidden=rows.length<=fLimit; fEl('fMore').textContent=`Show all ${fmt(rows.length)}`;
}
const CTYPES={new:'New villages', conq:'Conquered', gone:'Gone', quit:'Deleted accounts', drop:'Pop drops', ally:'Alliance changes'};
const allyTxt=t=>t?`[${esc(t)}]`:'<span class="note">none</span>';
const cDistCol={k:'dist',t:'Dist.',num:1,title:'Fields from your village (From, under Potential farms)',sv:r=>r.dist??1e9,f:r=>r.dist==null?'':r.dist.toFixed(1),txt:r=>r.dist==null?'':r.dist.toFixed(1)};
const CCOLS={
  new:[{k:'date',t:'Day'},{k:'vname',t:'Village',f:r=>esc(r.vname)+(r.extra?'<span class="tag new">new player</span>':'')},xyCol,cDistCol,flCol,{k:'region',t:'Region'},{k:'player',t:'Player'},{k:'ally',t:'Alliance'},{k:'tribe',t:'Tribe'},{k:'pop',t:'Pop',num:1}],
  conq:[{k:'date',t:'Day'},{k:'vname',t:'Village'},xyCol,cDistCol,flCol,{k:'region',t:'Region'},{k:'extra',t:'From'},{k:'player',t:'To'},{k:'ally',t:'Alliance'},{k:'pop',t:'Pop',num:1}],
  gone:[{k:'date',t:'Day'},{k:'vname',t:'Village',f:r=>esc(r.vname)+(r.extra?'<span class="tag">player gone</span>':'')},xyCol,cDistCol,flCol,{k:'region',t:'Region'},{k:'player',t:'Player'},{k:'ally',t:'Alliance'},{k:'pop',t:'Last pop',num:1}],
  drop:[{k:'date',t:'Last drop'},{k:'vname',t:'Village'},xyCol,cDistCol,flCol,{k:'region',t:'Region'},{k:'player',t:'Player'},{k:'ally',t:'Alliance'},
    {k:'pop',t:'Pop',num:1},{k:'extra',t:'Lost',num:1,f:r=>`<span class="down">−${fmt(r.extra)}</span>`},{k:'pct',t:'%',num:1,f:r=>`${r.pct}%`}],
  quit:[{k:'date',t:'Day'},{k:'player',t:'Player'},{k:'ally',t:'Alliance',f:r=>allyTxt(r.ally)},{k:'tribe',t:'Tribe'},{k:'nv',t:'Villages',num:1,title:'Villages that disappeared with the account'},
    {k:'pop',t:'Last pop',num:1,title:'Population of those villages the day before'},{k:'xy',t:'Biggest',sv:r=>r.x*1000+r.y,title:'Their biggest village (opens on travian.com); the row opens it on the map',f:r=>esc(r.vname)+' '+xyCol.f(r)},
    {k:'region',t:'Region'},{...cDistCol, title:'Fields from your village (From, under Potential farms) to their nearest village'}],
  ally:[{k:'date',t:'Day'},{k:'player',t:'Player'},{k:'extra',t:'From',f:r=>allyTxt(r.extra)},{k:'ally',t:'To',f:r=>allyTxt(r.ally)},{k:'pop',t:'Player pop',num:1}],
};
function changeRows(){
  const since=+fEl('cSince').value||1, q=fEl('cQ').value.trim().toLowerCase(), out={new:[],conq:[],gone:[],quit:[],drop:[],ally:[]};
  const from=parseXY(fEl('fFrom').value), dOf=(x,y)=>from?Math.hypot(x-from.x,y-from.y):null;
  // population drops: every day-to-day decrease in the window, added up per village (catapults, conquest, …)
  const st=Math.max(0,HL-since);
  V.forEach((v,i)=>{ const s=H.vp[i]; if (!s) return; let drop=0, last=-1;
    for (let k=st;k<=HL;k++){ if (s[k]<0) continue; if (k>st && s[k-1]>=0 && s[k]<s[k-1]){ drop+=s[k-1]-s[k]; last=k; } }
    if (!drop) return;
    const r={type:'drop', date:dayOf(H.dates[last]), day:last, x:v[0], y:v[1], xy:`${v[0]}|${v[1]}`, region:v[2]>=0?names[v[2]]:'', vname:v[4], player:v[5], ally:v[6],
      pop:v[7], fl:flOf(v[0],v[1]), dist:dOf(v[0],v[1]), extra:drop, pct:Math.min(100,Math.round(100*drop/Math.max(...s.slice(st)))), s};
    if (q && !`${r.vname} ${r.player} ${r.ally} ${r.region} ${r.xy}`.toLowerCase().includes(q)) return;
    out.drop.push(r); });
  for (const e of H.ev){ if (e[1]<=HL-since) continue;
    const r={type:e[0], date:dayOf(H.dates[e[1]]), day:e[1], x:e[2], y:e[3], xy:e[0]==='ally'?'':`${e[2]}|${e[3]}`, region:e[0]==='ally'?'':regionAt(e[2],e[3]),
      vname:e[4], player:e[5], ally:e[6], pop:e[7], tribe:(TRIBES[e[8]]||[''])[0], extra:e[9], fl:e[0]==='ally'?'':flOf(e[2],e[3]), dist:e[0]==='ally'?null:dOf(e[2],e[3])};
    if (q && !`${r.vname} ${r.player} ${r.ally} ${r.region} ${r.xy} ${r.extra}`.toLowerCase().includes(q)) continue;
    out[r.type]?.push(r); }
  // deleted accounts: players whose villages all vanished (the player is gone from the map the next day, not conquered out)
  const qm=new Map();
  for (const e of H.ev){ if (e[0]!=='gone' || !e[9] || e[1]<=HL-since) continue; const k=e[1]+'|'+e[5]; let r=qm.get(k);
    if (!r){ r={type:'quit', date:dayOf(H.dates[e[1]]), day:e[1], player:e[5], ally:e[6], tribe:(TRIBES[e[8]]||[''])[0], nv:0, pop:0, big:-1, dist:null, vl:[]}; qm.set(k,r); }
    r.nv++; r.pop+=e[7]; r.vl.push(e[4]+' '+e[2]+'|'+e[3]); const d=dOf(e[2],e[3]); if (d!=null && (r.dist==null || d<r.dist)) r.dist=d;
    if (e[7]>r.big){ r.big=e[7]; r.x=e[2]; r.y=e[3]; r.xy=`${e[2]}|${e[3]}`; r.vname=e[4]; r.region=regionAt(e[2],e[3]); } }
  for (const r of qm.values()) if (!q || `${r.player} ${r.ally} ${r.vl.join(' ')}`.toLowerCase().includes(q)) out.quit.push(r);
  return out;
}
let cSort={k:'date', d:-1};
function renderChanges(){
  if (HL<1){ fEl('cSum').innerHTML=''; fEl('cNote').textContent='Day-to-day changes appear after the next nightly update.'; fEl('cTab').tHead.innerHTML=''; fEl('cTab').tBodies[0].innerHTML=''; fEl('cMore').hidden=true; return; }
  const all=changeRows();
  fEl('cSum').innerHTML=Object.entries(CTYPES).map(([k,t])=>`<button data-ct="${k}" class="${k===cType?'on':''}">${t} <b>${fmt(all[k].length)}</b></button>`).join('');
  const newPl=new Set(all.new.filter(r=>r.extra).map(r=>r.player)).size;
  fEl('cNote').textContent = cType==='new' ? `${newPl} new players.` : cType==='gone' ? 'Villages that are no longer on the map (destroyed or deleted).' : cType==='quit' ? `${fmt(all.quit.reduce((n,r)=>n+r.nv,0))} villages. Players whose villages all disappeared from the map and who are gone from it themselves: the account was deleted (or banned). Players conquered out of their last village are not counted. Click a row to see their biggest village on the map.` : cType==='conq' ? 'Villages that changed owner.' : cType==='drop' ? 'Villages whose population went down (catapults, conquest, or the owner demolishing). Lost = all the day-to-day drops added up; % = of its highest population in that time.' : 'Players who joined, left or switched alliance.';
  const cols=cType==='drop' ? [...CCOLS.drop, ...dayCols(HL-(+fEl('cSince').value||1))] : CCOLS[cType], save=fSort; fSort=cSort;
  const rows=sortTable(all[cType], cols.map(c=>c.k==='date'?{...c, sv:r=>r.day}:c));
  const [h,b]=tableHtml(cols, rows, cLimit); fSort=save;
  fEl('cTab').tHead.innerHTML=h; fEl('cTab').tBodies[0].innerHTML=b; stackDays('cTab', cols);
  fEl('cMore').hidden=rows.length<=cLimit; fEl('cMore').textContent=`Show all ${fmt(rows.length)}`;
}
// ---------- my farm lists: pasted from Travian's rally point, kept in this browser only ----------
// The farm list page has no coordinates, only "name <tab> population <tab> distance" per target.
// Each row is matched to the village with that name at that distance from the list's own village
// (the village list at the bottom of the page gives its coordinates); renamed villages fall back to
// distance + population.
const FL_KEY=SK('farmlists');
let myLists=null; try{ myLists=JSON.parse(localStorage.getItem(FL_KEY)||'null'); }catch(e){}
const byName=new Map(); for (const v of V){ const a=byName.get(v[4]); if (a) a.push(v); else byName.set(v[4],[v]); }
function matchEntry(e, src){
  const dist=v=>Math.hypot(v[0]-src.x, v[1]-src.y);
  let c=(byName.get(e.n)||[]).filter(v=>Math.abs(dist(v)-e.d)<=0.15);
  if (c.length) return {v:c.sort((a,b)=>Math.abs(a[7]-e.p)-Math.abs(b[7]-e.p))[0], how:'name'};
  c=V.filter(v=>Math.abs(dist(v)-e.d)<=0.06 && Math.abs(v[7]-e.p)<=Math.max(10,e.p*.1));
  return c.length===1 ? {v:c[0], how:'distance'} : null;
}
function parseFarmLists(text){
  const t=text.replace(/[​-‏‪-‮⁦-⁩]/g,'').replace(/−/g,'-');
  const lines=t.split(/\r?\n/), own=[], lists=[]; let cur=null, prev='';
  lines.forEach((ln,i)=>{
    const m=(lines[i+1]||'').match(/^\s*\(\s*(-?\d+)\s*\|\s*(-?\d+)\s*\)\s*$/);
    if (m && ln.trim()) own.push({name:ln.trim(), x:+m[1], y:+m[2]});
    if (/being raided\s*$/.test(ln)){ cur={name:prev, e:[]}; lists.push(cur); return; }
    const p=ln.split('\t').map(s=>s.trim()).filter(Boolean);
    if (cur && ln.includes('\t') && p.length===3 && /^\d+$/.test(p[1]) && /^\d+(\.\d+)?$/.test(p[2])){
      // the lines after a target hold its last raid: troops sent, time, loot, and a second total
      const e={n:p[0], p:+p[1], d:+p[2]}, nums=[];
      for (let j=i+1;j<lines.length && j<=i+6;j++){ const t=lines[j].trim(); if (lines[j].includes('\t') || /being raided\s*$/.test(t)) break;
        if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(t)) e.t=t; else if (/^[\d,.]+$/.test(t)) nums.push(+t.replace(/[,.]/g,'')); }
      if (nums.length>=2){ e.tr=nums[0]; e.a=nums[1]; if (nums.length>2) e.b=nums[2]; }
      cur.e.push(e);
    }
    if (ln.trim()) prev=ln.trim();
  });
  const from=parseXY(fEl('fFrom').value), srcs=own.length?own:(from?[{name:'From', ...from}]:[]);
  for (const L of lists){
    let best=null;                      // the list's own village: the one that matches the most rows
    for (const s of srcs){ const n=L.e.filter(e=>matchEntry(e,s)).length; if (!best || n>best.n) best={s,n}; }
    L.src=best?best.s:null;
    L.e=L.e.map(e=>{ const m=L.src&&matchEntry(e,L.src); return m?{...e, x:m.v[0], y:m.v[1], u:m.v[11], how:m.how}:e; });
  }
  // carry per unit: the best loot per unit in the paste (a full raid)
  let cap=0; for (const L of lists) for (const e of L.e) if (e.tr) cap=Math.max(cap, e.a/e.tr);
  return {at:new Date().toISOString(), own:own.length, lists, cap:Math.round(cap)||0};
}
const flAt=new Map();                    // "x|y" -> [list names]
function indexLists(){ flAt.clear(); for (const L of myLists?.lists||[]) for (const e of L.e) if (e.x!=null){ const k=e.x+'|'+e.y, a=flAt.get(k)||[]; if (!a.includes(L.name)) a.push(L.name); flAt.set(k,a); } }
indexLists();
const ST={inactive:['Inactive','new','The player (or village, depending on "Judged by") has not grown for the selected number of days'], growing:['Growing','warn','Grew within the selected number of days: probably active again'],
  owner:['New owner','bad','Someone else owns this village since you pasted the list (conquered)'], gone:['Gone','bad','No longer on the map'],
  natars:['Natars','','Natars village'], notfound:['Not found','','No village with this name at this distance; it may be an oasis, or renamed and resized']};
// raid advice from the last raid: full bags -> more troops, under 30% -> fewer, nothing -> check or remove
const ADV={more:['More','new','Came back full: the farm had more. Send more troops or raid it more often'],
  fewer:['Fewer','warn','Came back under 30% full: send fewer troops or raid it less often'],
  empty:['Empty','bad','Came back with nothing: someone else farms it, it is empty, or the troops died. Check the report or remove it'],
  remove:['Remove','bad','The village is gone or has a new owner'], ok:['OK','','30–95% full']};
const carry=()=>+fEl('mCap').value||myLists?.cap||0;
function raidOf(e, st){
  if (st==='owner'||st==='gone') return {u:e.tr, a:e.a, t:e.t, fill:null, adv:'remove', sug:0};
  const c=carry(); if (!e.tr || !c) return {fill:null, adv:'', sug:null};
  const fill=e.a/(e.tr*c);
  const adv = !e.a ? 'empty' : fill>=.95 ? 'more' : fill<.3 ? 'fewer' : 'ok';
  const sug = adv==='more' ? Math.ceil(e.tr*1.5) : adv==='fewer' ? Math.max(1, Math.ceil(e.a*1.25/c)) : adv==='empty' ? 0 : e.tr;
  return {u:e.tr, a:e.a, t:e.t, fill, adv, sug};
}
const advTag=k=>k?`<span class="tag ${ADV[k][1]}" title="${esc(ADV[k][2])}">${ADV[k][0]}</span>`:'';
const stTag=k=>`<span class="tag ${ST[k][1]}" title="${esc(ST[k][2])}">${ST[k][0]}</span>`;
function myFarmRows(){
  const N_=+fEl('fIdle').value||2, judge=fEl('fJudge').value, lf=fEl('mList').value, sf=fEl('mStatus').value, af=fEl('mAdv').value, q=fEl('mQ').value.trim().toLowerCase(), out=[];
  for (const L of myLists?.lists||[]){ if (lf && L.name!==lf) continue;
    for (const e of L.e){
      const v=e.x!=null ? vAt.get((200-e.y)*N+(e.x-MIN)) : null, i=v?V.indexOf(v):-1;
      let st, id=null;
      if (e.x==null) st='notfound'; else if (!v) st='gone'; else if (v[11]!==e.u) st='owner';
      else if (v[11]===1 || v[3]===5) st='natars';
      else { id=judge==='village'?idleOf(H.vp[i]):plIdle.get(v[11]); st=id && id.days>=N_ ? 'inactive' : 'growing'; }
      if (sf && st!==sf && !(sf==='check' && ['growing','owner','gone','notfound'].includes(st))) continue;
      const rd=raidOf(e, st); if (af && rd.adv!==af) continue;
      const p=v?plInfo.get(v[11]):null;
      const r={list:L.name, st, vname:v?v[4]:e.n, x:e.x, y:e.y, xy:e.x!=null?`${e.x}|${e.y}`:'', region:e.x!=null?regionAt(e.x,e.y):'',
        player:v?v[5]:'', ally:v?v[6]:'', pop:v?v[7]:e.p, dist:e.d, idle:id?id.days:-1, atLeast:id?.atLeast, s:i>=0?H.vp[i]:null, ppop:p?p.pop:0, ...rd};
      if (q && !`${r.vname} ${r.player} ${r.ally} ${r.region} ${r.xy} ${r.list}`.toLowerCase().includes(q)) continue;
      out.push(r);
    } }
  return out;
}
const myCols=()=>[
  {k:'list',t:'Farm list'}, {k:'st',t:'Status',f:r=>stTag(r.st), sv:r=>Object.keys(ST).indexOf(r.st), txt:r=>ST[r.st][0]},
  {k:'vname',t:'Village',f:r=>esc(r.vname)}, {...xyCol, f:r=>r.xy?xyCol.f(r):''},
  {k:'player',t:'Player'}, {k:'ally',t:'Alliance'},
  {k:'dist',t:'Dist.',num:1,title:"Distance from the farm list's village, as Travian shows it",f:r=>r.dist.toFixed(1)},
  {k:'pop',t:'Pop',num:1},
  {k:'t',t:'Raided',title:'Time of the last raid (server time) when you pasted the list',f:r=>r.t||''},
  {k:'u',t:'Troops',num:1,f:r=>r.u??'',sv:r=>r.u??-1},
  {k:'a',t:'Loot',num:1,f:r=>r.a==null?'':fmt(r.a),sv:r=>r.a??-1},
  {k:'fill',t:'Full',num:1,title:'Loot ÷ (troops × carry per unit)',f:r=>r.fill==null?'':`<span class="${r.fill>=.95?'up':r.fill<.3?'down':''}">${Math.round(100*r.fill)}%</span>`,sv:r=>r.fill??-1,txt:r=>r.fill==null?'':Math.round(100*r.fill)+'%'},
  {k:'adv',t:'Advice',f:r=>advTag(r.adv),sv:r=>['remove','empty','fewer','more','ok',''].indexOf(r.adv),txt:r=>r.adv?ADV[r.adv][0]:''},
  {k:'sug',t:'Send',num:1,title:'Suggested troops for the next raid',f:r=>r.sug==null||r.sug===r.u?'':`<b>${r.sug}</b>`,sv:r=>r.sug??-1},
  {k:'idle',t:'Idle',title:'Days without population growth',num:1,f:r=>r.idle<0?'':(r.atLeast?'≥ ':'')+r.idle+' d', txt:r=>r.idle<0?'':(r.atLeast?'>=':'')+r.idle},
  ...dayCols(HL-2),                         // last 3 days only: this table is about raids
  {k:'ppop',t:'Pl. pop',title:'Player population',num:1,f:r=>r.ppop?fmt(r.ppop):''},
];
let mSort={k:'st',d:1}, mLimit=200, mRowsCache=[], mColsCache=[];
function raidSummary(rows){
  const R=rows.filter(r=>r.u && r.fill!=null); if (!R.length) return myLists?.lists?.length ? '<br>No raid results in this paste. Paste the Farm List page again (with the lists unfolded) to see loot and advice.' : '';
  const c=carry(), by=new Map(); for (const r of R){ const g=by.get(r.list)||{u:0,a:0,n:0,full:0,empty:0}; g.u+=r.u; g.a+=r.a; g.n++; if (r.adv==='more') g.full++; if (r.adv==='empty') g.empty++; by.set(r.list,g); }
  const tot={u:0,a:0}; for (const g of by.values()){ tot.u+=g.u; tot.a+=g.a; }
  const pct=g=>Math.round(100*g.a/(g.u*c));
  return `<br>Last raids: <b>${fmt(tot.a)}</b> loot with ${fmt(tot.u)} troops, <b>${pct(tot)}% full</b> (${c} per unit) · `+
    [...by].map(([n,g])=>`${esc(n)} <b class="${pct(g)<30?'down':''}">${pct(g)}%</b>${g.empty?` <span class="note">${g.empty} empty</span>`:''}`).join(' · ');
}
function renderMyFarms(){
  const ls=myLists?.lists||[], sel=fEl('mList'), keep=sel.value;
  fEl('mCap').placeholder=myLists?.cap||'';
  sel.innerHTML='<option value="">all lists</option>'+ls.map(L=>`<option${L.name===keep?' selected':''}>${esc(L.name)}</option>`).join('');
  if (!ls.length){ fEl('mSum').innerHTML='No farm lists yet. Click <b>Paste farm lists</b>.'; fEl('mPaste').hidden=false;
    fEl('mTab').tHead.innerHTML=''; fEl('mTab').tBodies[0].innerHTML=''; fEl('mMore').hidden=true; return; }
  const cnt={}; let all=0; for (const L of ls) for (const e of L.e) all++;
  const rowsAll=(()=>{ const a=fEl('mStatus').value, b=fEl('mList').value, c=fEl('mQ').value, d=fEl('mAdv').value; fEl('mStatus').value=''; fEl('mList').value=''; fEl('mQ').value=''; fEl('mAdv').value='';
    const r=myFarmRows(); fEl('mStatus').value=a; fEl('mList').value=b; fEl('mQ').value=c; fEl('mAdv').value=d; return r; })();
  for (const r of rowsAll) cnt[r.st]=(cnt[r.st]||0)+1;
  fEl('mSum').innerHTML=`${ls.length} lists · ${fmt(all)} targets · pasted ${new Date(myLists.at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})} · `+
    Object.keys(ST).filter(k=>cnt[k]).map(k=>`${stTag(k)} ${cnt[k]}`).join(' &nbsp;')+raidSummary(rowsAll);
  mColsCache=myCols(); const save=fSort; fSort=mSort;
  const rows=sortTable(myFarmRows(), mColsCache); mRowsCache=rows;
  const [h,b]=tableHtml(mColsCache, rows, mLimit); fSort=save;
  fEl('mTab').tHead.innerHTML=h; fEl('mTab').tBodies[0].innerHTML=b; stackDays('mTab', mColsCache);
  fEl('mMore').hidden=rows.length<=mLimit; fEl('mMore').textContent=`Show all ${fmt(rows.length)}`;
}
fEl('mPasteBtn').onclick=()=>{ fEl('mPaste').hidden=!fEl('mPaste').hidden; if (!fEl('mPaste').hidden) fEl('mText').focus(); };
fEl('mRead').onclick=()=>{
  const res=parseFarmLists(fEl('mText').value), n=res.lists.reduce((s,L)=>s+L.e.length,0);
  if (!res.lists.length || !n){ fEl('mMsg').className='pmsg err'; fEl('mMsg').textContent='No farm list rows found. In the rally point, open Farm List, press Ctrl/⌘+A, Ctrl/⌘+C and paste the whole page here.'; return; }
  if (!res.own && !parseXY(fEl('fFrom').value)){ fEl('mMsg').className='pmsg err'; fEl('mMsg').textContent="Couldn't find your villages' coordinates in the text. Copy the whole page (including the village list on the right), or enter your village in From first."; return; }
  myLists=res; try{ localStorage.setItem(FL_KEY, JSON.stringify(myLists)); }catch(e){}
  indexLists(); fEl('mText').value=''; fEl('mPaste').hidden=true;
  const found=res.lists.reduce((s,L)=>s+L.e.filter(e=>e.x!=null).length,0), src=res.lists.find(L=>L.src)?.src;
  if (src && !fEl('fFrom').value.trim()){ fEl('fFrom').value=`${src.x}|${src.y}`; xySet(fEl('fFromXY'), src); farmSave(); }
  fEl('mMsg').className='pmsg ok'; fEl('mMsg').textContent=`Read ${res.lists.length} farm lists with ${n} targets; found ${found} on the map`+(n>found?`, ${n-found} not found (oases or renamed)`:'')+'.';
  renderFarms(); syncUrlSoon();
};
fEl('mClear').onclick=()=>{ if (!confirm('Forget the pasted farm lists in this browser?')) return; myLists=null; try{ localStorage.removeItem(FL_KEY); }catch(e){} indexLists(); fEl('mMsg').textContent=''; renderFarms(); };
for (const id of ['mList','mStatus','mAdv']) fEl(id).addEventListener('change',()=>{ mLimit=200; renderMyFarms(); });
fEl('mCap').addEventListener('input',()=>{ mLimit=200; renderMyFarms(); });
fEl('mQ').addEventListener('input',()=>{ mLimit=200; renderMyFarms(); });
fEl('mMore').onclick=()=>{ mLimit=1e9; renderMyFarms(); };
fEl('mTab').tHead.onclick=e=>{ const k=e.target.closest('th')?.dataset.k; if(!k) return; mSort = mSort.k===k ? {k, d:-mSort.d} : {k, d:['pop','idle','ppop'].includes(k)?-1:1}; renderMyFarms(); };
fEl('mCopy').onclick=async e=>{
  const L=[mColsCache.map(c=>c.t).join('\t'), ...mRowsCache.map(r=>mColsCache.map(c=>c.txt?c.txt(r):r[c.k]).join('\t'))].join('\n');
  const btn=e.currentTarget, old=btn.textContent;
  try{ await navigator.clipboard.writeText(L); btn.textContent='✓ Copied'; }catch(_){ window.prompt('Copy:', L); }
  setTimeout(()=>btn.textContent=old,1600);
};

// farms tab cards fold open/closed by clicking their header (remembered per browser)
const CARD_KEY=SK('farmcards');
let closedCards=new Set(); try{ closedCards=new Set(JSON.parse(localStorage.getItem(CARD_KEY)||'[]')); }catch(e){}
document.querySelectorAll('.fcard').forEach(card=>{
  card.classList.toggle('closed', closedCards.has(card.dataset.card));
  card.querySelector('header').addEventListener('click', e=>{
    if (e.target.closest('button, input, select, label, a, textarea')) return;
    card.classList.toggle('closed'); closedCards[card.classList.contains('closed')?'add':'delete'](card.dataset.card);
    try{ localStorage.setItem(CARD_KEY, JSON.stringify([...closedCards])); }catch(_){}
  });
});
function renderFarms(){
  fEl('fHist').textContent = H.dates.length ? `Data as of the end of ${dayOf(H.dates[HL])} (map.sql is made at midnight UTC; downloaded ${DATA.updated}) · ${H.dates.length} daily snapshot${H.dates.length>1?'s':''}, end of ${dayOf(H.dates[0])} – ${dayOf(H.dates[HL])}` : '';
  renderFarmTable(); renderMyFarms(); renderChanges();
}
function farmChanged(){ fLimit=200; cLimit=200; farmSave(); renderFarms(); syncUrlSoon(); }
for (const id of Object.keys(FDEF)) fEl(id).addEventListener(fEl(id).tagName==='SELECT'?'change':'input', farmChanged);
fEl('fFromXY').innerHTML=xyHtml(); xySet(fEl('fFromXY'), parseXY(fEl('fFrom').value));
wireXY(fEl('fFromXY'), xy=>{ const v=xy?xy.x+'|'+xy.y:''; if (v===fEl('fFrom').value) return; fEl('fFrom').value=v; fEl('fFrom').dispatchEvent(new Event('input')); });
fEl('fMore').onclick=()=>{ fLimit=1e9; renderFarmTable(); };
fEl('cMore').onclick=()=>{ cLimit=1e9; renderChanges(); };
fEl('cSum').onclick=e=>{ const b=e.target.closest('button'); if(!b) return; cType=b.dataset.ct; cSort=cType==='drop'?{k:'extra',d:-1}:{k:'date',d:-1}; cLimit=200; renderChanges(); };
fEl('fTab').tHead.onclick=e=>{ const k=e.target.closest('th')?.dataset.k; if(!k) return; fSort = fSort.k===k ? {k, d:-fSort.d} : {k, d:['pop','idle','pn','ppop'].includes(k)?-1:1}; renderFarmTable(); };
fEl('cTab').tHead.onclick=e=>{ const k=e.target.closest('th')?.dataset.k; if(!k) return; cSort = cSort.k===k ? {k, d:-cSort.d} : {k, d:['pop','extra','pct','trend','nv'].includes(k)?-1:1}; renderChanges(); };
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
fEl('fCopy').onclick=async e=>{
  const L=[FCOLS.map(c=>c.t).join('\t'), ...fRowsCache.map(r=>FCOLS.map(c=>c.txt?c.txt(r):r[c.k]).join('\t'))].join('\n');
  const btn=e.currentTarget, old=btn.textContent;
  try{ await navigator.clipboard.writeText(L); btn.textContent='✓ Copied'; }catch(_){ window.prompt('Copy:', L); }
  setTimeout(()=>btn.textContent=old,1600);
};

// ---------- oasis farm: free oases with animals, from map "position" responses the user pastes ----------
// Each tile is stored by its coordinates; a newer paste replaces older data for that tile. Kept in localStorage only.
const OA_KEY=SK('oases'), OSET_KEY=SK('oasisset');
const ANIMALS={31:['Rat',1],32:['Spider',1],33:['Snake',1],34:['Bat',1],35:['Wild boar',2],36:['Wolf',2],37:['Bear',3],38:['Crocodile',3],39:['Tiger',3],40:['Elephant',5]};
const RES_NAME={1:'wood',2:'clay',3:'iron',4:'crop'};
let oases={}; try{ oases=JSON.parse(localStorage.getItem(OA_KEY)||'{}')||{}; }catch(e){}
let oSort={k:'dist', d:1}, oRowsCache=[];
// "07.12.26, 17:02" / "today, 09:31" / "yesterday, 22:10" → ms timestamp (relative days count from the paste time)
function oReportTime(t, now){
  let m=t.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4}),?\s*(\d{1,2}):(\d{2})/);
  if (m){ const y=+m[3]<100?2000+ +m[3]:+m[3]; return new Date(y, m[2]-1, +m[1], +m[4], +m[5]).getTime(); }
  m=t.match(/(today|yesterday)\D*(\d{1,2}):(\d{2})/i);
  if (m){ const d=new Date(now); d.setHours(+m[2], +m[3], 0, 0); if (m[1].toLowerCase()==='yesterday') d.setDate(d.getDate()-1); return d.getTime(); }
  return null;
}
function oParseTile(t, now){
  const raw=String(t.text||''), txt=raw.replace(/&#x[0-9a-f]+;/gi,'').replace(/&minus;/g,'-');
  const o={x:t.position.x, y:t.position.y, oasis:false, free:false, bonus:[], animals:{}, seen:now};
  if (t.did===-1 || /\{k\.(fo|bt)\}/.test(t.title||'')){ o.oasis=true; o.free=!t.uid && /\{k\.fo\}/.test(t.title||''); }
  if (!o.oasis) return o;
  for (const m of txt.matchAll(/\{a\.r(\d)\}\s*(\d+)%/g)) o.bonus.push([+m[1], +m[2]]);
  for (const m of txt.matchAll(/unit u(\d+)"><\/i><span class="value\s*">\s*(\d+)/g)) if (ANIMALS[m[1]]) o.animals[m[1]]=(o.animals[m[1]]||0)+ +m[2];
  const r=txt.match(/\{b:ri1\}\s*(.*?)\s*\{b\.ri1\}/); if (r){ o.repTxt=r[1]; o.rep=oReportTime(r[1], now); }
  const b=txt.match(/\{b:bi1\}\s*(\d+)\s*\/\s*(\d+)/); if (b){ o.loot=+b[1]; o.loot2=+b[2]; }
  return o;
}
// accepts one or many pasted responses, also with other text between them
function oParse(text){
  const now=Date.now(), out=[];
  if (/^\s*\{\s*"log"/.test(text)){   // a HAR file: read every response body that is map tile data
    let har=null; try{ har=JSON.parse(text); }catch(e){ return {tiles:[], blocks:0, bad:1, har:true}; }
    let blocks=0, bad=0;
    for (const en of har?.log?.entries||[]){
      const c=en?.response?.content; if (!c || !c.text) continue;
      let body=c.text; if (c.encoding==='base64'){ try{ body=new TextDecoder().decode(Uint8Array.from(atob(body), ch=>ch.charCodeAt(0))); }catch(e){ continue; } }
      if (!/^\s*\{\s*"tiles"/.test(body)) continue;
      try{ const j=JSON.parse(body); blocks++; for (const t of j.tiles||[]) if (t && t.position) out.push(oParseTile(t, now)); }catch(e){ bad++; }
    }
    return {tiles:out, blocks, bad, har:true};
  } let i=text.indexOf('{"tiles"'), blocks=0, bad=0;
  while (i>=0){
    const next=text.indexOf('{"tiles"', i+1); let chunk=text.slice(i, next<0?undefined:next).trim(), j=null;
    for (let end=chunk.length, k=0; end>1 && !j && k<40; end=chunk.lastIndexOf('}', end-2)+1, k++){ try{ j=JSON.parse(chunk.slice(0,end)); }catch(e){} }
    if (j && Array.isArray(j.tiles)){ blocks++; for (const t of j.tiles) if (t && t.position) out.push(oParseTile(t, now)); } else bad++;
    i=next;
  }
  return {tiles:out, blocks, bad};
}
const oUpkeep=o=>Object.entries(o.animals).reduce((s,[u,n])=>s+ANIMALS[u][1]*n,0);
const oCount=o=>Object.values(o.animals).reduce((s,n)=>s+n,0);
// raiding villages ("presets"): each has its own regions; the current one sets the distances and the region filter
let oPre=[], oCur=0;
const oReg=new Set();   // the current village's regions (names); empty = all
function oSave(){ if (oPre[oCur]) oPre[oCur].reg=[...oReg];
  try{ localStorage.setItem(OSET_KEY, JSON.stringify({pre:oPre, cur:oCur, min:fEl('oMin').value, dist:fEl('oDist').value, stale:fEl('oStale').value, hideStale:fEl('oHideStale').checked})); }catch(e){} }
function oUse(i){ oCur=Math.max(0,Math.min(i,oPre.length-1)); const p=oPre[oCur]; fEl('oFrom').value=p?p.x+'|'+p.y:''; oReg.clear(); if (p) for (const r of p.reg||[]) if (names.includes(r)) oReg.add(r); }
function oAddVillage(list){ const {x,y}=list[0]; let i=oPre.findIndex(p=>p.x===x&&p.y===y); if (i<0){ oPre.push({x,y,reg:[]}); i=oPre.length-1; } if (oPre[oCur]) oPre[oCur].reg=[...oReg]; oUse(i); oSave(); renderOases(); }
function renderOPre(){
  fEl('oPre').innerHTML=oPre.length ? oPre.map((p,i)=>{ const v=vAt.get((200-p.y)*N+(p.x-MIN)); return `<option value="${i}"${i===oCur?' selected':''}>${esc(v?v[4]:'?')} (${p.x}|${p.y})${p.reg&&p.reg.length?' · '+p.reg.length+' region'+(p.reg.length>1?'s':''):''}</option>`; }).join('')
    : '<option value="">— add a village first —</option>';
  fEl('oPreDel').hidden=!oPre.length;
}
(()=>{ let o={}; try{ o=JSON.parse(localStorage.getItem(OSET_KEY)||'{}')||{}; }catch(e){}
  oPre=Array.isArray(o.pre)?o.pre.filter(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)):[];
  if (!o.pre && o.from){ const xy=parseXY(o.from); if (xy) oPre=[{x:xy.x, y:xy.y, reg:o.reg||[]}]; }   // older settings: one village
  oUse(+o.cur||0); fEl('oMin').value=o.min||''; fEl('oDist').value=o.dist||''; fEl('oStale').value=o.stale??''; fEl('oHideStale').checked=!!o.hideStale; })();
const oStaleMs=()=>(fEl('oStale').value===''?6:+fEl('oStale').value)*36e5;
const ago=ms=>{ const h=(Date.now()-ms)/36e5; return h<1?Math.max(0,Math.round(h*60))+' min ago':h<48?Math.round(h)+' h ago':Math.round(h/24)+' days ago'; };
const oCols=[
  {k:'dist',t:'Dist.',num:1,sv:r=>r.dist??1e9,f:r=>r.dist==null?'':r.dist.toFixed(1)},
  {k:'xy',t:'x|y',sv:r=>r.x*1000+r.y,title:'Opens the oasis on travian.com in a new tab',f:r=>`<a class="tv" href="${TRAVIAN}/position_details.php?x=${r.x}&amp;y=${r.y}" target="_blank" rel="noopener">${r.x}|${r.y} ↗</a>`,txt:r=>r.x+'|'+r.y},
  {k:'region',t:'Region'},
  {k:'bonus',t:'Bonus',sv:r=>r.bonusTxt,f:r=>esc(r.bonusTxt)},
  {k:'up',t:'Crop upkeep',num:1,title:'Total crop upkeep of the animals = hero XP for killing them all'},
  {k:'n',t:'Animals',num:1,title:'Number of animals'},
  {k:'an',t:'Which',sv:r=>r.anTxt,f:r=>`<span class="an">${esc(r.anTxt)}</span>`,txt:r=>r.anTxt},
  {k:'rep',t:'Last report',sv:r=>r.rep??-1,title:'Your last report on this oasis, as the map showed it',f:r=>r.repTxt?esc(r.repTxt):'<span class="note">none</span>',txt:r=>r.repTxt||''},
  {k:'loot',t:'Loot',num:1,sv:r=>r.loot??-1,title:'The numbers the map shows with your last report on this oasis',f:r=>r.loot==null?'':fmt(r.loot)+(r.loot2?` / ${fmt(r.loot2)}`:''),txt:r=>r.loot==null?'':r.loot+'/'+r.loot2},
  {k:'seen',t:'Data from',sv:r=>r.seen,title:'When this tile was loaded; animals change, so load fresh data before raiding',f:r=>`<span class="tr">${ago(r.seen)}</span>`+(r.stale?'<span class="tag warn">stale</span>':''),txt:r=>new Date(r.seen).toISOString()},
];
function oRows(){
  const from=parseXY(fEl('oFrom').value), min=+fEl('oMin').value||0, maxD=+fEl('oDist').value||0, rows=[];
  for (const o of Object.values(oases)){
    if (!o.oasis || !o.free) continue;
    const up=oUpkeep(o); if (!up || up<min) continue;
    const region=regionAt(o.x,o.y); if (oReg.size && !oReg.has(region)) continue;
    const dist=from?Math.hypot(o.x-from.x, o.y-from.y):null; if (maxD && dist!=null && dist>maxD) continue;
    const stale=oStaleMs()>0 && Date.now()-o.seen>oStaleMs(); if (stale && fEl('oHideStale').checked) continue;
    rows.push({...o, xy:1, region, dist, up, n:oCount(o), stale,
      bonusTxt:o.bonus.map(([r,p])=>`${RES_NAME[r]||'r'+r} ${p}%`).join(' + '),
      anTxt:Object.entries(o.animals).sort((a,b)=>a[0]-b[0]).map(([u,n])=>`${n} ${ANIMALS[u][0].toLowerCase()}`).join(', ')});
  }
  const c=oCols.find(c=>c.k===oSort.k)||oCols[0], key=c.sv||(r=>r[c.k]);
  return rows.sort((a,b)=>{ const x=key(a), y=key(b); return (typeof x==='string'?x.localeCompare(y):x-y)*oSort.d || (a.dist??0)-(b.dist??0); });
}
// region picker: regions that have free oases with animals in the pasted data come first, with counts
// region checklist: ticked first, then regions with pasted oases (with their count), then the rest
function regChecklist(set, q){
  const cnt=new Map(); for (const o of Object.values(oases)) if (o.oasis && o.free && oUpkeep(o)>0){ const r=regionAt(o.x,o.y); cnt.set(r,(cnt.get(r)||0)+1); }
  q=q.trim().toLowerCase(); const list=[...new Set([...cnt.keys(), ...names])].filter(r=>r && (!q || r.toLowerCase().includes(q)))
    .sort((a,b)=>(set.has(b)-set.has(a)) || ((cnt.get(b)||0)-(cnt.get(a)||0)) || a.localeCompare(b));
  if (cnt.has('') && (!q || 'outside any region'.includes(q))) list.push('');
  return list.map(r=>`<label class="${cnt.get(r)?'':'zero'}"><input type="checkbox" data-r="${esc(r)}"${set.has(r)?' checked':''}>${r?esc(r):'<i>outside any region</i>'}<span class="n">${cnt.get(r)||''}</span></label>`).join('');
}
function renderORegs(){
  fEl('oRegList').innerHTML=regChecklist(oReg, fEl('oRegQ').value);
  const b=fEl('oRegBtn'); b.classList.toggle('on', oReg.size>0);
  b.textContent=(oReg.size===0?'all':oReg.size===1?([...oReg][0]||'outside'):oReg.size+' regions')+' ▾';
  b.title=oReg.size?'Only oases in: '+[...oReg].map(r=>r||'outside any region').join(', '):'Only oases in the regions you pick';
}
function renderOases(){
  renderOPre(); renderORegs();
  const all=Object.values(oases), oa=all.filter(o=>o.oasis), free=oa.filter(o=>o.free), wild=free.filter(o=>oUpkeep(o)>0);
  const rows=oRows(); oRowsCache=rows;
  const from=parseXY(fEl('oFrom').value);
  fEl('oNote').innerHTML = all.length
    ? `${fmt(rows.length)} oas${rows.length===1?'is':'es'} listed`+(rows.some(r=>r.stale)?` (<span class="warn">${fmt(rows.filter(r=>r.stale).length)} stale</span>)`:'')+` · pasted data covers ${fmt(all.length)} tiles: ${fmt(oa.length)} oases, ${fmt(free.length)} free, ${fmt(wild.length)} free with animals (empty and occupied oases are left out)`+(from?'':' · <span class="warn">enter your village\'s coordinates to see distances</span>')
    : 'No map data yet. Load a HAR file or paste map data.';
  const th=oCols.map(c=>`<th data-k="${c.k}"${c.title?` title="${esc(c.title)}"`:''} class="${[c.num?'num':'',oSort.k===c.k?'sorted':''].join(' ').trim()}">${c.t}${oSort.k===c.k?(oSort.d>0?' ▲':' ▼'):''}</th>`).join('');
  fEl('oTab').tHead.innerHTML=`<tr>${th}</tr>`;
  fEl('oTab').tBodies[0].innerHTML=rows.map(r=>`<tr class="fr${r.x+'|'+r.y===lastRow?' last':''}${r.stale?' stale':''}" data-x="${r.x}" data-y="${r.y}">`+oCols.map(c=>`<td class="${c.num?'num':''}">${c.f?c.f(r):esc(r[c.k]??'')}</td>`).join('')+'</tr>').join('');
}
fEl('oTab').tHead.onclick=e=>{ const k=e.target.closest('th')?.dataset.k; if(!k) return; oSort = oSort.k===k ? {k, d:-oSort.d} : {k, d:['up','n','loot','rep','seen'].includes(k)?-1:1}; renderOases(); };
fEl('oRegBtn').onclick=e=>{ e.stopPropagation(); const p=fEl('oRegPop'); p.hidden=!p.hidden; if (!p.hidden){ renderORegs(); fEl('oRegQ').focus(); } };
document.addEventListener('click', e=>{ if (!fEl('oRegPop').hidden && !e.target.closest('.rpick')) fEl('oRegPop').hidden=true; });
document.addEventListener('keydown', e=>{ if (e.key==='Escape') fEl('oRegPop').hidden=true; });
fEl('oRegQ').addEventListener('input', renderORegs);
fEl('oRegList').addEventListener('change', e=>{ const r=e.target.dataset.r; if (r==null) return; e.target.checked?oReg.add(r):oReg.delete(r); oSave(); renderOases(); });
fEl('oRegPop').querySelector('.rbar').onclick=e=>{ const f=e.target.dataset.f; if (!f) return;
  if (f==='all'||f==='none') oReg.clear(); else if (f==='map'){ oReg.clear(); for (const r of checked) oReg.add(names[r]); }
  oSave(); renderOases(); };
fEl('oPre').onchange=e=>{ if (e.target.value==='') return; oSave(); oUse(+e.target.value); oSave(); renderOases(); };
fEl('oPreDel').onclick=()=>{ const p=oPre[oCur]; if (!p || !confirm(`Remove ${p.x}|${p.y} and its regions from the list?`)) return; oPre.splice(oCur,1); oUse(0); oSave(); renderOases(); };
for (const id of ['oMin','oDist','oStale','oHideStale']) fEl(id).addEventListener(id==='oHideStale'?'change':'input', ()=>{ oSave(); renderOases(); });
setInterval(()=>{ if (curTab==='oases') renderOases(); }, 60000);   // keep "x min ago" and stale marks current
fEl('oPasteBtn').onclick=()=>{ const p=fEl('oPaste'); p.hidden=!p.hidden; if (!p.hidden) fEl('oText').focus(); };
function oLoad(text, src){
  const {tiles, blocks, bad, har}=oParse(text);
  if (!blocks){ fEl('oMsg').textContent = har ? `No map data in ${src||'the HAR file'}. Record it with the Network tab open while you move around the map, then save all as HAR.` : 'No map data found. Paste the response of the "position" request: it starts with {"tiles":'; return false; }
  for (const t of tiles) oases[t.x+'|'+t.y]=t;
  try{ localStorage.setItem(OA_KEY, JSON.stringify(oases)); }catch(e){ fEl('oMsg').textContent='Could not save in this browser (storage full?)'; }
  const n=tiles.filter(t=>t.oasis).length, uniq=new Set(tiles.map(t=>t.x+'|'+t.y)).size;
  fEl('oMsg').textContent=(src?src+': ':'')+`read ${blocks} map response${blocks>1?'s':''}, ${fmt(uniq)} tiles, ${fmt(n)} oases.`+(bad?` ${bad} response${bad>1?'s':''} couldn't be read.`:'');
  renderOases(); return true;
}
fEl('oRead').onclick=()=>{ if (oLoad(fEl('oText').value)){ fEl('oText').value=''; fEl('oPaste').hidden=true; } };
async function oFiles(files){ for (const f of files) oLoad(await f.text(), f.name); }
fEl('oHarBtn').onclick=()=>fEl('oHar').click();
fEl('oHar').onchange=e=>{ oFiles([...e.target.files]); e.target.value=''; };
fEl('oases').addEventListener('dragover', e=>{ e.preventDefault(); });
fEl('oases').addEventListener('drop', e=>{ e.preventDefault(); if (e.dataTransfer.files.length) oFiles([...e.dataTransfer.files]); });
fEl('oClear').onclick=()=>{ if (!confirm('Forget all pasted oasis data in this browser?')) return; oases={}; try{ localStorage.removeItem(OA_KEY); }catch(e){} fEl('oMsg').textContent=''; renderOases(); };
fEl('oCopy').onclick=async e=>{
  const L=[oCols.map(c=>c.t).join('\t'), ...oRowsCache.map(r=>oCols.map(c=>c.txt?c.txt(r):c.k==='dist'?(r.dist==null?'':r.dist.toFixed(1)):r[c.k]).join('\t'))].join('\n');
  const btn=e.currentTarget, old=btn.textContent;
  try{ await navigator.clipboard.writeText(L); btn.textContent='✓ Copied'; }catch(_){ window.prompt('Copy:', L); }
  setTimeout(()=>btn.textContent=old,1600);
};

// ---------- attacks: group attack, fake & defence coordinator ----------
// Plan = targets, sending villages with their speed settings, the sends (attacker → target, wave, troops, hero),
// a landing time and the gap between waves. Saved in localStorage and shared as a link (#attacks=<base64 JSON>).
// Villages are kept by coordinates; names come from today's map.sql. All times are server time (time zone set in the plan).
const ATK_KEY=SK('attack'), SRV_SPEED=DATA.troopSpeed;   // troop speed: x1 normal, x2/x3/x5 twice as fast, x10 four times (checked on x2: Gaul swordsman, √2 fields = 7:04)
const UNITS={
  1:[['Legionnaire',6],['Praetorian',5],['Imperian',7],['Equites Legati',16],['Equites Imperatoris',14],['Equites Caesaris',10],['Battering ram',4],['Fire catapult',3],['Senator',4],['Settler',5]],
  2:[['Clubswinger',7],['Spearman',7],['Axeman',6],['Scout',9],['Paladin',10],['Teutonic Knight',9],['Ram',4],['Catapult',3],['Chief',4],['Settler',5]],
  3:[['Phalanx',7],['Swordsman',6],['Pathfinder',17],['Theutates Thunder',19],['Druidrider',16],['Haeduan',13],['Ram',4],['Trebuchet',3],['Chieftain',5],['Settler',5]],
  6:[['Slave Militia',7],['Ash Warden',6],['Khopesh Warrior',7],['Sopdu Explorer',16],['Anhur Guard',15],['Resheph Chariot',10],['Ram',4],['Stone Catapult',3],['Nomarch',4],['Settler',5]],
  7:[['Mercenary',7],['Bowman',6],['Spotter',19],['Steppe Rider',16],['Marksman',15],['Marauder',14],['Ram',4],['Catapult',3],['Logades',5],['Settler',5]],
  8:[['Hoplite',6],['Sentinel',9],['Shieldsman',8],['Twinsteel Therion',6],['Elpida Rider',16],['Corinthian Crusher',9],['Ram',4],['Ballista',3],['Ephor',4],['Settler',5]],
};
const unitsOf=tr=>UNITS[tr]||UNITS[2];
const ARTS=[[1,'none'],[1.5,'great Titan boots ×1.5'],[2,'small Titan boots ×2'],[3,'unique Titan boots ×3']];
const BOOTS=[0,25,50,75];
const KIND_COL={real:'#ff5a5a', fake:'#6ea8ff', support:'#3fdc6e'};
const LETTERS='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const atkDefault=()=>({mode:'attack', t:[], a:[], s:[], L:[{id:'A', t:''}], tz:0, map:1, ml:'', b:{l:'A', k:'auto'}});
// a = [x, y, unitIdx, tsLevel, heroGoes(0/1), bootsPct, artifactMult, heroSpeed]
// L = landing times [{id:'A', t:'2026-12-10 22:30:00'}]; s = {k:'ax|ay>tx|ty', l:landing id, c:'real'|'fake'}: one send per pair and landing
// b = the "brush": which landing and kind a click in the grid adds
function atkNorm(p){
  const o=Object.assign(atkDefault(), p||{});
  o.a=o.a.map(a=>{ a=a.slice(); while (a.length<8) a.push([0,0,0,0,0,0,1,7][a.length]); return a; });
  if (!p || !Array.isArray(p.L) || !p.L.length) o.L=[{id:'A', t:String(p&&p.land||'')}];   // older plans had one landing time
  o.L=o.L.map((x,i)=>({id:String(x&&x.id||LETTERS[i]), t:String(x&&x.t||'')}));
  const ids=new Set(o.L.map(x=>x.id));
  const tKind=k=>{ const t=o.t.find(t=>t[0]+'|'+t[1]===String(k).split('>')[1]); return t&&t[2]==='fake'?'fake':'real'; };   // older plans: kind was per target
  const seen=new Set();
  o.s=o.s.map(x=>{ const k=typeof x==='string'?x:x&&x.k; return {k, l:ids.has(x&&x.l)?x.l:o.L[0].id, c:x&&(x.c==='real'||x.c==='fake')?x.c:tKind(k)}; })
    .filter(x=>x.k && !seen.has(x.k+'@'+x.l) && seen.add(x.k+'@'+x.l));
  if (!o.b || !ids.has(o.b.l)) o.b={l:o.L[0].id, k:'auto'}; if (!['auto','real','fake'].includes(o.b.k)) o.b.k='auto';
  o.t=o.t.map(t=>[t[0],t[1],t[2]==='fake'?'fake':'real']);   // planned kind: the default for new sends
  if (o.ml && !ids.has(o.ml)) o.ml='';
  delete o.land; delete o.gap;
  return o;
}
let atk=atkDefault(); try{ atk=atkNorm(JSON.parse(localStorage.getItem(ATK_KEY)||'null')); }catch(e){}
function atkSave(){ try{ localStorage.setItem(ATK_KEY, JSON.stringify(atk)); }catch(e){} }
const isDef=()=>atk.mode==='defence';
const b64e=str=>btoa(String.fromCharCode(...new TextEncoder().encode(str))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const b64d=b=>new TextDecoder().decode(Uint8Array.from(atob(b.replace(/-/g,'+').replace(/_/g,'/')), c=>c.charCodeAt(0)));
function atkFromLink(b){
  let p=null; try{ p=JSON.parse(b64d(b)); }catch(e){}
  history.replaceState(null,'', location.pathname+location.search+'#attacks');
  if (!p || !Array.isArray(p.t)){ setTimeout(()=>{ fEl('aMsg').className='pmsg err'; fEl('aMsg').textContent='This plan link is damaged; your own plan was kept.'; },0); return; }
  const theirs=atkNorm(p);
  if (JSON.stringify(atk)!==JSON.stringify(theirs) && (atk.t.length||atk.a.length) && !confirm('Open the plan from this link? It replaces the plan saved in this browser.')) return;
  atk=theirs; atkSave();
  setTimeout(()=>{ fEl('aMsg').className='pmsg ok'; fEl('aMsg').textContent=`Plan loaded from the link: ${atk.t.length} targets, ${atk.a.length} sending villages, ${atk.s.length} sends.`; },0);
}
const vxy=(x,y)=>vAt.get((200-y)*N+(x-MIN));
const vLabel=(x,y)=>{ const v=vxy(x,y); return v?{name:v[4], player:v[5], ally:v[6], tribe:v[3], pop:v[7]}:{name:'?', player:'', ally:'', tribe:0, pop:0}; };
const xyKey=(x,y)=>x+'|'+y;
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
function addTargets(list){ for (const {x,y} of list) if (!atk.t.some(t=>t[0]===x&&t[1]===y)) atk.t.push([x,y,isDef()?'support':'real']); atkSave(); renderAttacks(); }
function addSources(list){ for (const {x,y} of list) if (!atk.a.some(a=>a[0]===x&&a[1]===y)){ const us=unitsOf(vLabel(x,y).tribe); const slow=us.findIndex(u=>u[1]===3);
  atk.a.push([x,y,isDef()?0:Math.max(0,slow),0,0,0,1,7]); } atkSave(); renderAttacks(); }
buildPicker('tPick', addTargets); buildPicker('sPick', addSources); buildPicker('oPick', ()=>oDlgSync(), 'bare');
// add-village popup: the chosen village (typed x|y wins over the dropdowns) and its regions; its own region starts ticked
const oDlgReg=new Set(); let oDlgAuto='';
const oDlgXY=()=>{ const pk=fEl('oPick'); return xyOf(pk.querySelector('[data-r=xy]')) || parseXY(pk.querySelector('[data-r=vil]').value); };
function oDlgSync(){ const xy=oDlgXY(), v=xy&&vAt.get((200-xy.y)*N+(xy.x-MIN)), own=xy?regionAt(xy.x,xy.y):'';
  if (own!==oDlgAuto){ if (oDlgAuto) oDlgReg.delete(oDlgAuto); if (own) oDlgReg.add(own); oDlgAuto=own; }
  const known=xy && oPre.some(p=>p.x===xy.x&&p.y===xy.y);
  fEl('oDlgSel').innerHTML=xy?`Chosen: <b>${esc(v?v[4]:'?')}</b> (${xy.x}|${xy.y})${own?' in '+esc(own):''}${known?' · <span class="warn">already in your list: its regions will be replaced</span>':''}`:'<span class="warn">Pick a village or type x|y</span>';
  fEl('oDlgOk').textContent=known?'Save village':'Add village'; fEl('oDlgReg').innerHTML=regChecklist(oDlgReg, fEl('oDlgQ').value); }
fEl('oAddBtn').onclick=()=>{ oDlgReg.clear(); oDlgAuto=''; xySet(fEl('oPick').querySelector('[data-r=xy]'), null); fEl('oDlgQ').value=''; oDlgSync(); fEl('oDlg').showModal(); };
fEl('oDlgQ').addEventListener('input', ()=>{ fEl('oDlgReg').innerHTML=regChecklist(oDlgReg, fEl('oDlgQ').value); });
fEl('oDlgReg').addEventListener('change', e=>{ const r=e.target.dataset.r; if (r==null) return; e.target.checked?oDlgReg.add(r):oDlgReg.delete(r); });
fEl('oDlg').addEventListener('close', ()=>{ if (fEl('oDlg').returnValue!=='ok') return; const xy=oDlgXY(); if (!xy) return;
  oAddVillage([xy]); oReg.clear(); for (const r of oDlgReg) oReg.add(r); oSave(); renderOases(); });
fEl('oDlg').addEventListener('keydown', e=>{ if (e.key==='Enter' && e.target.tagName==='INPUT' && e.target.type==='text'){ e.preventDefault(); if (e.target.id!=='oDlgQ') fEl('oDlgOk').click(); } });   // Enter adds, never cancels
fEl('oDlgOk').onclick=e=>{ if (!oDlgXY()){ e.preventDefault(); oDlgSync(); } };
const findA=k=>atk.a.find(a=>xyKey(a[0],a[1])===k.split('>')[0]);
const findT=k=>atk.t.find(t=>xyKey(t[0],t[1])===k.split('>')[1]);
// speed in fields/hour of what is sent: the slowest unit with a count (or the village's default unit), and the hero if he goes
function sendSpeed(a, u, hero){
  const us=unitsOf(vLabel(a[0],a[1]).tribe); let v=Infinity;
  (u||[]).forEach((n,i)=>{ if (n>0 && us[i]) v=Math.min(v, us[i][1]); });
  if (v===Infinity) v=(us[a[2]]||us[0])[1];
  if (hero) v=Math.min(v, +a[7]||7);
  return v;
}
function travelSec(a, t, u, hero){
  const d=Math.hypot(a[0]-t[0], a[1]-t[1]), v=sendSpeed(a,u,hero)*SRV_SPEED*(+a[6]||1), f=1+(+a[3]||0)*0.2+(hero?(+a[5]||0)/100:0);
  return Math.round((d<=20 ? d/v : 20/v+(d-20)/(v*f))*3600);
}
const hms=s=>{ s=Math.max(0,Math.round(s)); const h=Math.floor(s/3600), m=Math.floor(s%3600/60), x=s%60; return `${h}:${String(m).padStart(2,'0')}:${String(x).padStart(2,'0')}`; };
const tzMs=()=>(+atk.tz||0)*36e5;
// this computer's clock for the same moment; the date is added when it is another day than on the server
const locFmt=ms=>{ const d=new Date(ms), sd=new Date(ms+tzMs()), p2=n=>String(n).padStart(2,'0');
  const day=d.getDate()!==sd.getUTCDate() ? `${p2(d.getDate())}.${p2(d.getMonth()+1)}. ` : '';
  return day+`${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; };
const pad=n=>String(n).padStart(2,'0');
const srvFmt=(ms, withDate)=>{ const d=new Date(ms+tzMs()); return (withDate?`${pad(d.getUTCDate())}.${pad(d.getUTCMonth()+1)}.${d.getUTCFullYear()} `:'')+`${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; };
function parseLand(str){
  const t=(str||'').trim(); if (!t) return null; let m;
  if ((m=t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/))) return Date.UTC(+m[1],m[2]-1,+m[3],+m[4],+m[5],+(m[6]||0))-tzMs();
  if ((m=t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})\.?,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/))) return Date.UTC(+m[3]<100?2000+ +m[3]:+m[3],m[2]-1,+m[1],+m[4],+m[5],+(m[6]||0))-tzMs();
  if ((m=t.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/))){ const n=new Date(Date.now()+tzMs()); let ms=Date.UTC(n.getUTCFullYear(),n.getUTCMonth(),n.getUTCDate(),+m[1],+m[2],+(m[3]||0))-tzMs(); if (ms<Date.now()) ms+=864e5; return ms; }
  return NaN;
}
const landOf=id=>parseLand((atk.L.find(x=>x.id===id)||{}).t);
const landTxt=id=>{ const L=landOf(id); return L>0?srvFmt(L):'no time'; };
const sendKey=(a,t)=>xyKey(a[0],a[1])+'>'+xyKey(t[0],t[1]);
const unitTxt=a=>{ const us=unitsOf(vLabel(a[0],a[1]).tribe); return (us[a[2]]||us[0])[0]+(a[4]?' + hero':''); };
const CLASH_S=20;   // two sends from one village closer than this are hard to do in time
function attackRows(){
  const rows=[], D=isDef();
  atk.s.forEach((s,idx)=>{ const a=findA(s.k), t=findT(s.k); if (!a||!t) return; const L=landOf(s.l);
    const tr=travelSec(a,t,null,a[4]), A=vLabel(a[0],a[1]), T=vLabel(t[0],t[1]), land=L>0?L:null;
    rows.push({idx,s,a,t,A,T,tr,lid:s.l,d:Math.hypot(a[0]-t[0],a[1]-t[1]),kind:D?'support':s.c,land,send:land!=null?land-tr*1000:null}); });
  rows.sort((x,y)=>(x.send??0)-(y.send??0) || y.tr-x.tr || x.A.player.localeCompare(y.A.player));
  const last=new Map();   // per sending village: sends too close together
  for (const r of rows){ if (r.send==null) continue; const k=xyKey(r.a[0],r.a[1]), p=last.get(k);
    if (p && r.send-p.send<CLASH_S*1000){ r.clash=p; p.clash=p.clash||r; } last.set(k,r); }
  return rows;
}
const aOpen=new Set();   // villages whose speed settings are open; not saved
// earliest possible landing for one landing time: now + the longest travel time among its sends
function earliest(lid, rows){ rows=(rows||attackRows()).filter(r=>r.lid===lid); if (!rows.length) return null; const r=rows.reduce((m,x)=>x.tr>m.tr?x:m); return {ms:Math.ceil((Date.now()+r.tr*1000)/1000)*1000, r}; }
const two=(a,b)=>`${a}<br><span class="tr">${b}</span>`;
const emptyRow=(n,txt)=>`<tr><td colspan="${n}"><div class="aempty">${txt}</div></td></tr>`;
const lidTag=(id,kind)=>`<span class="lid${kind?' '+kind:''}">${esc(id)}</span>`;
const multiL=()=>atk.L.length>1;
const brushKind=t=>atk.b.k==='auto' ? (t&&t[2]==='fake'?'fake':'real') : atk.b.k;
function speedSum(a){ const p=[]; if (+a[3]) p.push('TS '+a[3]); if (a[4]) p.push('hero'+(+a[5]?' +'+a[5]+'% boots':'')); if (+a[6]>1) p.push('artifact ×'+a[6]); return p.join(' · ')||'no speed bonus'; }
function kindCounts(list){ const r=list.filter(s=>s.c==='real').length, f=list.length-r;
  return isDef() ? (list.length?String(list.length):'<span class="tr">0</span>') : (r?`<span class="kind real">${r}</span> `:'')+(f?`<span class="kind fake">${f}</span>`:'')||'<span class="tr">0</span>'; }
function renderAttacks(){
  const D=isDef();
  fEl('aMode').querySelectorAll('button').forEach(b=>b.classList.toggle('on', b.dataset.m===atk.mode));
  if (document.activeElement!==fEl('aTz')) fEl('aTz').value=atk.tz;
  fEl('aMap').checked=!!atk.map;
  fEl('aML').innerHTML=multiL()?`<option value="">all landings</option>`+atk.L.map(x=>`<option value="${esc(x.id)}"${atk.ml===x.id?' selected':''}>landing ${esc(x.id)} only</option>`).join(''):''; fEl('aML').hidden=!multiL();
  fEl('aTH').textContent=D?'Villages to defend':'Targets'; fEl('aTN').textContent=D?'where the support has to arrive':'planned real or fake · single sends can differ';
  fEl('aSH').textContent=D?'Supporting villages':'Attacking villages'; fEl('aSN').textContent='the unit sets the speed: the slowest one is picked when you add a village';
  fEl('aN1').classList.toggle('done', atk.t.length>0); fEl('aN2').classList.toggle('done', atk.a.length>0);
  // targets
  fEl('tTab').tHead.innerHTML=atk.t.length?`<tr>${D?'':'<th title="Planned kind: what a click in the grid adds when \'As target\' is picked">Plan</th>'}<th>Village</th><th>Player</th><th class="num">Pop</th><th class="num" title="${D?'Planned support':'Real attacks and fakes planned'}">Sends</th><th></th></tr>`:'';
  fEl('tTab').tBodies[0].innerHTML=atk.t.map((t,i)=>{ const L=vLabel(t[0],t[1]); const ss=atk.s.filter(s=>s.k.endsWith('>'+xyKey(t[0],t[1])));
    return `<tr>${D?'':`<td><button class="kind ${t[2]}" data-ti="${i}" data-f="kindt" title="Planned kind for new sends: click to switch">${t[2]}</button></td>`}<td>${two(esc(L.name), `<a class="tv" href="${TRAVIAN}/position_details.php?x=${t[0]}&amp;y=${t[1]}" target="_blank" rel="noopener">${t[0]}|${t[1]} ↗</a>`)}</td><td>${two(esc(L.player)||'—', esc(L.ally)||'no alliance')}</td><td class="num">${L.pop||''}</td><td class="num">${kindCounts(ss)}</td><td><button class="x" data-ti="${i}" data-f="del" title="Remove this target and its sends">✕</button></td></tr>`; }).join('')
    || emptyRow(D?5:6, D?'Pick the villages that need support: alliance → player → village, or type x|y.':'Pick enemy villages: alliance → player → village, or type x|y.<br>Each target is planned as <span class="kind real">real</span> or <span class="kind fake">fake</span> (click to switch); single sends can still differ, so one target can get both.');
  // senders
  fEl('sTab').tHead.innerHTML=atk.a.length?'<tr><th>Village</th><th>Player</th><th title="The unit sent from this village: it sets the travel speed. The slowest one is picked when you add a village">Unit</th><th>Speed bonuses</th><th class="num">Sends</th><th></th></tr>':'';
  fEl('sTab').tBodies[0].innerHTML=atk.a.map((a,i)=>{ const L=vLabel(a[0],a[1]), key=xyKey(a[0],a[1]), ss=atk.s.filter(s=>s.k.startsWith(key+'>')), open=aOpen.has(key);
    return `<tr><td>${two(esc(L.name), `${a[0]}|${a[1]}`)}</td><td>${two(esc(L.player), TRIBES[L.tribe]?.[0]||'')}</td>
      <td><select class="sm" data-ai="${i}" data-f="2">${unitsOf(L.tribe).map((u,j)=>`<option value="${j}"${+a[2]===j?' selected':''}>${u[0]} (${u[1]})</option>`).join('')}</select></td>
      <td><button class="sbtn${open?' on':''}" data-ai="${i}" data-f="open" title="${open?'Close':'Set Tournament Square, hero, boots and artifact'}"><span class="ic">⚡</span><span class="sl">${speedSum(a)}</span><span class="car">${open?'Close ▴':'Edit ▾'}</span></button></td>
      <td class="num">${kindCounts(ss)}</td><td><button class="x" data-ai="${i}" data-f="del" title="Remove this village and its sends">✕</button></td></tr>`+
      (open?`<tr class="adet sdet"><td colspan="6"><div class="fctl">
      <label title="Tournament Square level: +20% per level beyond 20 fields">Tournament Square <input class="sm" type="number" min="0" max="20" data-ai="${i}" data-f="3" value="${a[3]}"></label>
      <label title="Sends from this village take the hero along; boots only count then">Hero goes <input type="checkbox" data-ai="${i}" data-f="4"${a[4]?' checked':''}></label>
      <label title="Hero's own speed in fields/hour (base, with horse more)">Hero speed <input class="sm" type="number" min="1" step="1" data-ai="${i}" data-f="7" value="${a[7]}"></label>
      <label title="Hero boots: extra speed beyond 20 fields, only when the hero goes">Boots <select class="sm" data-ai="${i}" data-f="5">${BOOTS.map(b=>`<option value="${b}"${+a[5]===b?' selected':''}>${b?'+'+b+'%':'none'}</option>`).join('')}</select></label>
      <label title="Titan boots artifact: multiplies the speed">Artifact <select class="sm" data-ai="${i}" data-f="6">${ARTS.map(([m,l])=>`<option value="${m}"${+a[6]===m?' selected':''}>${l}</option>`).join('')}</select></label>
      </div></td></tr>`:''); }).join('')
    || emptyRow(6, D?'Add the villages that send support.':'Add the villages that attack. Each gets a unit (the slowest by default) and its own speed bonuses.');
  renderLands(); renderRest();
}
// everything that depends on the landing times (called while typing a time, without rebuilding the time inputs)
function renderRest(){
  const ok=atk.s.length>0 && [...new Set(atk.s.map(s=>s.l))].every(id=>landOf(id)>0);
  fEl('aN3').classList.toggle('done', ok); fEl('aN4').classList.toggle('done', ok);
  renderBrush(); renderAtkGrid(); renderSchedule(); renderSum(); tickLands(); if (atk.map) paintAtkLater();
}
function renderLands(){
  const D=isDef(), one=!multiL();
  fEl('aLands').innerHTML=atk.L.map(x=>`<div class="lrow" data-l="${esc(x.id)}">${lidTag(x.id)}
    <label title="In server time. Formats: 2026-12-10 22:30:00 · 10.12.2026 22:30:00 · 22:30:00 (the next time it's 22:30)">${D?'Arrive by':'Land at'} <input type="text" data-f="lt" value="${esc(x.t)}" placeholder="2026-12-10 22:30:00"></label>
    <span class="lsum"></span>
    <span class="early" hidden title="Now plus the longest travel time among this landing's sends: the soonest they can all arrive together">Earliest <b class="eT"></b> <span class="tr eW"></span> <button data-f="use" title="Set this landing to the first full minute after the earliest possible">Use</button></span>
    <span class="warn eL"></span>${one?'':`<button class="x" data-f="dell" title="Remove landing ${esc(x.id)} and its sends">✕</button>`}</div>`).join('')
    +(atk.L.length<LETTERS.length?`<button class="addl" data-f="addl" title="Another landing time in the same plan, e.g. a second strike 15 minutes later">+ Add landing time</button>`:'');
}
function tickLands(){
  const rows=attackRows(), now=Date.now();
  for (const el of fEl('aLands').querySelectorAll('.lrow')){ const id=el.dataset.l, L=landOf(id), mine=rows.filter(r=>r.lid===id), E=earliest(id, rows);
    el.querySelector('.lsum').innerHTML=mine.length?kindCounts(mine.map(r=>r.s))+` <span class="tr">send${mine.length>1?'s':''}</span>`:'<span class="tr">no sends yet</span>';
    const ee=el.querySelector('.early'); ee.hidden=!E;
    if (E){ ee.querySelector('.eT').textContent=srvFmt(E.ms,true); ee.querySelector('.eW').textContent=`longest: ${E.r.A.name} → ${E.r.T.name}, ${hms(E.r.tr)}`; }
    const late=L>0?mine.filter(r=>r.send<now).length:0;
    el.querySelector('.eL').textContent=Number.isNaN(L)?'time not understood':late?`${late} send${late>1?'s':''} already too late`:'';
    el.classList.toggle('on', atk.b.l===id && multiL()); }
}
function renderBrush(){
  const D=isDef();
  fEl('aBrush').hidden=!atk.t.length||!atk.a.length;
  fEl('aBrush').innerHTML=`<span class="bl">Click a cell to add</span>`
    +(multiL()?`<span class="seg" id="aBL">${atk.L.map(x=>`<button data-bl="${esc(x.id)}" class="${atk.b.l===x.id?'on':''}" title="Sends you add now land at ${esc(landTxt(x.id))}">${lidTag(x.id)} ${esc(landTxt(x.id))}</button>`).join('')}</span>`:'')
    +(D?'':`<span class="seg" id="aBK"><button data-bk="auto" class="${atk.b.k==='auto'?'on':''}" title="Real or fake as planned for the target">As target</button><button data-bk="real" class="${atk.b.k==='real'?'on':''}">Real</button><button data-bk="fake" class="${atk.b.k==='fake'?'on':''}">Fake</button></span>`)
    +`<span class="tr">${D?'support':atk.b.k==='auto'?'a send as planned for the target':'a '+atk.b.k+' send'}${multiL()?' landing at '+esc(landTxt(atk.b.l))+' ('+esc(atk.b.l)+')':''} · click again to remove${D?'':', or with the other kind to switch it'}</span>`;
}
function renderSum(){
  const rows=attackRows(), now=Date.now(), D=isDef(), nx=rows.find(r=>r.send!=null&&r.send>=now);
  const st=(v,l,c='',t='')=>`<div class="st ${c}"${t?` title="${esc(t)}"`:''}><span>${l}</span><b>${v}</b></div>`;
  const real=rows.filter(r=>r.kind==='real').length, fake=rows.filter(r=>r.kind==='fake').length, clash=rows.filter(r=>r.clash).length;
  const tooEarly=atk.L.filter(x=>{ const L=landOf(x.id), E=earliest(x.id,rows); return L>0&&E&&L<E.ms; }).map(x=>x.id);
  const lands=atk.L.map(x=>{ const L=landOf(x.id); return (multiL()?x.id+' ':'')+(L>0?srvFmt(L):'—'); }).join(' · ');
  fEl('aSum').innerHTML=st(atk.t.length, D?'To defend':'Targets', atk.t.length?'':'off')+st(atk.a.length, D?'Supporting':'Villages', atk.a.length?'':'off')
    +st(atk.s.length+(!D&&atk.s.length?`<small>${real} real · ${fake} fake</small>`:''), 'Sends', atk.s.length?'':'off')
    +st(lands, D?(multiL()?'Arrivals':'Arrive by'):(multiL()?'Landings':'Lands at'), atk.L.some(x=>landOf(x.id)>0)?(tooEarly.length?'bad':''):'off', tooEarly.length?`Earlier than possible (${tooEarly.join(', ')}): some sends would have to leave in the past`:atk.L.map(x=>x.id+': '+(landOf(x.id)>0?srvFmt(landOf(x.id),true):'not set')).join('\n'))
    +(clash?st(clash, 'Tight sends', 'bad', `Sends from the same village less than ${CLASH_S} s apart: marked ⚠ in the schedule`):'')
    +st(nx?hms((nx.send-now)/1000):'—', 'Next send in', nx?'hot':'off', nx?`${nx.A.player}: ${nx.A.name} → ${nx.T.name}, at ${srvFmt(nx.send,true)}`:'')
    +st(srvFmt(now), 'Server time', '', srvFmt(now,true)+' (UTC'+((+atk.tz||0)>=0?'+':'')+(+atk.tz||0)+')');
}
function renderAtkGrid(){
  const now=Date.now(), D=isDef(), bl=atk.b.l, L=landOf(bl), many=multiL();
  if (!atk.t.length||!atk.a.length){ fEl('aGridNote').innerHTML=`<div class="aempty">Add at least one ${D?'village to defend':'target'} (1) and one ${D?'supporting':'attacking'} village (2).<br>A grid of travel times appears here; click a cell to plan that send.</div>`; fEl('aGrid').tHead.innerHTML=''; fEl('aGrid').tBodies[0].innerHTML=''; return; }
  fEl('aGridNote').innerHTML=`<div class="legend"><span>Travel time with the village's unit · distance in fields${L>0?` · when to send for ${many?'landing '+esc(bl):'the set time'}`:''}</span>${D?'<span class="kind support">planned</span>':'<span class="kind real">real</span><span class="kind fake">fake</span>'}${many?`<span>${lidTag('A','real')}${lidTag('B','fake')} sends in each landing</span>`:''}${L>0?'<span style="opacity:.45">greyed: too late</span>':'<span>set a time to see when to send</span>'}</div>`;
  const by=new Map(); for (const s of atk.s){ if (!by.has(s.k)) by.set(s.k,[]); by.get(s.k).push(s); }
  fEl('aGrid').tHead.innerHTML='<tr><th></th>'+atk.t.map(t=>{ const T=vLabel(t[0],t[1]); return `<th class="tg">${D?'':`<span class="kind ${t[2]}">${t[2]}</span><br>`}<b>${esc(T.name)}</b><br><span class="tr">${t[0]}|${t[1]} · ${esc(T.player)}</span></th>`; }).join('')+'</tr>';
  fEl('aGrid').tBodies[0].innerHTML=atk.a.map(a=>{ const A=vLabel(a[0],a[1]);
    return `<tr><td><b>${esc(A.name)}</b> <span class="tr">${a[0]}|${a[1]}</span><br><span class="tr">${esc(A.player)} · ${esc(unitTxt(a))}</span></td>`+atk.t.map(t=>{
      const tr=travelSec(a,t,null,a[4]), k=sendKey(a,t), send=L>0?L-tr*1000:null, late=send!=null&&send<now, ss=by.get(k)||[], cur=ss.find(s=>s.l===bl);
      const tags=many&&ss.length?' '+atk.L.filter(x=>ss.some(s=>s.l===x.id)).map(x=>lidTag(x.id, D?'support':ss.find(s=>s.l===x.id).c)).join(''):'';
      const bk=brushKind(t), tip=cur?(D||cur.c===bk?'click to remove':`click to make it ${bk}`):'click to add a '+(D?'support':bk)+' send'+(many?' for landing '+bl:'');
      return `<td class="cell${cur?' '+(D?'support':cur.c):(ss.length?' other':'')}${late?' late':''}" data-k="${k}" title="${esc(A.name)} → ${esc(vLabel(t[0],t[1]).name)}: ${esc(tip)}"><b>${hms(tr)}</b>${tags}<br><span class="s">${Math.hypot(a[0]-t[0],a[1]-t[1]).toFixed(1)} f${send!=null?' · send '+srvFmt(send, srvFmt(send,true).slice(0,10)!==srvFmt(L,true).slice(0,10)):''}</span></td>`; }).join('')+'</tr>'; }).join('');
}
function renderSchedule(){
  const rows=attackRows(), now=Date.now(), D=isDef(), many=multiL(), nx=rows.find(r=>r.send!=null&&r.send>=now), nc=(D?9:10)+(many?1:0);
  renderRem(rows);
  fEl('aSched').tHead.innerHTML=rows.length?`<tr><th title="Tick your own sends: a browser notification comes ${remLead()} min before each one"><input type="checkbox" data-f="remall"${rows.every(r=>remOn.has(remId(r)))?' checked':''} title="Tick or untick all"> 🔔</th><th>Send at</th>${many?'<th>Landing</th>':''}<th>From</th><th>Unit</th>${D?'':'<th>Kind</th>'}<th>To</th><th class="num" title="Distance in fields">Dist.</th><th>Travel</th><th>${D?'Arrives':'Lands'}</th><th></th></tr>`:'';
  fEl('aSched').tBodies[0].innerHTML=rows.map(r=>{ const cls=[r.send!=null&&r.send<now?'past':'', r===nx?'next':'', r.clash?'clash':''].filter(Boolean).join(' ');
    const cw=r.clash?` <span class="warn" title="This village also sends at ${srvFmt(r.clash.send)} (to ${esc(r.clash.T.name)}): less than ${CLASH_S} s apart">⚠</span>`:'';
    const mine=remOn.has(remId(r));
    return `<tr class="${cls}${mine?' mine':''}"><td class="bell"><input type="checkbox" data-f="rem" data-id="${esc(remId(r))}"${mine?' checked':''} title="${r.send!=null?'Reminder at '+srvFmt(r.send-remLead()*60000,true)+' (server time)':'Notify me '+remLead()+' min before this send'}"></td><td>${r.send!=null?two(`<b>${srvFmt(r.send,true)}</b> <span class="tr" title="Your local time (this computer's clock)">(${locFmt(r.send)} local)</span>${cw}`, `<span class="cd" data-send="${r.send}">${r.send<now?'missed':'in '+hms((r.send-now)/1000)}</span>`):'<span class="tr">set a time</span>'}</td>
      ${many?`<td>${lidTag(r.lid)} <span class="tr">${esc(landTxt(r.lid))}</span></td>`:''}
      <td>${two(`${esc(r.A.name)} <span class="tr">${r.a[0]}|${r.a[1]}</span>`, esc(r.A.player))}</td><td>${esc(unitTxt(r.a))}</td>${D?'':`<td><span class="kind ${r.kind}">${r.kind}</span></td>`}
      <td>${two(`${esc(r.T.name)} <span class="tr">${r.t[0]}|${r.t[1]}</span>`, esc(r.T.player))}</td><td class="num">${r.d.toFixed(1)}</td><td>${hms(r.tr)}</td><td>${r.land!=null?srvFmt(r.land):''}</td>
      <td><button class="x" data-si="${r.idx}" data-f="del" title="Remove this send">✕</button></td></tr>`; }).join('')
    || emptyRow(nc, 'No sends yet. Click cells in the grid (3) to plan them.');
  const players=[...new Set(rows.map(r=>r.A.player))].sort();
  fEl('aMsgs').hidden=!rows.length;
  fEl('aCopy').innerHTML=rows.length?`<button data-p="*" class="primary">Copy all (${rows.length})</button>`+players.map(p=>`<button data-p="${esc(p)}">${esc(p)} (${rows.filter(r=>r.A.player===p).length})</button>`).join(''):'';
}
function atkMessage(player){
  const D=isDef(), rows=attackRows().filter(r=>player==='*'||r.A.player===player), tz=+atk.tz||0;
  const out=[`${D?'Defence':'Attack'} plan${player==='*'?'':' for '+player} · server time (UTC${tz>=0?'+':''}${tz})`];
  for (const x of atk.L){ const mine=rows.filter(r=>r.lid===x.id); if (!mine.length) continue; const L=landOf(x.id);
    out.push('', `${multiL()?'Landing '+x.id+': ':''}${D?'arrive by':'land at'} ${L>0?srvFmt(L,true):'(no time set)'}`);
    for (const r of mine) out.push([r.send!=null?'Send '+srvFmt(r.send,true):'Travel '+hms(r.tr), D?'SUPPORT':r.kind.toUpperCase(),
      `from ${r.A.name} (${r.a[0]}|${r.a[1]})${player==='*'?' ['+r.A.player+']':''}`, `to ${r.T.name} (${r.t[0]}|${r.t[1]}) ${r.T.player}`,
      unitTxt(r.a), `${r.d.toFixed(1)} fields`, `travel ${hms(r.tr)}`].join(' · ')); }
  return out.join('\n');
}
async function copyText(btn, text){ const old=btn.textContent; try{ await navigator.clipboard.writeText(text); btn.textContent='✓ Copied'; }catch(_){ window.prompt('Copy:', text); } setTimeout(()=>btn.textContent=old,1600); }
fEl('aCopy').onclick=e=>{ const b=e.target.closest('button'); if (!b) return; const m=atkMessage(b.dataset.p); copyText(b, m); fEl('aPrev').textContent=m; fEl('aPrev').hidden=false; };
fEl('aLink').onclick=e=>{ atkSave(); copyText(e.currentTarget, location.origin+location.pathname+'#attacks='+b64e(JSON.stringify(atk))); };
fEl('aClear').onclick=()=>{ if (!confirm('Start a new plan? The current plan in this browser is removed (links you shared keep working).')) return; const m=atk.mode, tz=atk.tz; atk=atkDefault(); atk.mode=m; atk.tz=tz; atkSave(); fEl('aMsg').textContent=''; renderAttacks(); };
fEl('aGrid').tBodies[0].onclick=e=>{ const c=e.target.closest('td.cell'); if (!c) return; const k=c.dataset.k, bl=atk.b.l, bk=brushKind(findT(k)), i=atk.s.findIndex(s=>s.k===k&&s.l===bl);
  if (i<0) atk.s.push({k, l:bl, c:bk}); else if (isDef() || atk.s[i].c===bk) atk.s.splice(i,1); else atk.s[i].c=bk;
  atkSave(); renderAttacks(); };
fEl('aBrush').onclick=e=>{ const b=e.target.closest('button'); if (!b) return; if (b.dataset.bl) atk.b.l=b.dataset.bl; else if (b.dataset.bk) atk.b.k=b.dataset.bk; else return; atkSave(); renderRest(); };
fEl('aLands').addEventListener('input', e=>{ if (e.target.dataset.f!=='lt') return; const x=atk.L.find(x=>x.id===e.target.closest('.lrow').dataset.l); x.t=e.target.value.trim(); atkSave(); renderRest(); });
fEl('aLands').addEventListener('click', e=>{ const b=e.target.closest('button'); if (!b) return; const row=b.closest('.lrow'), id=row&&row.dataset.l;
  if (b.dataset.f==='addl'){ const used=new Set(atk.L.map(x=>x.id)), nid=[...LETTERS].find(c=>!used.has(c)); if (!nid) return; atk.L.push({id:nid, t:''}); atk.b.l=nid; }
  else if (b.dataset.f==='use'){ const E=earliest(id); if (!E) return; const m=Math.ceil(E.ms/60000)*60000; atk.L.find(x=>x.id===id).t=srvFmt(m,true).replace(/^(\d\d)\.(\d\d)\.(\d{4})/,'$3-$2-$1'); }
  else if (b.dataset.f==='dell'){ const n=atk.s.filter(s=>s.l===id).length; if (n && !confirm(`Remove landing ${id} and its ${n} send${n>1?'s':''}?`)) return;
    atk.L=atk.L.filter(x=>x.id!==id); atk.s=atk.s.filter(s=>s.l!==id); if (atk.b.l===id) atk.b.l=atk.L[0].id; if (atk.ml===id) atk.ml=''; }
  else return;
  atkSave(); renderAttacks(); });
fEl('aMode').onclick=e=>{ const b=e.target.closest('button'); if (!b || b.dataset.m===atk.mode) return; atk.mode=b.dataset.m; atkSave(); renderAttacks(); };
fEl('aTz').addEventListener('input', ()=>{ atk.tz=+fEl('aTz').value||0; atkSave(); renderRest(); });
fEl('aMap').onchange=()=>{ atk.map=fEl('aMap').checked?1:0; atkSave(); };
fEl('aML').onchange=()=>{ atk.ml=fEl('aML').value; atk.map=1; atkSave(); fEl('aMap').checked=true; };
fEl('aShow').onclick=()=>{ atk.map=1; atkSave(); setTab('map'); fitAtk(); };
for (const id of ['tTab','sTab']){
  const tb=fEl(id).tBodies[0];
  const upd=e=>{ const el=e.target, f=el.dataset.f; if (!f) return;
    if (f==='open'){ const a=atk.a[+el.dataset.ai], k=xyKey(a[0],a[1]); aOpen.has(k)?aOpen.delete(k):aOpen.add(k); renderAttacks(); return; }
    if (el.dataset.ti!=null){ const t=atk.t[+el.dataset.ti]; if (f==='kindt') t[2]=t[2]==='real'?'fake':'real'; else if (f==='del'){ const k='>'+xyKey(t[0],t[1]); atk.s=atk.s.filter(s=>!s.k.endsWith(k)); atk.t.splice(+el.dataset.ti,1); } }
    else if (el.dataset.ai!=null){ const a=atk.a[+el.dataset.ai]; if (f==='del'){ const k=xyKey(a[0],a[1])+'>'; atk.s=atk.s.filter(s=>!s.k.startsWith(k)); atk.a.splice(+el.dataset.ai,1); }
      else a[+f] = el.type==='checkbox' ? (el.checked?1:0) : +el.value; }
    atkSave(); renderAttacks(); };
  tb.addEventListener('change', upd); tb.addEventListener('click', e=>{ const b=e.target.closest('button'); if (b && ['del','open','kindt'].includes(b.dataset.f)) upd({target:b}); });
}
fEl('aSched').tBodies[0].addEventListener('click', e=>{ const el=e.target.closest('button'); if (!el || el.dataset.f!=='del' || !atk.s[+el.dataset.si]) return;
  atk.s.splice(+el.dataset.si,1); atkSave(); renderAttacks(); });
// ---------- reminders: a browser notification some minutes before each send you tick ----------
// Personal, kept in this browser only (not in the plan link). Works while this page is open in a tab.
const REM_KEY=SK('remind');
let rem={on:[], lead:10, done:[]}; try{ rem=Object.assign(rem, JSON.parse(localStorage.getItem(REM_KEY)||'{}')); }catch(e){}
const remOn=new Set(rem.on), remDone=new Set();   // reminded in this page only: after a reload a send that is still due reminds again
const remId=r=>r.s.k+'@'+r.lid, remLead=()=>Math.max(1, Math.min(120, +rem.lead||10));
const canNotify=()=>'Notification' in window;
function remSave(){ rem.on=[...remOn]; delete rem.done; try{ localStorage.setItem(REM_KEY, JSON.stringify(rem)); }catch(e){} }
function remNextTxt(rows){ const now=Date.now(), lead=remLead()*60000;
  const mine=(rows||attackRows()).filter(r=>r.send!=null && remOn.has(remId(r)) && r.send>now);
  if (!mine.length) return remOn.size?'<span class="warn">no ticked send ahead</span>':'';
  const r=mine[0], at=r.send-lead;
  return at<=now ? `<b class="warn">🔔 reminding now: send at ${srvFmt(r.send,true).slice(11)}</b>` : `<b>next reminder ${srvFmt(at,true).slice(11)}</b> <span class="tr">in ${hms((at-now)/1000)} · for the send at ${srvFmt(r.send,true).slice(11)}</span>`; }
function renderRem(rows){
  const n=rows.filter(r=>remOn.has(remId(r))).length, perm=canNotify()?Notification.permission:'none', players=[...new Set(rows.map(r=>r.A.player))].sort();
  if (!rows.length){ fEl('aRem').innerHTML=''; return; }
  const state = perm==='granted' ? '<span class="ok">✓ notifications on</span>'
    : perm==='denied' ? '<span class="warn" title="Allow notifications for this site in the browser\'s site settings (the icon left of the address)">⚠ notifications blocked in this browser</span>'
    : perm==='none' ? '<span class="warn">this browser has no notifications: an alert in the page is used</span>'
    : '<button data-f="perm" class="primary">Turn on notifications</button>';
  fEl('aRem').innerHTML=`<span>🔔 Remind me <input class="sm" type="number" min="1" max="120" data-f="lead" value="${remLead()}"> min before the sends I tick</span>${state}
    <span class="tr">${n?n+' ticked':'none ticked'} · keep this page open in a tab</span><span id="aRemNext">${remNextTxt(rows)}</span>
    ${players.length>1?`<select data-f="pl"><option value="">tick all of a player…</option>${players.map(p=>`<option value="${esc(p)}">${esc(p)} (${rows.filter(r=>r.A.player===p).length})</option>`).join('')}</select>`:''}
    <button data-f="test" class="ghost" title="Show a test reminder now: banner, sound and system notification">Test</button><div class="pmsg" id="aRemOut" hidden style="flex-basis:100%;margin:2px 0 0"></div>`;
}
fEl('aRem').addEventListener('click', async e=>{ const b=e.target.closest('button'); if (!b) return;
  if (b.dataset.f==='perm'){ try{ await Notification.requestPermission(); }catch(_){} renderSchedule(); }
  else if (b.dataset.f==='test'){ const out=fEl('aRemOut'); out.hidden=false; out.textContent='Sending a test…';
    remShow('Test reminder', 'You get a reminder like this '+remLead()+' min before each send you tick.', 'test', t=>{ out.textContent=t; }); } });
fEl('aRem').addEventListener('change', e=>{ const el=e.target;
  if (el.dataset.f==='lead'){ rem.lead=Math.max(1, Math.min(120, +el.value||10)); remSave(); remCheck(); renderSchedule(); }
  else if (el.dataset.f==='pl' && el.value){ attackRows().filter(r=>r.A.player===el.value).forEach(r=>remOn.add(remId(r))); remSave(); remAsk(); renderSchedule(); } });
fEl('aSched').addEventListener('change', e=>{ const el=e.target;
  if (el.dataset.f==='rem'){ el.checked?remOn.add(el.dataset.id):remOn.delete(el.dataset.id); }
  else if (el.dataset.f==='remall'){ attackRows().forEach(r=>el.checked?remOn.add(remId(r)):remOn.delete(remId(r))); }
  else return;
  remSave(); if (el.checked) remAsk(); renderSchedule(); });
function remAsk(){ if (canNotify() && Notification.permission==='default') Notification.requestPermission().then(()=>renderSchedule()).catch(()=>{}); }
// Every reminder shows a banner in the page with a short sound, and also a system notification when allowed.
// The operating system can still hide the notification (Mac: System Settings → Notifications → the browser; Focus / Do Not Disturb), so the banner is the safe part.
function remBeep(){ try{ const C=new (window.AudioContext||window.webkitAudioContext)(), t=C.currentTime;
  [0,.25,.5].forEach(d=>{ const o=C.createOscillator(), g=C.createGain(); o.frequency.value=880; g.gain.setValueAtTime(.0001,t+d); g.gain.exponentialRampToValueAtTime(.25,t+d+.02); g.gain.exponentialRampToValueAtTime(.0001,t+d+.2); o.connect(g).connect(C.destination); o.start(t+d); o.stop(t+d+.22); });
  setTimeout(()=>C.close(),1500); }catch(_){} }
function remBanner(title, body){ let box=document.getElementById('remToast'); if (!box){ box=document.createElement('div'); box.id='remToast'; document.body.appendChild(box); }
  const d=document.createElement('div'); d.className='rtoast'; d.innerHTML=`<b>🔔 ${esc(title)}</b><button class="x" title="Close">✕</button><div>${esc(body).replace(/\n/g,'<br>')}</div>`;
  d.querySelector('button').onclick=()=>d.remove(); d.onclick=e=>{ if (e.target.tagName!=='BUTTON' && curTab!=='attacks') setTab('attacks'); }; box.appendChild(d); }
function remShow(title, body, tag, report){
  remBanner(title, body); remBeep();
  const say=t=>{ if (report) report(t); };
  if (!canNotify()){ say('This browser has no system notifications; the banner and sound are used.'); return; }
  if (Notification.permission!=='granted'){ say('System notifications are not allowed for this site ('+Notification.permission+'); the banner and sound are used.'); return; }
  let shown=false;
  try{ const n=new Notification(title, {body, tag:tag+'-'+Date.now(), requireInteraction:true});
    n.onshow=()=>{ shown=true; say('The browser sent the system notification. If you did not see it, the operating system hid it: on a Mac open System Settings → Notifications → your browser → Allow notifications (alert style "Persistent" keeps it on screen), and turn off Focus / Do Not Disturb.'); };
    n.onerror=()=>say('The browser refused the system notification; the banner and sound still work.');
    n.onclick=()=>{ window.focus(); if (curTab!=='attacks') setTab('attacks'); n.close(); };
    setTimeout(()=>{ if (!shown) say('No confirmation from the browser that the system notification was shown. Check the browser\'s and the operating system\'s notification settings; the banner and sound still work.'); }, 2500);
  }catch(err){ say('System notifications are not available here ('+(err&&err.message||err)+'), for example on Android. The banner and sound are used.'); }
}
let remTitle='';
function remCheck(){
  if (!remOn.size) return; const now=Date.now(), lead=remLead()*60000, due=[];
  for (const r of attackRows()){ if (r.send==null || !remOn.has(remId(r))) continue; const key=remId(r)+'#'+r.send;
    if (remDone.has(key) || now<r.send-lead || now>=r.send) continue; remDone.add(key); due.push(r); }
  if (!due.length) return; remSave();
  for (const r of due){ const m=Math.max(0, Math.round((r.send-now)/60000));
    remShow(`${isDef()?'Support':r.kind.toUpperCase()} send in ${m} min · ${srvFmt(r.send,true).slice(11)}`,
      `From ${r.A.name} (${r.a[0]}|${r.a[1]}) to ${r.T.name} (${r.t[0]}|${r.t[1]})\n${unitTxt(r.a)} · travel ${hms(r.tr)} · lands ${srvFmt(r.land,true).slice(11)}${r.A.player?' · '+r.A.player:''}`, remId(r)); }
  if (!remTitle){ remTitle=document.title; document.title='🔔 Send soon · '+remTitle; setTimeout(()=>{ document.title=remTitle; remTitle=''; }, 60000); }
}
setInterval(remCheck, 2000); remCheck();
// lines on the Map tab: sender → target, coloured by the send's kind (optionally one landing only)
function drawAtkLines(){
  if (!atk.map || !atk.s.length) return;
  const P=(x,y)=>[ox+(x-MIN+.5)*scale, oy+(200-y+.5)*scale], D=isDef(), list=atk.s.filter(s=>!atk.ml||s.l===atk.ml), tk=new Map();
  ctx.save(); ctx.lineCap='round';
  for (const s of list){ const a=findA(s.k), t=findT(s.k); if (!a||!t) continue;
    const kind=D?'support':s.c, tkey=xyKey(t[0],t[1]); if (tk.get(tkey)!=='real' && tk.get(tkey)!=='support') tk.set(tkey,kind);
    const [x1,y1]=P(a[0],a[1]), [x2,y2]=P(t[0],t[1]), col=KIND_COL[kind]||'#fff';
    const ang=Math.atan2(y2-y1,x2-x1), hl=Math.max(7,Math.min(14,scale*1.2)), r=Math.max(3,scale*.6);
    const ex=x2-Math.cos(ang)*r, ey=y2-Math.sin(ang)*r;
    ctx.strokeStyle='rgba(0,0,0,.6)'; ctx.lineWidth=4; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(ex,ey); ctx.stroke();
    ctx.strokeStyle=col; ctx.lineWidth=2; ctx.setLineDash(kind==='fake'?[6,4]:[]); ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(ex,ey); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle=col; ctx.beginPath(); ctx.moveTo(ex,ey); ctx.lineTo(ex-hl*Math.cos(ang-.4),ey-hl*Math.sin(ang-.4)); ctx.lineTo(ex-hl*Math.cos(ang+.4),ey-hl*Math.sin(ang+.4)); ctx.closePath(); ctx.fill(); }
  for (const t of atk.t){ const [x,y]=P(t[0],t[1]); ctx.strokeStyle=KIND_COL[tk.get(xyKey(t[0],t[1]))]||'rgba(160,160,160,.8)'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(x,y,Math.max(5,scale*.9),0,Math.PI*2); ctx.stroke(); }
  ctx.restore();
}
function fitAtk(){
  const pts=[...atk.t, ...atk.a]; if (!pts.length) return;
  const xs=pts.map(p=>p[0]), ys=pts.map(p=>p[1]), x0=Math.min(...xs)-3, x1=Math.max(...xs)+3, y0=Math.min(...ys)-3, y1=Math.max(...ys)+3;
  scale=Math.max(1, Math.min(40, Math.min(main.clientWidth/(x1-x0+1), main.clientHeight/(y1-y0+1))));
  ox=main.clientWidth/2-((x0+x1)/2-MIN+.5)*scale; oy=main.clientHeight/2-(200-(y0+y1)/2+.5)*scale; draw();
}
let atkPaintT=0; function paintAtkLater(){ clearTimeout(atkPaintT); atkPaintT=setTimeout(()=>{ if (curTab==='map') draw(); },50); }
setInterval(()=>{ if (curTab!=='attacks') return; const now=Date.now();
  document.querySelectorAll('#aSched .cd').forEach(el=>{ const s=+el.dataset.send; if (s) el.textContent = s<now?'missed':'in '+hms((s-now)/1000); });
  renderSum(); tickLands(); const nx=document.getElementById('aRemNext'); if (nx) nx.innerHTML=remNextTxt(); }, 1000);

// ---------- trade routes: pasted from the game's Marketplace → Trade routes page; kept in this browser only ----------
// trd.v: source village "x|y" → {name, at, routes:[{to:"x|y"|null, name, travel:sec, rows:[[wood,clay,iron,crop,startMinute,merchants]]}]}
// Each row runs once a day at its start time (server time); merchants travel there and back in 2 × travel time.
const TR_KEY=SK('trade'), RES=[['Wood','#a8743f'],['Clay','#d9773b'],['Iron','#9aa4ad'],['Crop','#e2c044']];
let trd={v:{}, tz:0, map:1}; try{ trd=Object.assign(trd, JSON.parse(localStorage.getItem(TR_KEY)||'{}')); }catch(e){}
let trSel='', trOpen=new Set();   // village key the routes list is narrowed to
function trSave(){ try{ localStorage.setItem(TR_KEY, JSON.stringify(trd)); }catch(e){ fEl('trMsg').className='pmsg err'; fEl('trMsg').textContent='Could not save in this browser (storage full?)'; } }
function trParse(text){
  const L=text.replace(/[‎‏‪-‮⁦-⁩]/g,'').replace(/−/g,'-').split(/\r?\n/).map(s=>s.trim());
  const own={}; let src='', tz=null, m;
  L.forEach((s,i)=>{
    if ((m=s.match(/^\((-?\d+)\s*\|\s*(-?\d+)\)$/)) && i && L[i-1]) own[L[i-1]]=xyKey(+m[1],+m[2]);
    if (/^Population:/.test(s) && i) src=L[i-1];
    if ((m=s.match(/^Server time:.*\(UTC\s*([+-]\s*\d+)?/))) tz=+(m[1]||'0').replace(/\s/g,''); });
  const routes=[]; let cur=null, nums=[], wantN=false;
  for (const s of L){
    if ((m=s.match(/^To:\s*(.+)$/))){ cur={name:m[1].trim(), to:null, travel:0, rows:[]}; routes.push(cur); nums=[]; wantN=false; continue; }
    if (!cur) continue;
    if ((m=s.match(/^Travel time:\s*(\d+):(\d{2}):(\d{2})/))){ cur.travel=+m[1]*3600 + +m[2]*60 + +m[3]; continue; }
    if (/^(Add route|No trade route selected|Activate all|Create new trade route)/.test(s)){ cur=null; continue; }
    if ((m=s.match(/^(\d{1,2}):(\d{2})$/))){ if (nums.length>=4){ cur.rows.push([...nums.slice(-4), +m[1]*60 + +m[2], 0]); wantN=true; } nums=[]; continue; }
    if (/^\d[\d,.\s]*$/.test(s)){ const n=+s.replace(/[,.\s]/g,''); if (wantN){ cur.rows[cur.rows.length-1][5]=n; wantN=false; } else nums.push(n); }
  }
  return {own, src, tz, routes:routes.filter(r=>r.rows.length)};
}
let trXY=null;   // "x|y" → map village
const trVil=k=>{ if (!trXY){ trXY=new Map(); for (const v of V) trXY.set(xyKey(v[0],v[1]), v); } return trXY.get(k); };
function trRead(){
  const msg=fEl('trMsg'), res=trParse(fEl('trText').value);
  if (!res.routes.length){ msg.className='pmsg err'; msg.textContent='No trade routes found. Open Marketplace → Trade routes in the game, press ⌘A / Ctrl+A, copy and paste the whole page.'; return false; }
  const sk=res.own[res.src];
  if (!sk){ msg.className='pmsg err'; msg.textContent="Couldn't tell which village these routes are from. Copy the whole page, including the village list on the right (⌘A / Ctrl+A)."; return false; }
  const me=trVil(sk), lost=[];
  for (const r of res.routes){
    r.to=res.own[r.name]||null;
    if (!r.to){ const c=V.filter(v=>v[4]===r.name), mine=me?c.filter(v=>v[5]===me[5]):[]; const v=(mine.length===1?mine:c.length===1?c:[])[0]; if (v) r.to=xyKey(v[0],v[1]); else lost.push(r.name); } }
  if (res.tz!=null) trd.tz=res.tz;
  const first=!Object.keys(trd.v).length;
  const was=new Set(); for (const r of (trd.v[sk]||{routes:[]}).routes) for (const row of r.rows) if (row[6]) was.add(r.name+'@'+row[4]);   // keep what was switched off
  for (const r of res.routes) for (const row of r.rows) if (was.has(r.name+'@'+row[4])) row[6]=1;
  trd.v[sk]={name:res.src, at:Date.now(), routes:res.routes}; if (first) trd.map=1; trSave();
  const n=res.routes.reduce((s,r)=>s+r.rows.length,0);
  msg.className=lost.length?'pmsg warn':'pmsg ok';
  msg.textContent=`${res.src} (${sk}): read ${res.routes.length} route${res.routes.length>1?'s':''} with ${n} deliveries a day.`+(lost.length?` Not found on the map: ${lost.join(', ')} (no line drawn for ${lost.length>1?'them':'it'}).`:'');
  renderTrade(); return true;
}
fEl('trRead').onclick=()=>{ if (trRead()) fEl('trText').value=''; };
fEl('trText').addEventListener('paste',()=>setTimeout(()=>{ if (trRead()) fEl('trText').value=''; },0));
fEl('trClear').onclick=()=>{ if (!confirm('Forget all pasted trade routes in this browser?')) return; trd.v={}; trSel=''; trSave(); fEl('trMsg').textContent=''; renderTrade(); };
function trSetMap(on){ trd.map=on?1:0; trSave(); fEl('trMap').checked=fEl('optTrade').checked=!!on; if (curTab==='map') draw(); }
fEl('trPer').querySelectorAll('button').forEach(b=>b.onclick=()=>{ trd.per=b.dataset.p; trSave(); renderTrade(); });
fEl('trMap').onchange=()=>trSetMap(fEl('trMap').checked);
fEl('optTrade').onchange=()=>trSetMap(fEl('optTrade').checked);
fEl('optTrade').checked=!!trd.map;
fEl('trShow').onclick=()=>{ trSetMap(1); setTab('map'); fitTrade(); };
function fitTrade(){
  const pts=[]; for (const sk in trd.v){ pts.push(sk); for (const r of trd.v[sk].routes) if (r.to) pts.push(r.to); }
  if (!pts.length) return; const P=pts.map(k=>k.split('|').map(Number)), xs=P.map(p=>p[0]), ys=P.map(p=>p[1]);
  const x0=Math.min(...xs)-4, x1=Math.max(...xs)+4, y0=Math.min(...ys)-4, y1=Math.max(...ys)+4;
  scale=Math.max(1, Math.min(40, Math.min(main.clientWidth/(x1-x0+1), main.clientHeight/(y1-y0+1))));
  ox=main.clientWidth/2-((x0+x1)/2-MIN+.5)*scale; oy=main.clientHeight/2-(200-(y0+y1)/2+.5)*scale; draw();
}
// times: start minutes are server time; trd.tz is the server's UTC offset (read from the pasted page)
const trTz=()=>(+trd.tz||0)*36e5;
const trDay=now=>Math.floor((now+trTz())/864e5)*864e5-trTz();   // this server day's midnight, as a timestamp
const trClock=ms=>{ const d=new Date(ms+trTz()); return pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())+':'+pad(d.getUTCSeconds()); };
const trLocal=ms=>new Date(ms).toLocaleTimeString('en-GB');
const trHM=min=>pad(Math.floor(min/60))+':'+pad(min%60);
function trTrips(now){   // every delivery on the road now: out = loaded on the way there, else returning empty
  const out=[], d0=trDay(now);
  for (const sk in trd.v) for (const r of trd.v[sk].routes){ const T=r.travel*1000; if (!T) continue;
    for (const row of r.rows.filter(trAct)) for (const d of [-1,0]){ const dep=d0+d*864e5+row[4]*6e4, t=now-dep;
      if (t>=0 && t<2*T) out.push({sk, r, row, dep, T, out:t<T, f:t<T ? t/T : (t-T)/T}); } }
  return out;
}
function trNext(r, now){ let best=Infinity; const d0=trDay(now);   // the next arrival of loaded merchants on a route
  for (const row of r.rows.filter(trAct)) for (const d of [-1,0,1]){ const a=d0+d*864e5+row[4]*6e4+r.travel*1000; if (a>now && a<best) best=a; }
  return best===Infinity?null:best; }
const trAct=row=>!row[6];   // row[6]=1: switched off by hand on this page
const trSum4=rows=>rows.reduce((a,row)=>{ for (let k=0;k<4;k++) a[k]+=row[k]; return a; },[0,0,0,0]);
function trTimes(mins){   // 24 starts an hour apart → "every hour", else the list with hourly runs joined
  mins=[...mins].sort((a,b)=>a-b);
  if (mins.length===24 && mins.every((m,i)=>m===mins[0]+i*60)) return mins[0]?`every hour at :${pad(mins[0])}`:'every hour';
  const out=[]; for (let i=0;i<mins.length;){ let j=i; while (j+1<mins.length && mins[j+1]===mins[j]+60) j++;
    out.push(j-i>=2 ? `${trHM(mins[i])}–${trHM(mins[j])} hourly` : mins.slice(i,j+1).map(trHM).join(', ')); i=j+1; }
  return out.join(', ');
}
const trName=k=>{ for (const sk in trd.v) if (sk===k) return trd.v[sk].name; for (const sk in trd.v) for (const r of trd.v[sk].routes) if (r.to===k) return r.name; const v=trVil(k); return v?v[4]:k; };
const trResCells=(a,cls='')=>a.map((n,k)=>`<td class="num${n?'':' z'}${cls}">${n?fmt(Math.round(n)):'–'}</td>`).join('')+`<td class="num tot${cls}">${fmt(Math.round(a[0]+a[1]+a[2]+a[3]))}</td>`;
const trResHead=()=>RES.map(([n,c])=>`<th class="num"><span class="rd" style="background:${c}"></span>${n}</th>`).join('')+'<th class="num">Total</th>';
function renderTrade(){
  fEl('trMap').checked=fEl('optTrade').checked=!!trd.map;
  const srcs=Object.keys(trd.v), now=Date.now();
  fEl('trVilBox').hidden=!srcs.length;
  if (!srcs.length){ fEl('trSum').innerHTML=''; fEl('trRoutes').innerHTML='<div class="empty">No trade routes yet. Paste a village\'s Trade routes page above.</div>'; return; }
  if (trSel && !srcs.includes(trSel) && !srcs.some(sk=>trd.v[sk].routes.some(r=>(r.to||'?'+r.name)===trSel))) trSel='';
  // per village and hour: what arrives and what leaves (a day's deliveries / 24)
  const day=trd.per==='d', F=day?1:1/24, PER=day?'per day':'per hour';   // a day's deliveries, or / 24 for an hour
  fEl('trPer').querySelectorAll('button').forEach(b=>b.classList.toggle('on', b.dataset.p===(day?'d':'h'))); fEl('trVilH').textContent=`Resources ${PER}, by village`;
  const vil=new Map(), V4=k=>{ if (!vil.has(k)) vil.set(k,{in:[0,0,0,0], out:[0,0,0,0], nIn:0, nOut:0}); return vil.get(k); };
  let trips=0, merch=0; const all=[0,0,0,0];
  for (const sk of srcs) for (const r of trd.v[sk].routes){ const on=r.rows.filter(trAct); if (!on.length) continue; const s=trSum4(on), tk=r.to||'?'+r.name;
    const a=V4(sk), b=V4(tk); for (let k=0;k<4;k++){ a.out[k]+=s[k]*F; b.in[k]+=s[k]*F; all[k]+=s[k]*F; } a.nOut++; b.nIn++; trips+=on.length; }
  const road=trTrips(now); for (const t of road) merch+=t.row[5];
  const st=(l,v,sub='',cls='')=>`<div class="st${cls?' '+cls:''}"><span>${l}</span><b>${v}</b>${sub?`<small>${sub}</small>`:''}</div>`;
  fEl('trSum').innerHTML=st('Active routes', srcs.reduce((s,sk)=>s+trd.v[sk].routes.filter(r=>r.rows.some(trAct)).length,0), `from ${srcs.length} village${srcs.length>1?'s':''}`)+st('Deliveries a day', fmt(trips))
    +st('Shipped '+PER, fmt(Math.round(all[0]+all[1]+all[2]+all[3])), RES.map(([n],k)=>all[k]?`${n.toLowerCase()} ${fmt(Math.round(all[k]))}`:'').filter(Boolean).join(' · '),'hot')
    +st('Merchants on the road', fmt(merch), `${road.filter(t=>t.out).length} loaded · ${road.filter(t=>!t.out).length} returning`)
    +st('Server time', `<span class="trClk">${trClock(now)}</span>`, `UTC${trd.tz>=0?'+':''}${+trd.tz||0}`);
  const keys=[...vil.keys()].sort((a,b)=>{ const A=vil.get(a), B=vil.get(b), s=x=>x[0]+x[1]+x[2]+x[3]; return s(B.in)-s(A.in) || s(B.out)-s(A.out) || trName(a).localeCompare(trName(b)); });
  fEl('trVil').querySelector('thead').innerHTML=`<tr><th rowspan="2">Village</th><th rowspan="2">x|y</th><th colspan="5" class="grp">Arriving ${PER}</th><th colspan="5" class="grp">Leaving ${PER}</th><th rowspan="2" class="num" title="Arriving minus leaving, all resources">Net</th></tr><tr>${trResHead()}${trResHead()}</tr>`;
  fEl('trVil').querySelector('tbody').innerHTML=keys.map(k=>{ const o=vil.get(k), net=Math.round(o.in.reduce((a,b)=>a+b,0))-Math.round(o.out.reduce((a,b)=>a+b,0)), unk=k[0]==='?';
    return `<tr class="fr${trSel===k?' sel':''}" data-k="${esc(k)}" title="${o.nIn} route${o.nIn===1?'':'s'} in · ${o.nOut} out · click to show only these"><td>${esc(unk?k.slice(1):trName(k))}</td><td>${unk?'<span class="tag warn">not on map</span>':esc(k)}</td>${trResCells(o.in)}${trResCells(o.out)}<td class="num tot ${net>0?'up':net<0?'down':''}">${net>0?'+':''}${fmt(Math.round(net))}</td></tr>`; }).join('');
  fEl('trVil').querySelectorAll('tr.fr').forEach(tr=>tr.onclick=()=>{ trSel = trSel===tr.dataset.k ? '' : tr.dataset.k; renderTrade(); });
  // routes, one card per pasted village
  let html=trSel?`<div class="bar" style="justify-content:flex-start;gap:8px;margin:14px 0 0"><span class="note">Showing routes from or to <b>${esc(trSel[0]==='?'?trSel.slice(1):trName(trSel))}</b></span><button id="trAll" class="ghost">Show all</button></div>`:'';
  for (const sk of srcs){ const S=trd.v[sk], rs=S.routes.filter(r=>!trSel || trSel===sk || (r.to||'?'+r.name)===trSel); if (!rs.length) continue;
    html+=`<div class="pcard"><header><h3>${esc(S.name)} <span class="note">(${esc(sk)})</span></h3><span class="note">${S.routes.length} route${S.routes.length>1?'s':''} · pasted ${new Date(S.at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</span><button class="ghost sm" data-del="${esc(sk)}" style="margin-left:auto" title="Forget this village's routes">Remove</button></header>
      <div class="tw"><table class="ptab ftab rlist2"><thead><tr><th>To</th><th>Travel</th><th>Starts (server time)</th><th class="num">Merch.</th>${RES.map(([n,c])=>`<th class="num"><span class="rd" style="background:${c}"></span>${n}</th>`).join('')}<th class="num" title="${day?'Resources per day on this route, all active deliveries':'Resources per hour on this route: a day\'s deliveries / 24'}">${day?'Per day':'Per hour'}</th><th>Next arrival</th></tr></thead><tbody>`;
    for (const r of rs){ const ri=S.routes.indexOf(r), groups=new Map(), on=r.rows.filter(trAct);   // rows with the same load are shown together
      for (const row of r.rows){ const g=row.slice(0,4).concat(row[5]).join(','); if (!groups.has(g)) groups.set(g,[]); groups.get(g).push(row); }
      const nx=trNext(r,now), ph=trSum4(on).reduce((a,b)=>a+b,0)*F, n=groups.size; let first=true;
      for (const [g,rows] of groups){ const R=rows[0], ga=rows.filter(trAct), id=sk+'#'+ri+'#'+g, open=trOpen.has(id), span=n+[...groups.keys()].filter(k=>trOpen.has(sk+'#'+ri+'#'+k)).length;
        html+=`<tr class="${ga.length?'':'off'}">${first?`<td class="to${on.length?'':' off'}" rowspan="${span}"><input type="checkbox" class="rt" data-sk="${esc(sk)}" data-ri="${ri}"${on.length?' checked':''}${on.length&&on.length<r.rows.length?' data-mixed="1"':''} title="Route active: untick to leave it out of the totals and the map">${esc(r.name)} ${r.to?`<span class="note">(${esc(r.to)})</span>`:'<span class="tag warn">not on map</span>'}</td><td rowspan="${span}">${hms(r.travel)}</td>`:''}`
          +`<td class="g">${n>1?`<input type="checkbox" class="rt" data-sk="${esc(sk)}" data-ri="${ri}" data-g="${g}"${ga.length?' checked':''}${ga.length&&ga.length<rows.length?' data-mixed="1"':''} title="These start times active">`:''}${ga.length?trTimes(ga.map(x=>x[4])):'off'} <span class="note">· ${ga.length}×/day${ga.length<rows.length&&ga.length?` · ${rows.length-ga.length} off`:''}</span><button class="ghost hbtn" data-open="${esc(id)}" title="Switch single start times on or off">${open?'hide':'times'} ▾</button></td><td class="num">${R[5]||'?'}</td>${R.slice(0,4).map(v=>`<td class="num${v?'':' z'}">${v?fmt(v):'–'}</td>`).join('')}`
          +(first?`<td class="num tot" rowspan="${span}">${fmt(Math.round(ph))}</td><td rowspan="${span}">${nx?`${trClock(nx)} <span class="note cd" data-t="${nx}">in ${hms((nx-now)/1000)}</span>`:'–'}</td>`:'')+'</tr>';
        if (open) html+=`<tr><td colspan="6"><div class="hcs">${[...rows].sort((a,b)=>a[4]-b[4]).map(x=>`<button class="hc${trAct(x)?'':' off'}" data-sk="${esc(sk)}" data-ri="${ri}" data-m="${x[4]}" data-g="${g}" title="${trAct(x)?'Active: click to switch off':'Off: click to switch on'}">${trHM(x[4])}</button>`).join('')}</div></td></tr>`;
        first=false; } }
    html+='</tbody></table></div></div>'; }
  fEl('trRoutes').innerHTML=html;
  const rowsOf=el=>{ const r=trd.v[el.dataset.sk].routes[+el.dataset.ri], g=el.dataset.g; return g==null ? r.rows : r.rows.filter(x=>x.slice(0,4).concat(x[5]).join(',')===g); };
  fEl('trRoutes').querySelectorAll('input.rt').forEach(cb=>{ if (cb.dataset.mixed) cb.indeterminate=true;
    cb.onchange=()=>{ for (const x of rowsOf(cb)){ if (cb.checked) x.length=Math.min(x.length,6); else x[6]=1; } trSave(); renderTrade(); }; });
  fEl('trRoutes').querySelectorAll('button.hc').forEach(b=>b.onclick=()=>{ const x=rowsOf(b).find(x=>x[4]===+b.dataset.m); if (!x) return; if (x[6]) x.length=6; else x[6]=1; trSave(); renderTrade(); });
  fEl('trRoutes').querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{ const k=b.dataset.open; trOpen.has(k)?trOpen.delete(k):trOpen.add(k); renderTrade(); });
  fEl('trRoutes').querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{ const k=b.dataset.del; if (!confirm(`Forget the trade routes of ${trd.v[k].name}?`)) return; delete trd.v[k]; trSave(); renderTrade(); });
  const all2=document.getElementById('trAll'); if (all2) all2.onclick=()=>{ trSel=''; renderTrade(); };
}
setInterval(()=>{ if (curTab==='trade' && Object.keys(trd.v).length){ const now=Date.now();
  document.querySelectorAll('#trade .trClk').forEach(el=>el.textContent=trClock(now));
  let stale=false; document.querySelectorAll('#trRoutes .cd').forEach(el=>{ const t=+el.dataset.t; if (t<=now) stale=true; else el.textContent='in '+hms((t-now)/1000); });
  if (stale) renderTrade(); }
  else if (curTab==='map' && trd.map && Object.keys(trd.v).length && !drag) draw(); }, 2000);
// on the Map tab: a line per route (offset to its right, so routes both ways stay apart) and a marker per group of merchants
let trHits=[];
function drawTrade(){
  trHits=[]; if (!trd.map) return; const srcs=Object.keys(trd.v); if (!srcs.length) return;
  const P=k=>{ const [x,y]=k.split('|').map(Number); return [ox+(x-MIN+.5)*scale, oy+(200-y+.5)*scale]; };
  const off=Math.max(2, Math.min(6, scale*.35)), seg={};
  ctx.save(); ctx.lineCap='round';
  for (const sk of srcs) for (const r of trd.v[sk].routes){ if (!r.to || r.to===sk || !r.rows.some(trAct)) continue;
    const [a,b]=P(sk), [c,d]=P(r.to), L=Math.hypot(c-a,d-b)||1, nx=-(d-b)/L*off, ny=(c-a)/L*off;
    const x1=a+nx, y1=b+ny, x2=c+nx, y2=d+ny, ang=Math.atan2(y2-y1,x2-x1), rr=Math.max(4,scale*.7), hl=Math.max(6,Math.min(11,scale));
    const ex=x2-Math.cos(ang)*rr, ey=y2-Math.sin(ang)*rr; seg[sk+'>'+r.to]=[x1,y1,x2,y2];
    ctx.strokeStyle='rgba(0,0,0,.55)'; ctx.lineWidth=3.5; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(ex,ey); ctx.stroke();
    ctx.strokeStyle='rgba(95,205,210,.9)'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(ex,ey); ctx.stroke();
    ctx.fillStyle='rgba(95,205,210,.95)'; ctx.beginPath(); ctx.moveTo(ex,ey); ctx.lineTo(ex-hl*Math.cos(ang-.45),ey-hl*Math.sin(ang-.45)); ctx.lineTo(ex-hl*Math.cos(ang+.45),ey-hl*Math.sin(ang+.45)); ctx.closePath(); ctx.fill(); }
  const ends=new Set(); for (const sk of srcs) for (const r of trd.v[sk].routes) if (r.to && r.rows.some(trAct)){ ends.add(sk); ends.add(r.to); }
  for (const k of ends){ const [x,y]=P(k), rr=Math.max(5, scale*.75);   // a ring on every village a route starts or ends at
    ctx.strokeStyle='rgba(0,0,0,.6)'; ctx.lineWidth=4; ctx.beginPath(); ctx.arc(x,y,rr,0,Math.PI*2); ctx.stroke();
    ctx.strokeStyle='rgba(95,205,210,.95)'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(x,y,rr,0,Math.PI*2); ctx.stroke(); }
  const R=Math.max(5, Math.min(12, scale*.45));
  for (const t of trTrips(Date.now())){ const s=seg[t.sk+'>'+t.r.to]; if (!s) continue;
    const f=t.out?t.f:1-t.f, x=s[0]+(s[2]-s[0])*f, y=s[1]+(s[3]-s[1])*f;
    if (t.out){ const tot=t.row[0]+t.row[1]+t.row[2]+t.row[3]||1; let a0=-Math.PI/2;   // a small pie of what it carries
      for (let k=0;k<4;k++){ if (!t.row[k]) continue; const a1=a0+t.row[k]/tot*Math.PI*2; ctx.fillStyle=RES[k][1]; ctx.beginPath(); ctx.moveTo(x,y); ctx.arc(x,y,R,a0,a1); ctx.closePath(); ctx.fill(); a0=a1; }
      ctx.strokeStyle='rgba(0,0,0,.85)'; ctx.lineWidth=1.2; ctx.beginPath(); ctx.arc(x,y,R,0,Math.PI*2); ctx.stroke(); }
    else { ctx.fillStyle='rgba(0,0,0,.45)'; ctx.beginPath(); ctx.arc(x,y,R*.7,0,Math.PI*2); ctx.fill(); ctx.strokeStyle='rgba(0,0,0,.8)'; ctx.lineWidth=4; ctx.stroke(); ctx.strokeStyle='#fff'; ctx.lineWidth=2; ctx.stroke(); }
    trHits.push({x, y, r:t.out?R:R*.7, t}); }
  ctx.restore();
}
function trHitHtml(mx,my){
  if (!trHits.length) return ''; const now=Date.now();
  const hits=trHits.filter(h=>Math.hypot(h.x-mx,h.y-my)<=h.r+3); if (!hits.length) return '';
  return hits.slice(0,4).map(({t})=>{ const S=trd.v[t.sk], load=t.row.slice(0,4).map((n,k)=>n?`${fmt(n)} ${RES[k][0].toLowerCase()}`:'').filter(Boolean).join(', ')||'nothing';
    if (t.out){ const a=t.dep+t.T; return `<b>Merchants → ${esc(t.r.name)}</b>\nfrom ${esc(S.name)} (${esc(t.sk)})\n${t.row[5]||'?'} merchants carrying ${load}\nleft ${trClock(t.dep)} · arrives <b>${trClock(a)}</b> server time (in ${hms((a-now)/1000)})\nyour time ${trLocal(a)}`; }
    const b=t.dep+2*t.T; return `<b>Merchants returning → ${esc(S.name)}</b>\ndelivered ${load} to ${esc(t.r.name)} at ${trClock(t.dep+t.T)}\n${t.row[5]||'?'} merchants, empty · back <b>${trClock(b)}</b> server time (in ${hms((b-now)/1000)})`; }).join('\n\n')
    +(hits.length>4?`\n\n+${hits.length-4} more here`:'');
}

// ---------- village builder: a build order per tribe, field layout and village role ----------
// Levels are tracked per village in this browser (localStorage); a step is done when the levels reach it.
// Building data follows Travian: Legends (prerequisites and max levels). The order is a planning guide, not a simulation.
const BLD_KEY=SK('builder');
const FT=[['wood','Woodcutters','woodcutter'],['clay','Clay Pits','clay pit'],['iron','Iron Mines','iron mine'],['crop','Croplands','cropland']];
const LAYOUTS=['4-4-4-6','3-4-5-6','3-5-4-6','4-3-5-6','4-5-3-6','5-3-4-6','5-4-3-6','4-4-3-7','4-3-4-7','3-4-4-7','3-3-3-9','1-1-1-15'];
const WALLS={1:'City Wall',2:'Earth Wall',3:'Palisade',6:'Stone Wall',7:'Makeshift Wall',8:'Defensive Wall'};
// id: [name, max level, prerequisites {id: level}; 'f:crop' = one cropland at that level]
const BLD={
  mb:['Main Building',20,{}], rp:['Rally Point',20,{}], wh:['Warehouse',20,{mb:1}], gr:['Granary',20,{mb:1}], cr:['Cranny',10,{}],
  wall:['Wall',20,{}], bar:['Barracks',20,{mb:3,rp:1}], mkt:['Marketplace',20,{mb:3,wh:1,gr:1}], emb:['Embassy',20,{mb:1}],
  aca:['Academy',20,{mb:3,bar:3}], smi:['Smithy',20,{mb:3,aca:1}], sta:['Stable',20,{smi:3,aca:5}], ws:['Workshop',20,{mb:5,aca:10}],
  res:['Residence',20,{mb:5}], pal:['Palace',20,{mb:5,emb:1}], cc:['Command Center',20,{mb:5}],
  th:['Town Hall',20,{mb:10,aca:10}], ts:['Tournament Square',20,{rp:15}], to:['Trade Office',20,{mkt:20,sta:10}], hm:["Hero's Mansion",20,{mb:3,rp:1}],
  gm:['Grain Mill',5,{'f:crop':5,mb:5}], bk:['Bakery',5,{'f:crop':10,mb:5,gm:5}], sm:['Sawmill',5,{'f:wood':10,mb:5}], by:['Brickyard',5,{'f:clay':10,mb:5}], fo:['Iron Foundry',5,{'f:iron':10,mb:5}],
  hos:['Hospital',20,{mb:10,aca:15}], sl:["Stonemason's Lodge",20,{mb:5,pal:3}],
  trap:['Trapper',20,{rp:1}], hdt:['Horse Drinking Trough',20,{rp:10,sta:20}], brew:['Brewery',20,{rp:10,gr:20}], ww:['Waterworks',20,{hm:10}],
};
const bName=(id,tribe)=>id==='wall'?(WALLS[tribe]||'Wall'):BLD[id][0];
const NOTE={cr:'hides resources from raids while you are small', rp:'needed for barracks', res:'residence 10 gives 2 settler slots for a new village',
  pal:'palace 10 / 15 / 20 for settler slots', cc:'Huns: command center replaces the residence', mkt:'send and trade resources', ts:'faster troops beyond 20 fields',
  ws:'rams and catapults', to:'merchants carry more', hos:'heals part of the troops lost in battle', sl:'capital only: buildings harder to destroy',
  bar:'infantry', sta:'cavalry', smi:'weapon and armour upgrades for the units you train', aca:'research units', emb:'culture points; joins an alliance', wall:'defence bonus for the troops in the village', th:'celebrations for culture points', hdt:'Romans: less crop upkeep for cavalry', trap:'Gauls: catches attackers',
  ww:'Egyptians: stronger oasis bonuses', brew:'Teutons (capital): stronger attacks', gm:'+5% crop per level', bk:'+5% crop per level', sm:'+5% wood per level', by:'+5% clay per level', fo:'+5% iron per level'};
const ROLES={off:'Offence', def:'Defence', sup:'Support / economy'};
// Orders follow Travian's own guides (support.travian.com, Game Guides):
//  - every village starts with "Developing resource villages": main building 10, all fields 2, rally point, one cropland 5, storage, marketplace,
//    residence 1 against conquest, main building 14–15
//  - economy before army: all fields 8, one of each 10 with the resource buildings to 3, all fields 9, all 10 with the resource buildings to 5;
//    15-croppers build only the grain mill and bakery
//  - offence ("Operational hammer"): barracks, stable and workshop running non-stop, smithy, tournament square, hospital; no great barracks/stable
//  - defence ("Defensive play"): infantry bulk, about 1 stable per 3–4 barracks (Romans none), tournament square ~15, hospital, high wall
//  - support / economy: storage, marketplace 20, trade office, academy, town hall for celebrations, cheap culture-point buildings
//  - capital: main building 20 first, fields above 10, stonemason's lodge, palace
function bldTemplate(role, tribe, cap, crop){
  const settle = tribe===7 && !cap ? 'cc' : cap ? 'pal' : 'res', c15 = crop>=15;
  const res3 = c15 ? [['gm',3]] : [['sm',3],['by',3],['fo',3],['gm',3]];
  const res5 = c15 ? [['gm',5],['bk',5]] : [['sm',5],['by',5],['fo',5],['gm',5],['bk',5]];
  // opening for every village
  const T=[ ['mb',3], ['f',1], ['mb',5], ['f',2], ['rp',1], ['f1',5,3], ['wh',3], ['gr',2], ['mb',10], ['mkt',1], [settle,1], ['wh',5], ['gr',3] ];
  if (cap) T.push(['mb',15], ['f',5], ['mb',20], ['wh',8], ['gr',8]);
  else T.push(['mb',14], ['wh',8], ['gr',5], ['f',5], ['mb',15]);
  const eco = [ ['f',8], ['f1',10], ...res3, ['wh',12], ['gr',10], ['f',9], ['f',10], ...res5 ];
  if (role==='off') T.push(
    ['bar',1], ['f',6], ['aca',5], ['smi',3], ['bar',5], ['f',7], ...(cap?[]:[['mb',20]]), ['sta',1],
    ...eco.slice(0,2), ['bar',10], ['aca',10], ['sta',10], ['ws',1], ...eco.slice(2),
    ['bar',15], ['sta',15], ['smi',10], ['ws',10], ['rp',10], ['ts',10], ['hos',5], ['wh',15], ['gr',15],
    ['bar',20], ['sta',20], ['ws',20], ['smi',20], ['ts',15], ['hos',10], ['rp',20], ['aca',20], [settle,10],
    ...(tribe===1?[['hdt',10]]:[]), ...(tribe===2&&cap?[['brew',10]]:[]),
    ['ts',20], ['wh',20], ['gr',20], ['hos',20], ['wall',10], ...(tribe===1?[['hdt',20]]:[]));
  else if (role==='def') T.push(
    ['bar',1], ['wall',3], ...(tribe===3?[['trap',3]]:[]), ['f',6], ['aca',5], ['smi',3], ['bar',5], ['f',7], ...(cap?[]:[['mb',20]]),
    ['wall',8], ...eco.slice(0,2), ['bar',10], ['smi',10], ...(tribe===3?[['trap',10]]:[]), ...eco.slice(2),
    ...(tribe===6?[['hm',10], ['ww',5]]:[]),
    ['bar',15], ['smi',15], ...(tribe===1?[]:[['sta',5]]), ['wall',15], ['wh',15], ['gr',15], ['rp',15], ['ts',10], ['hos',5],
    ['bar',20], ['smi',20], ...(tribe===1?[]:[['sta',10]]), ['ts',15], ['hos',10], ['wall',20], [settle,10],
    ...(tribe===6?[['ww',15]]:[]), ...(tribe===3?[['trap',20]]:[]), ['wh',20], ['gr',20], ['hos',15], ...(tribe===6?[['ww',20]]:[]));
  else T.push(
    ...eco.slice(0,2), ...res3, ['mkt',5], ['emb',1], ['f',9], ['wh',12], ['gr',12], ['f',10], ...res5, ...(cap?[]:[['mb',20]]),
    ['mkt',10], ['aca',10], ['th',1], ['rp',10], ['wall',5], ['bar',3], ['smi',3], ['sta',3], ['emb',5],
    ['th',10], ['to',5], ['mkt',15], ['wh',15], ['gr',15], [settle,10], ['aca',15], ['mkt',20], ['to',10], ['wall',10], ['emb',10],
    ...(tribe===6?[['hm',10], ['ww',10]]:[]), ['aca',20], ['th',15], ['to',15], ['wh',20], ['gr',20], ['th',20], ['to',20]);
  // capital: fields go past 10, buildings harder to destroy, palace for settlers / chiefs
  if (cap) T.push(['pal',10], ['sl',10], ['ft','crop',c15?13:12], ...(c15?[]:[['f',12]]), ['pal',15], ['ft','crop',c15?16:15], ['sl',20], ['pal',20], ...(c15?[]:[['f',15]]), ['ft','crop',c15?20:18]);
  return T;
}
const layoutCounts=l=>l.split('-').map(Number);
// expand the template into single steps; prerequisites are put in front of what needs them
function bldPlan(v){
  const cnt=layoutCounts(v.layout), crop=cnt[3], order=crop>=9?[3,0,1,2]:[0,1,2,3], tribe=+v.tribe, fmax=v.cap?20:10;
  const sim={f:cnt.map(n=>n?0:99), hi:cnt.map(n=>n?0:99), b:{mb:1}}, steps=[];
  // all fields of a type to n / the best field of a type to n (one-field steps are only needed while not all fields are there yet)
  const fstep=(t,n)=>{ n=Math.min(n,fmax); if (!cnt[t] || sim.f[t]>=n) return; steps.push({k:'f', t, lvl:n, from:sim.f[t]}); sim.f[t]=n; sim.hi[t]=Math.max(sim.hi[t],n); };
  const ostep=(t,n,why)=>{ n=Math.min(n,fmax); if (!cnt[t] || sim.hi[t]>=n) return; if (cnt[t]===1) return fstep(t,n); steps.push({k:'f', t, lvl:n, one:true, from:sim.hi[t], why}); sim.hi[t]=n; };
  const bstep=(id,lvl,why)=>{ const B=BLD[id]; lvl=Math.min(lvl,B[1]); if ((sim.b[id]||0)>=lvl) return;
    for (const [p,pl] of Object.entries(B[2])){ if (p.startsWith('f:')) ostep(FT.findIndex(f=>f[0]===p.slice(2)), pl, bName(id,tribe)); else bstep(p, pl, bName(id,tribe)); }
    steps.push({k:'b', id, lvl, from:sim.b[id]||0, why}); sim.b[id]=lvl; };
  for (const s of bldTemplate(v.role, tribe, v.cap, crop)){
    if (s[0]==='f') for (const t of order) fstep(t, s[1]);
    else if (s[0]==='f1') for (const t of (s[2]!=null?[s[2]]:order)) ostep(t, s[1]);
    else if (s[0]==='ft') fstep(FT.findIndex(f=>f[0]===s[1]), s[2]);
    else bstep(s[0], s[1]); }
  for (const t of order) fstep(t, 10);
  return steps;
}
// ----- villages saved in this browser -----
function bldNew(name){ return {id:Date.now().toString(36)+Math.random().toString(36).slice(2,6), name:name||'My village', tribe:'1', layout:'4-4-4-6', role:'off', cap:false, f:[[],[],[],[]], b:{mb:1}}; }
let bst={cur:'', v:[]}; try{ bst=Object.assign(bst, JSON.parse(localStorage.getItem(BLD_KEY)||'{}')); }catch(e){}
if (!bst.v.length){ const v=bldNew(); bst.v=[v]; bst.cur=v.id; }
const bCur=()=>bst.v.find(v=>v.id===bst.cur)||bst.v[0];
function bSave(){ try{ localStorage.setItem(BLD_KEY, JSON.stringify(bst)); }catch(e){} }
// field levels: one number per field of each type (missing = 0)
function fLv(v,t){ const n=layoutCounts(v.layout)[t], a=v.f[t]||[]; return Array.from({length:n},(_,i)=>+a[i]||0); }
const fMin=(v,t)=>{ const a=fLv(v,t); return a.length?Math.min(...a):99; }, fMaxLv=(v,t)=>{ const a=fLv(v,t); return a.length?Math.max(...a):99; };
const stepKey=s=>s.k==='f'?`f${s.t}:${s.lvl}${s.one?'o':''}`:`${s.id}:${s.lvl}`, isSkip=(v,s)=>(v.skip||[]).includes(stepKey(s));
const stepDone=(v,s)=>s.k==='f' ? (s.one?fMaxLv(v,s.t):fMin(v,s.t))>=s.lvl : (+v.b[s.id]||0)>=s.lvl;
function stepTxt(s,tribe){ return s.k==='f' ? (s.one?`<b>One ${FT[s.t][2]}</b> to level ${s.lvl}`:`<b>All ${FT[s.t][1].toLowerCase()}</b> to level ${s.lvl}`) : `<b>${esc(bName(s.id,tribe))}</b> to level ${s.lvl}`; }
let bHideDone=false, bOpenLv=false;
function renderBuilder(){
  const v=bCur(), tribe=+v.tribe, steps=bldPlan(v), done=steps.map(s=>stepDone(v,s)), skip=steps.map((s,i)=>!done[i]&&isSkip(v,s));
  const nd=done.filter(Boolean).length, nk=skip.filter(Boolean).length, nx=steps.findIndex((s,i)=>!done[i]&&!skip[i]);
  fEl('bVil').innerHTML=bst.v.map(x=>`<option value="${x.id}"${x.id===v.id?' selected':''}>${esc(x.name)}</option>`).join('');
  if (document.activeElement!==fEl('bName')) fEl('bName').value=v.name;
  fEl('bTribe').innerHTML=Object.entries(TRIBES).filter(([id])=>id!=='5').map(([id,[n]])=>`<option value="${id}"${id===String(v.tribe)?' selected':''}>${n}</option>`).join('');
  fEl('bLayout').innerHTML=LAYOUTS.map(l=>`<option${l===v.layout?' selected':''}>${l}${l==='1-1-1-15'?' (15c)':l==='3-3-3-9'?' (9c)':''}</option>`).join('');
  fEl('bLayout').value=v.layout;
  fEl('bRole').querySelectorAll('button').forEach(b=>b.classList.toggle('on', b.dataset.r===v.role));
  fEl('bCap').checked=!!v.cap; fEl('bHide').checked=bHideDone;
  const slots=new Set(steps.filter(s=>s.k==='b' && !['rp','wall'].includes(s.id)).map(s=>s.id)).size;
  fEl('bSum').innerHTML=`<div class="bprog"><span style="width:${(100*nd/steps.length).toFixed(1)}%"></span><span class="sk" style="width:${(100*nk/steps.length).toFixed(1)}%"></span></div>
    <span><b>${nd}</b> of ${steps.length} steps done</span>`+(nk?` · <span class="tr">${nk} skipped</span>`:'')+(nx>=0?` · next: ${stepTxt(steps[nx],tribe)}`:' · <span class="ok">all done</span>')+
    ` · <span class="tr" title="Building slots in the village centre, not counting the rally point and wall">uses ${slots} of 22 building slots</span>`;
  let rows='', shown=0;
  steps.forEach((s,i)=>{ if (bHideDone && (done[i]||skip[i])) return; shown++;
    const why=s.why?`<span class="tr">for ${esc(s.why)}</span>`:(s.k==='b'&&NOTE[s.id]&&s.from===0?`<span class="tr">${esc(NOTE[s.id])}</span>`:'');
    const st=done[i]?'<span class="bst done">✓ done</span>':skip[i]?'<span class="bst skip">skipped</span>':'';
    rows+=`<tr class="${done[i]?'done':skip[i]?'skipped':''}${i===nx?' next':''}"><td><input type="checkbox" data-i="${i}"${done[i]?' checked':''} title="Built"></td><td class="num tr">${i+1}</td>
      <td>${s.k==='f'?'<span class="kind fk">fields</span>':''}${stepTxt(s,tribe)} <span class="tr">from ${s.from}</span> ${st}</td><td>${why}</td>
      <td class="bskc">${done[i]?'':`<button class="ghost sm" data-skip="${i}" title="${skip[i]?'Plan this step again':'Leave this step out: it stays in the list as skipped and is not next'}">${skip[i]?'Unskip':'Skip'}</button>`}</td></tr>`; });
  fEl('bSteps').tBodies[0].innerHTML=rows||'<tr><td colspan="5"><div class="aempty">Everything in this plan is built or skipped.</div></td></tr>';
  renderBLevels(v, steps);
}
function renderBLevels(v, steps){
  const tribe=+v.tribe, ids=[...new Set(['mb','rp','wall', ...steps.filter(s=>s.k==='b').map(s=>s.id), ...Object.keys(v.b).filter(k=>+v.b[k]>0)])];
  fEl('bLevels').innerHTML=`<div class="blv">`+FT.map(([k,n],t)=>{ const a=fLv(v,t); return a.length?`<div class="bfr"><span class="bl">${n}</span>${a.map((x,i)=>`<input type="number" min="0" max="20" data-ft="${t}" data-fi="${i}" value="${x}">`).join('')}</div>`:''; }).join('')+`</div>
    <div class="bbg">${ids.map(id=>`<label>${esc(bName(id,tribe))} <input type="number" min="0" max="${BLD[id][1]}" data-b="${id}" value="${+v.b[id]||0}"></label>`).join('')}</div>`;
}
// ----- events -----
fEl('bVil').onchange=e=>{ bst.cur=e.target.value; bSave(); renderBuilder(); };
fEl('bName').addEventListener('input', e=>{ bCur().name=e.target.value||'My village'; bSave(); const o=fEl('bVil').selectedOptions[0]; if (o) o.textContent=bCur().name; });
fEl('bAdd').onclick=()=>{ const p=bCur(), v=bldNew('Village '+(bst.v.length+1)); v.tribe=p.tribe; bst.v.push(v); bst.cur=v.id; bSave(); renderBuilder(); fEl('bName').select(); };
fEl('bDel').onclick=()=>{ const v=bCur(); if (!confirm(`Delete "${v.name}" and its levels from this browser?`)) return; bst.v=bst.v.filter(x=>x!==v); if (!bst.v.length) bst.v=[bldNew()]; bst.cur=bst.v[0].id; bSave(); renderBuilder(); };
fEl('bTribe').onchange=e=>{ bCur().tribe=e.target.value; bSave(); renderBuilder(); };
fEl('bLayout').onchange=e=>{ bCur().layout=e.target.value; bSave(); renderBuilder(); };
fEl('bRole').onclick=e=>{ const b=e.target.closest('button'); if (!b) return; bCur().role=b.dataset.r; bSave(); renderBuilder(); };
fEl('bCap').onchange=e=>{ bCur().cap=e.target.checked; bSave(); renderBuilder(); };
fEl('bHide').onchange=e=>{ bHideDone=e.target.checked; renderBuilder(); };
// ticking a step raises the levels to it; unticking lowers them to where the step starts
fEl('bSteps').tBodies[0].addEventListener('click', e=>{ const b=e.target.closest('button[data-skip]'); if (!b) return; const v=bCur(), k=stepKey(bldPlan(v)[+b.dataset.skip]);
  v.skip=v.skip||[]; v.skip=v.skip.includes(k)?v.skip.filter(x=>x!==k):[...v.skip,k]; bSave(); renderBuilder(); });
fEl('bSteps').tBodies[0].addEventListener('change', e=>{ const i=e.target.dataset.i; if (i==null) return; const v=bCur(), s=bldPlan(v)[+i], on=e.target.checked;
  if (s.k==='f' && s.one){ const a=fLv(v,s.t), i=a.indexOf(Math.max(...a)); a[i]=on?Math.max(a[i],s.lvl):Math.min(a[i],s.from); v.f[s.t]=a; }
  else if (s.k==='f'){ v.f[s.t]=fLv(v,s.t).map(x=>on?Math.max(x,s.lvl):Math.min(x,s.from)); }
  else v.b[s.id]=on?Math.max(+v.b[s.id]||0,s.lvl):Math.min(+v.b[s.id]||0,s.from);
  bSave(); renderBuilder(); });
fEl('bLevels').addEventListener('change', e=>{ const el=e.target, v=bCur(), n=Math.max(0,Math.min(+el.max||20, Math.round(+el.value||0)));
  if (el.dataset.ft!=null){ const t=+el.dataset.ft, a=fLv(v,t); a[+el.dataset.fi]=n; v.f[t]=a; } else if (el.dataset.b) v.b[el.dataset.b]=n; else return;
  bSave(); renderBuilder(); });
fEl('bReset').onclick=()=>{ if (!confirm('Set every level of this village back to a new village (main building 1, rest 0)?')) return; const v=bCur(); v.f=[[],[],[],[]]; v.b={mb:1}; bSave(); renderBuilder(); };
// ----- reading pasted page text -----
// Looks for "<building or field name> … level N" (building pages, the construction list, tooltips). Fields of one type are filled
// in the order they appear. Several pages can be pasted after each other.
const B_ALIAS=Object.assign({}, ...Object.entries(BLD).map(([id,[n]])=>({[n.toLowerCase()]:id})), ...Object.values(WALLS).map(n=>({[n.toLowerCase()]:'wall'})),
  {'mainbuilding':'mb','main bldg':'mb','rallypoint':'rp','heros mansion':'hm',"hero’s mansion":'hm','great warehouse':null,'great granary':null});
const F_ALIAS={woodcutter:0,'clay pit':1,'iron mine':2,cropland:3,'crop field':3,'grain field':3,forester:0,lumber:null};
// The Resources page copies its 18 field levels as one run of digits in slot order ("101010…" = all at 10).
// Field types sit in fixed slots for each layout (1 wood, 2 clay, 3 iron, 4 crop); only the layouts known here can be mapped,
// for the others the levels are used only when all fields share one level.
const SLOTS={'3-3-3-9':'441442344334414212','3-4-5-6':'341322344334414212','4-4-4-6':'141322344334414212','4-5-3-6':'141222344334414212','5-3-4-6':'141312344334414212','1-1-1-15':'441344444444444244'};
function fieldDigits(text, max){
  const line=text.split('\n').map(l=>l.trim()).find(l=>/^\d{18,40}$/.test(l)); if (!line) return null;
  // split into exactly 18 levels (0…max), taking two-digit levels where the count allows
  const memo=new Map(), go=(i,k)=>{ if (i===line.length) return k===18?[]:null; if (k===18) return null; const key=i+','+k; if (memo.has(key)) return memo.get(key);
    let r=null; if (line[i]!=='0' && i+1<line.length && +line.slice(i,i+2)<=max){ const t=go(i+2,k+1); if (t) r=[+line.slice(i,i+2), ...t]; }
    if (!r){ const t=go(i+1,k+1); if (t) r=[+line[i], ...t]; } memo.set(key,r); return r; };
  return go(0,0)||{bad:line};
}
function bldParse(text){
  text=text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'');
  const names=[...Object.keys(B_ALIAS), ...Object.keys(F_ALIAS)].filter(Boolean).sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^${}()|[\]\\’']/g,m=>m==='’'||m==="'"?"['’]?":'\\'+m));
  // the level may run straight into a time ("Woodcutter Level 92:01:42 hrs." = level 9, 2:01:42 left)
  const re=new RegExp(`(${names.join('|')})s?\\s*[\\(\\[:–-]?\\s*(?:level|lvl\\.?|lv\\.?|stufe|nivel|stopnja)\\s*(\\d{1,2}?)(?=(?:[1-9]\\d?|0):\\d\\d:\\d\\d|[^\\d]|$)`,'gi');
  const b={}, f=[[],[],[],[]], queue=[]; let m, n=0;
  while ((m=re.exec(text))){ const k=m[1].toLowerCase().replace(/['’]/g,''), lvl=+m[2]; n++;
    // construction list: being built, not built yet
    const line=text.slice(text.lastIndexOf('\n', m.index)+1, (text.indexOf('\n', m.index)+1||text.length+1)-1);
    if (/done at|hrs\.|\d:\d\d:\d\d/i.test(line)){ queue.push(m[1].replace(/^cancel/i,'')+' to '+lvl); continue; }
    const fk=Object.keys(F_ALIAS).find(a=>a.replace(/['’]/g,'')===k); if (fk!=null && F_ALIAS[fk]!=null){ f[F_ALIAS[fk]].push(lvl); continue; }
    const bk=Object.keys(B_ALIAS).find(a=>a.replace(/['’]/g,'')===k), id=bk&&B_ALIAS[bk]; if (id) b[id]=Math.max(b[id]||0,lvl); }
  return {b, f, n, queue};
}
fEl('bRead').onclick=()=>{ const v=bCur(), text=fEl('bText').value, r=bldParse(text), out=[], warn=[];
  const fd=fieldDigits(text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,''), v.cap?20:10);
  if (fd && fd.bad) warn.push(`The field levels (${esc(fd.bad)}) could not be split into 18 fields.`);
  else if (fd){ r.f=[[],[],[],[]];   // the slot run is the whole truth for fields; ignore a field named in an info box
    const sl=SLOTS[v.layout];
    if (sl){ fd.forEach((l,i)=>r.f[+sl[i]-1].push(l)); }
    else if (fd.every(l=>l===fd[0])){ layoutCounts(v.layout).forEach((n,t)=>{ for (let i=0;i<n;i++) r.f[t].push(fd[0]); }); }
    else warn.push(`Read 18 field levels (${fd.join(' ')}), but which slot holds which field is not known here for ${v.layout}: set the fields by hand under <b>Current levels</b>.`); }
  for (const [id,l] of Object.entries(r.b)){ v.b[id]=l; out.push(bName(id,+v.tribe)+' '+l); }
  r.f.forEach((a,t)=>{ if (!a.length) return; const cur=fLv(v,t); a.slice(0,cur.length).forEach((l,i)=>cur[i]=l); v.f[t]=cur; out.push(`${FT[t][1]} ${a.join(' ')}`); });
  fEl('bMsg').innerHTML = (out.length ? `Read: ${esc(out.join(' · '))}` : '<span class="warn">No levels found in this text.</span> Paste the <b>Resources</b> page for the fields, or a building\'s own page for that building.')+(r.queue.length?`<br><span class="tr">Under construction, not counted yet: ${esc(r.queue.join(', '))}</span>`:'')+(warn.length?'<br><span class="warn">'+warn.join('<br>')+'</span>':'');
  if (out.length){ fEl('bText').value=''; bSave(); renderBuilder(); } };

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
  farmUrl(q);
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

applyUrl(); applyFarmUrl();
if (urlDay && (urlDay.day || urlDay.cmp)) setDay(DAYS.includes(urlDay.day)?urlDay.day:'', DAYS.includes(urlDay.cmp)?urlDay.cmp:'');
fit(); applyView(); allyChanged(); refresh();
if (DATA.plans) loadPlan();
if (location.hash.startsWith('#attacks=')) atkFromLink(location.hash.slice(9));
if ((DATA.plans?['#plans']:[]).concat(['#farms','#oases','#attacks','#builder','#trade']).includes(location.hash)) setTab(location.hash.slice(1));   // the map was already sized above, so no re-fit is needed later
