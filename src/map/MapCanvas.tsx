// The map itself: a canvas that fills its box. Scroll to zoom, drag to pan, click a region to highlight it or (zoomed in) a village for its player,
// hover for details. Other tabs move it through view requests in the store.
import { Box, Paper, Text } from '@mantine/core';
import { useComputedColorScheme } from '@mantine/core';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react';
import { CMP, openPlayer, toggleRegion, useApp } from '../app/store';
import type { Village } from '../data/world';
import { tileOf, useWorld, type WorldIndex } from '../data/worldIndex';
import { fmt } from '../lib/format';
import { overlayText } from '../features/plans/model';
import { dayOf } from '../lib/days';
import { tribeName } from './colors';
import { MIN, N } from './geometry';
import { drawScene, paintBase, vType, type MapLayer, type View } from './render';
import { useMapContext, type MapData } from './useMapData';

/** the map centre and zoom as last drawn ("x,y,z"), for links */
export const lastView = { current: '' };
/** zoomed in this far, a click on a village opens its player; before that it's too easy to hit one by accident */
const VILLAGE_ZOOM = 6;
const TYPE = { normal: 'Village', capital: 'Capital', city: 'City' };

interface Props { layers: MapLayer[]; onDrawn: () => void }

export function MapCanvas({ layers, onDrawn }: Props) {
  const w = useWorld(), data = useMapContext();
  const light = useComputedColorScheme('dark') === 'light';
  const display = useApp(s => s.display), highlighted = useApp(s => s.highlighted), focus = useApp(s => s.focus);
  const viewReq = useApp(s => s.viewReq), cmpDate = useApp(s => s.cmp);
  const boxRef = useRef<HTMLDivElement>(null), cvRef = useRef<HTMLCanvasElement>(null), tipRef = useRef<TipHandle>(null);
  const view = useRef<View>({ scale: 0, ox: 0, oy: 0, w: 0, h: 0 });
  const base = useMemo(() => Object.assign(document.createElement('canvas'), { width: N, height: N }), []);
  const hl = useMemo(() => new Set(highlighted), [highlighted]);
  const [size, setSize] = useState({ w: 0, h: 0 });

  // the base image changes only with colours, highlights and the overlay
  const baseKey = useMemo(() => {
    paintBase(base, w.geo, { light, overlay: data.overlay, highlighted: hl, regionColors: display.colors, mute: display.villages && display.mute });
    return {};
  }, [base, w, light, data.overlay, hl, display.colors, display.villages, display.mute]);

  const scene = useMemo(() => ({
    geo: w.geo, names: w.names, base, light, display, villages: data.visible, colorOf: data.colorOf,
    gone: data.cmp && useApp.getState().cmpOn.includes('gone') ? data.cmp.gone : null, goneColor: CMP.gone[1],
    focus, highlighted: hl, overlay: data.overlay, layers,
  }), [w, base, light, display, data, focus, hl, layers, baseKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // drawing: at most once a frame
  const frame = useRef(0), sceneRef = useRef(scene), dataRef = useRef(data);
  sceneRef.current = scene; dataRef.current = data;
  const draw = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const cv = cvRef.current, v = view.current; if (!cv || !v.w || !v.h) return;
      clamp(v);
      const dpr = window.devicePixelRatio || 1;
      if (cv.width !== v.w * dpr || cv.height !== v.h * dpr) { cv.width = v.w * dpr; cv.height = v.h * dpr; cv.style.width = v.w + 'px'; cv.style.height = v.h + 'px'; }
      const ctx = cv.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawScene(ctx, v, sceneRef.current);
      lastView.current = `${Math.round((v.w / 2 - v.ox) / v.scale + MIN - 0.5)},${Math.round(200 - ((v.h / 2 - v.oy) / v.scale - 0.5))},${+v.scale.toFixed(2)}`;
      onDrawn();
    });
  };
  useEffect(draw);   // every render (settings, data, layers) redraws

  // follow the box size; the first time it has a size, fit the whole map
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect, v = view.current;
      if (!width || !height) return;
      const cx = v.scale ? (v.w / 2 - v.ox) / v.scale : 0, cy = v.scale ? (v.h / 2 - v.oy) / v.scale : 0;
      v.w = Math.round(width); v.h = Math.round(height);
      if (!v.scale) fit(v); else { v.ox = v.w / 2 - cx * v.scale; v.oy = v.h / 2 - cy * v.scale; }   // keep the same point centred
      setSize({ w: v.w, h: v.h });
    });
    ro.observe(boxRef.current!);
    return () => ro.disconnect();
  }, []);

  // view requests from the store (links, other tabs, lists): applied once the map has a size
  useEffect(() => {
    const v = view.current; if (!viewReq || !v.w) return;
    if (viewReq.kind === 'view' || viewReq.kind === 'center') {
      if (viewReq.kind === 'view') v.scale = viewReq.z; else v.scale = Math.max(v.scale, viewReq.zoom ?? 4);
      v.ox = v.w / 2 - (viewReq.x - MIN + 0.5) * v.scale; v.oy = v.h / 2 - (200 - viewReq.y + 0.5) * v.scale;
    } else if (viewReq.keys.length) {
      const P = viewReq.keys.map(k => k.split('|').map(Number)), xs = P.map(p => p[0]), ys = P.map(p => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      v.scale = Math.max(1, Math.min(14, Math.min(v.w / (x1 - x0 + 16), v.h / (y1 - y0 + 16))));
      v.ox = v.w / 2 - ((x0 + x1) / 2 - MIN + 0.5) * v.scale; v.oy = v.h / 2 - (200 - (y0 + y1) / 2 + 0.5) * v.scale;
    }
    useApp.setState({ viewReq: null });
    draw();
  }, [viewReq, size]); // eslint-disable-line react-hooks/exhaustive-deps

  // pan, zoom, click and hover
  useEffect(() => {
    const box = boxRef.current!, cv = cvRef.current!;
    let drag: { x: number; y: number; ox: number; oy: number } | null = null, moved = false;
    const rel = (e: MouseEvent) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const tileAt = (px: number, py: number) => {
      const v = view.current, col = Math.floor((px - v.ox) / v.scale), row = Math.floor((py - v.oy) / v.scale);
      return col < 0 || row < 0 || col >= N || row >= N ? null : { col, row, x: col + MIN, y: 200 - row, r: w.geo.grid[row * N + col] };
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = view.current, [mx, my] = rel(e), ns = Math.min(40, Math.max(0.8, v.scale * Math.exp(-e.deltaY * 0.0015)));
      v.ox = mx - ((mx - v.ox) * ns) / v.scale; v.oy = my - ((my - v.oy) * ns) / v.scale; v.scale = ns; draw();
    };
    const down = (e: MouseEvent) => { if (e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, ox: view.current.ox, oy: view.current.oy }; moved = false; box.style.cursor = 'grabbing'; };
    const up = (e: MouseEvent) => {
      if (drag && !moved && e.target === cv) { const [px, py] = rel(e), t = tileAt(px, py); const v = t && view.current.scale >= VILLAGE_ZOOM ? dataRef.current.mvAt.get(tileOf(t.x, t.y)) : undefined; if (v && v.pid !== 1) openPlayer(v.pid); else if (t && t.r >= 0) toggleRegion(t.r); }
      drag = null; box.style.cursor = '';
    };
    const move = (e: MouseEvent) => {
      const v = view.current;
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
        v.ox = drag.ox + dx; v.oy = drag.oy + dy; clamp(v); drag.ox = v.ox - dx; drag.oy = v.oy - dy;   // re-anchor after clamping
        draw(); tipRef.current?.hide(); return;
      }
      if (e.target !== cv) { tipRef.current?.hide(); return; }
      const [mx, my] = rel(e);
      for (const l of sceneRef.current.layers) { const h = l.hit?.(mx, my, v); if (h) { tipRef.current?.show(mx, my, h); return; } }
      const t = tileAt(mx, my); if (!t) { tipRef.current?.hide(); return; }
      tipRef.current?.show(mx, my, tileTip(w, dataRef.current, t.x, t.y, t.r, cmpDate));
    };
    const leave = () => tipRef.current?.hide();
    box.addEventListener('wheel', wheel, { passive: false });
    box.addEventListener('mousedown', down);
    box.addEventListener('mouseleave', leave);
    window.addEventListener('mouseup', up);
    window.addEventListener('mousemove', move);
    return () => {
      box.removeEventListener('wheel', wheel); box.removeEventListener('mousedown', down); box.removeEventListener('mouseleave', leave);
      window.removeEventListener('mouseup', up); window.removeEventListener('mousemove', move);
    };
  }, [w, cmpDate]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Box ref={boxRef} pos="absolute" inset={0} style={{ overflow: 'hidden', cursor: 'default' }}>
      <canvas ref={cvRef} style={{ display: 'block' }} />
      <MapTip ref={tipRef} />
    </Box>
  );

}

/** The tooltip for a tile: coordinates, region, plan, the village and its change since the compared day. */
function tileTip(w: WorldIndex, d: MapData, x: number, y: number, r: number, cmpDate: string) {
  const k = tileOf(x, y), v = d.mvAt.get(k), g = d.cmp?.goneAt.get(k);
  const rr = v && v.r >= 0 ? v.r : r, ov = rr >= 0 ? d.overlay.get(rr) : undefined;
  return (
    <>
      <div>({x}|{y}) {rr >= 0 ? w.names[rr] : 'sea / outside all regions'}</div>
      {ov && <div>Plan: {ov.map(overlayText).join(' · ')}</div>}
      {v && <VillageLines v={v} />}
      {v && d.cmp && <ChangeLine v={v} d={d} cmpDate={cmpDate} />}
      {v && g && <div><Text span c={CMP.gone[1]} inherit>Before:</Text> {g.name} ({g.player}{g.ally ? ` [${g.ally}]` : ''}, pop {g.pop}) stood here and is gone</div>}
      {!v && g && <><div><b>{g.name}</b> <Text span c={CMP.gone[1]} inherit>gone</Text></div><div>Was: {g.player}{g.ally ? ` [${g.ally}]` : ''} · pop {g.pop} at the end of {dayOf(cmpDate)}</div></>}
    </>
  );
}

function VillageLines({ v }: { v: Village }) {
  return (
    <>
      <div><b>{v.name}</b> ({TYPE[vType(v)]}{v.flags & 4 ? ' · harbor' : ''})</div>
      <div>Player: {v.player}{v.ally ? ` [${v.ally}]` : ''}</div>
      <div>Tribe: {tribeName(v.tribe)} · Population: {fmt(v.pop)}{v.vp > 0 ? ` · Victory points: ${fmt(v.vp)}` : ''}</div>
    </>
  );
}
function ChangeLine({ v, d, cmpDate }: { v: Village; d: MapData; cmpDate: string }) {
  const c = d.cmp?.by.get(v.id);
  if (!c) return <Text c={CMP.same[1]} inherit>No change since {dayOf(cmpDate)}</Text>;
  const col = CMP[c.t][1];
  if (c.t === 'new') return <Text c={col} inherit>New since {dayOf(cmpDate)}</Text>;
  if (c.t === 'conq') return <div><Text span c={col} inherit>Conquered</Text> from {c.from} · pop {c.pop} → {v.pop}</div>;
  return <div><Text span c={col} inherit>{CMP[c.t][0]}</Text> since {dayOf(cmpDate)}: {c.pop} → {v.pop} ({c.d! > 0 ? '+' : '−'}{Math.abs(c.d!)})</div>;
}

/** Keep the map on screen: centred along an axis where it is smaller than the view, otherwise within a small margin. */
function clamp(v: View) {
  const M = 40, W = N * v.scale;
  v.ox = W <= v.w - 2 * M ? (v.w - W) / 2 : Math.min(M, Math.max(v.w - M - W, v.ox));
  v.oy = W <= v.h - 2 * M ? (v.h - W) / 2 : Math.min(M, Math.max(v.h - M - W, v.oy));
}
function fit(v: View) { v.scale = (Math.min(v.w, v.h) / N) * 0.97; v.ox = (v.w - N * v.scale) / 2; v.oy = (v.h - N * v.scale) / 2; }

interface TipHandle { show: (x: number, y: number, content: ReactNode) => void; hide: () => void }
const MapTip = forwardRef<TipHandle>(function MapTip(_, ref) {
  const [tip, setTip] = useState<{ x: number; y: number; content: ReactNode } | null>(null);
  const el = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => ({ show: (x, y, content) => setTip({ x, y, content }), hide: () => setTip(null) }), []);
  // keep it inside the map box
  useEffect(() => {
    const d = el.current, p = d?.parentElement; if (!d || !p || !tip) return;
    let tx = tip.x + 14, ty = tip.y + 14;
    if (tx + d.offsetWidth > p.clientWidth - 4) tx = tip.x - 14 - d.offsetWidth;
    if (ty + d.offsetHeight > p.clientHeight - 4) ty = tip.y - 14 - d.offsetHeight;
    d.style.left = Math.max(4, tx) + 'px'; d.style.top = Math.max(4, ty) + 'px';
  });
  if (!tip) return null;
  return (
    <Paper ref={el} shadow="md" p={8} withBorder pos="absolute" fz="xs" maw={360} style={{ pointerEvents: 'none', zIndex: 5, whiteSpace: 'pre-line', lineHeight: 1.45 }}>
      {tip.content}
    </Paper>
  );
});
