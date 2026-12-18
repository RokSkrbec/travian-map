// Drawing the map on a canvas. Pure functions: the component decides what to draw, these draw it.
import type { Village } from '../data/world';
import type { OverlayEntry } from '../features/plans/model';
import { overlayText } from '../features/plans/model';
import { shadeRgb, type RGB } from './colors';
import { MIN, N, type Geometry } from './geometry';

export interface View { scale: number; ox: number; oy: number; w: number; h: number }
export const toScreen = (v: View, x: number, y: number): [number, number] => [v.ox + (x - MIN + 0.5) * v.scale, v.oy + (200 - y + 0.5) * v.scale];
export const vType = (v: Village) => (v.flags & 2 ? 'city' : v.flags & 1 ? 'capital' : 'normal');

/** A layer drawn over the map by a tool (attack arrows, trade routes), with an optional tooltip. */
export interface MapLayer {
  draw: (ctx: CanvasRenderingContext2D, view: View) => void;
  hit?: (mx: number, my: number, view: View) => React.ReactNode | null;
}

export interface BaseOptions {
  light: boolean;
  overlay: Map<number, OverlayEntry[]>;
  highlighted: Set<number>;
  regionColors: boolean;
  mute: boolean;          // villages are shown and region colours are muted under them
}

/** The 401×401 base image: sea, land in region colours (or grey), the plan overlay. */
export function paintBase(base: HTMLCanvasElement, geo: Geometry, o: BaseOptions) {
  const bctx = base.getContext('2d')!, img = bctx.createImageData(N, N), d = img.data, { grid, rgb } = geo;
  const hl = o.highlighted, any = hl.size > 0, ovOn = o.overlay.size > 0, L = o.light, sea = L ? [176, 202, 226] : [28, 46, 66];
  const ovRgb = new Map<string, RGB>();
  for (const l of o.overlay.values()) for (const e of l) { const k = e.color + e.st; if (!ovRgb.has(k)) ovRgb.set(k, shadeRgb(e.color, e.st)); }
  const put = (i: number, a: number, b: number, c: number) => { d[i] = a; d[i + 1] = b; d[i + 2] = c; d[i + 3] = 255; };
  for (let i = 0; i < N * N; i++) {
    const r = grid[i], o4 = i * 4;
    if (r < 0) { put(o4, sea[0], sea[1], sea[2]); continue; }
    if (ovOn) {   // plan overlay: plan regions in alliance shades (diagonal stripes when shared), the rest grey
      const l = o.overlay.get(r), dim = any && !hl.has(r);
      if (!l) { const g = L ? (dim ? 196 : 214) : (dim ? 36 : 44); put(o4, g, g + 2, g + 6); continue; }
      const row = (i / N) | 0, col = i % N, e = l.length > 1 ? l[Math.floor((row + col) / 4) % l.length] : l[0], c = ovRgb.get(e.color + e.st)!;
      let f = dim ? 0.5 : 1; if (e.st === 'enemy' && ((row - col) % 5 + 5) % 5 === 0) f *= 0.3;   // enemy: dark hatching
      put(o4, c[0] * f, c[1] * f, c[2] * f); continue;
    }
    if (!o.regionColors) {   // plain grey land so village colours stand out (highlighted regions a bit lighter)
      const g = L ? (any && hl.has(r) ? 236 : 204) : (any && hl.has(r) ? 92 : 58);
      put(o4, g, g + 2, g + 6); continue;
    }
    let [a, b, c] = rgb[r];
    if (o.mute && !(any && hl.has(r))) { if (L) { a = a * 0.55 + 105; b = b * 0.55 + 108; c = c * 0.55 + 112; } else { a = a * 0.55 + 25; b = b * 0.55 + 28; c = c * 0.55 + 32; } }
    if (any && !hl.has(r)) { const k = L ? 160 : 20; a = a * 0.35 + k; b = b * 0.35 + k; c = c * 0.35 + k; }
    put(o4, a, b, c);
  }
  bctx.putImageData(img, 0, 0);
}

export interface Scene {
  geo: Geometry; names: string[]; base: HTMLCanvasElement; light: boolean;
  display: { labels: boolean; borders: boolean; grid: boolean; tiles: boolean; villages: boolean };
  villages: Village[]; colorOf: (v: Village) => string;
  gone: Village[] | null; goneColor: string;   // villages gone since the compared day, drawn as ×
  focus: Village[];
  highlighted: Set<number>;
  overlay: Map<number, OverlayEntry[]>;
  layers: MapLayer[];
}

export function drawScene(ctx: CanvasRenderingContext2D, v: View, s: Scene) {
  const { w, h, scale, ox, oy } = v, { grid, anchor, area } = s.geo;
  ctx.fillStyle = s.light ? '#e6eaef' : '#14171c'; ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = false; ctx.drawImage(s.base, ox, oy, N * scale, N * scale);
  const c0 = Math.max(0, Math.floor(-ox / scale)), c1 = Math.min(N - 1, Math.ceil((w - ox) / scale));
  const r0 = Math.max(0, Math.floor(-oy / scale)), r1 = Math.min(N - 1, Math.ceil((h - oy) / scale));
  const dpr = window.devicePixelRatio || 1;

  // 1px tile grid (like the in-game map), faded in as tiles get big enough to tell apart
  if (s.display.tiles && scale >= 6) {
    const a = Math.min(1, (scale - 6) / 6) * 0.22, px = (q: number) => (Math.round(q * dpr) + 0.5) / dpr;
    ctx.save(); ctx.strokeStyle = `rgba(0,0,0,${a})`; ctx.lineWidth = 1 / dpr; ctx.beginPath();
    const yT = Math.max(0, oy + r0 * scale), yB = Math.min(h, oy + (r1 + 1) * scale), xL = Math.max(0, ox + c0 * scale), xR = Math.min(w, ox + (c1 + 1) * scale);
    for (let col = c0; col <= c1 + 1; col++) { const X = px(ox + col * scale); ctx.moveTo(X, yT); ctx.lineTo(X, yB); }
    for (let row = r0; row <= r1 + 1; row++) { const Y = px(oy + row * scale); ctx.moveTo(xL, Y); ctx.lineTo(xR, Y); }
    ctx.stroke(); ctx.restore();
  }
  if (s.display.borders) {
    ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = Math.max(1, scale / 6); ctx.beginPath();
    for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
      const r = grid[row * N + col];
      if (col < N - 1 && grid[row * N + col + 1] !== r) { const X = ox + (col + 1) * scale; ctx.moveTo(X, oy + row * scale); ctx.lineTo(X, oy + (row + 1) * scale); }
      if (row < N - 1 && grid[(row + 1) * N + col] !== r) { const Y = oy + (row + 1) * scale; ctx.moveTo(ox + col * scale, Y); ctx.lineTo(ox + (col + 1) * scale, Y); }
    }
    ctx.stroke();
  }
  if (s.display.grid) {
    ctx.strokeStyle = s.light ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.12)'; ctx.lineWidth = 1; ctx.beginPath();
    ctx.font = '11px system-ui'; ctx.fillStyle = s.light ? 'rgba(0,0,0,.55)' : 'rgba(255,255,255,.45)';
    for (let q = -200; q <= 200; q += 50) {
      const X = ox + (q - MIN + 0.5) * scale, Y = oy + (200 - q + 0.5) * scale;
      ctx.moveTo(X, oy); ctx.lineTo(X, oy + N * scale); ctx.moveTo(ox, Y); ctx.lineTo(ox + N * scale, Y);
      ctx.fillText(String(q), X + 3, Math.max(12, oy + 12)); ctx.fillText(String(q), Math.max(3, ox + 3), Y - 3);
    }
    ctx.stroke();
  }
  if (s.display.villages) drawVillages(ctx, v, s, c0, c1, r0, r1);
  if (s.focus.length) {   // villages picked from a list get a ring
    const b = Math.max(2, scale * 0.55);
    ctx.lineWidth = 2.5; ctx.strokeStyle = '#f0c36a';
    for (const f of s.focus) { const [X, Y] = toScreen(v, f.x, f.y); ctx.beginPath(); ctx.arc(X, Y, b * 1.6 + 5, 0, Math.PI * 2); ctx.stroke(); }
    ctx.lineWidth = 1;
  }
  if (s.display.labels) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const any = s.highlighted.size > 0;
    for (let r = 0; r < s.names.length; r++) {
      const a = anchor[r]; if (!a) continue;
      const fs = Math.max(9, Math.min(22, (scale * Math.sqrt(area[r])) / 5.5));
      ctx.font = `600 ${fs}px system-ui`; const X = ox + (a.col + 0.5) * scale, Y = oy + (a.row + 0.5) * scale;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.strokeText(s.names[r], X, Y);
      ctx.fillStyle = s.highlighted.has(r) ? '#f0c36a' : any ? 'rgba(255,255,255,.6)' : '#fff'; ctx.fillText(s.names[r], X, Y);
      const ol = s.overlay.get(r);
      if (ol && fs >= 10) {
        const f2 = Math.max(9, fs * 0.62), t = ol.map(overlayText).join(' / ');
        ctx.font = `500 ${f2}px system-ui`; ctx.strokeText(t, X, Y + fs * 0.6 + f2 * 0.6);
        ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillText(t, X, Y + fs * 0.6 + f2 * 0.6);
      }
    }
  }
  for (const l of s.layers) try { l.draw(ctx, v); } catch (e) { console.error(e); }
}

function drawVillages(ctx: CanvasRenderingContext2D, v: View, s: Scene, c0: number, c1: number, r0: number, r1: number) {
  const { scale } = v, b = Math.max(2, scale * 0.55), close = scale >= 3;
  const layers: Record<string, Village[]> = { normal: [], capital: [], city: [] };
  for (const q of s.villages) { const col = q.x - MIN, row = 200 - q.y; if (col < c0 || col > c1 || row < r0 || row > r1) continue; layers[vType(q)].push(q); }
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,.85)';
  for (const st of ['normal', 'capital', 'city']) for (const q of layers[st]) {
    const [X, Y] = toScreen(v, q.x, q.y); ctx.fillStyle = s.colorOf(q);
    ctx.beginPath();
    if (st === 'city') { const z = b * 1.8; ctx.rect(X - z / 2, Y - z / 2, z, z); }
    else ctx.arc(X, Y, st === 'capital' ? (close ? b * 0.9 : b * 0.75) : b * 0.55, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    if (st === 'capital' && close) { ctx.beginPath(); ctx.arc(X, Y, b * 0.9 + 1.6, 0, Math.PI * 2); ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.strokeStyle = 'rgba(0,0,0,.85)'; }
    if (q.vp > 0 && scale >= 4) {
      ctx.beginPath(); ctx.arc(X, Y, b * 1.25 + 2, 0, Math.PI * 2); ctx.strokeStyle = '#f0c36a'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,.85)';
    }
  }
  if (s.gone) {   // villages gone since the compared day: a cross where they were
    const z = Math.max(2.5, b * 0.7); ctx.lineWidth = Math.max(1.5, z / 2.2); ctx.strokeStyle = s.goneColor; ctx.beginPath();
    for (const q of s.gone) {
      const col = q.x - MIN, row = 200 - q.y; if (col < c0 || col > c1 || row < r0 || row > r1) continue;
      const [X, Y] = toScreen(v, q.x, q.y); ctx.moveTo(X - z, Y - z); ctx.lineTo(X + z, Y + z); ctx.moveTo(X + z, Y - z); ctx.lineTo(X - z, Y + z);
    }
    ctx.stroke(); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,.85)';
  }
}
