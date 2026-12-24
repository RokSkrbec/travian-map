// Trade routes on the map: a line per route (offset to its right, so routes both ways stay apart), a ring on every
// village a route starts or ends at, and a marker per group of merchants on the road (a pie of what it carries).
import { useEffect, useMemo, useState } from 'react';
import { useStored } from '../../data/storage';
import { fmt, hms } from '../../lib/format';
import { toScreen, type MapLayer, type View } from '../../map/render';
import { RES, active, clockOf, loadTrade, trips, type Trip } from './model';
import { useFindTargets } from './targets';

export function useTradeLayer(): MapLayer | null {
  const [trd, setTrd] = useStored('trade', loadTrade);
  useFindTargets(trd, setTrd);
  const [tick, setTick] = useState(0);
  const on = !!trd.map && Object.keys(trd.v).length > 0;
  // the merchants move: redraw every 2 s
  useEffect(() => { if (!on) return; const t = setInterval(() => setTick(x => x + 1), 2000); return () => clearInterval(t); }, [on]);

  return useMemo(() => {
    if (!on) return null;
    const { clock } = clockOf(trd.tz);
    let hits: { x: number; y: number; r: number; t: Trip }[] = [];
    const draw = (ctx: CanvasRenderingContext2D, v: View) => {
      hits = [];
      const scale = v.scale, P = (k: string) => { const [x, y] = k.split('|').map(Number); return toScreen(v, x, y); };
      const off = Math.max(2, Math.min(6, scale * 0.35)), seg: Record<string, number[]> = {};
      ctx.save(); ctx.lineCap = 'round';
      for (const sk in trd.v) for (const r of trd.v[sk].routes) {
        if (!r.to || r.to === sk || !r.rows.some(active)) continue;
        const [a, b] = P(sk), [c, d] = P(r.to), L = Math.hypot(c - a, d - b) || 1, nx = (-(d - b) / L) * off, ny = ((c - a) / L) * off;
        const x1 = a + nx, y1 = b + ny, x2 = c + nx, y2 = d + ny, ang = Math.atan2(y2 - y1, x2 - x1), rr = Math.max(4, scale * 0.7), hl = Math.max(6, Math.min(11, scale));
        const ex = x2 - Math.cos(ang) * rr, ey = y2 - Math.sin(ang) * rr; seg[sk + '>' + r.to] = [x1, y1, x2, y2];
        ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.strokeStyle = 'rgba(95,205,210,.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.fillStyle = 'rgba(95,205,210,.95)'; ctx.beginPath(); ctx.moveTo(ex, ey);
        ctx.lineTo(ex - hl * Math.cos(ang - 0.45), ey - hl * Math.sin(ang - 0.45)); ctx.lineTo(ex - hl * Math.cos(ang + 0.45), ey - hl * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fill();
      }
      const ends = new Set<string>();
      for (const sk in trd.v) for (const r of trd.v[sk].routes) if (r.to && r.rows.some(active)) { ends.add(sk); ends.add(r.to); }
      for (const k of ends) {
        const [x, y] = P(k), rr = Math.max(5, scale * 0.75);
        ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(95,205,210,.95)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.stroke();
      }
      const R = Math.max(5, Math.min(12, scale * 0.45));
      for (const t of trips(trd, Date.now())) {
        const s = seg[t.sk + '>' + t.r.to]; if (!s) continue;
        const f = t.out ? t.f : 1 - t.f, x = s[0] + (s[2] - s[0]) * f, y = s[1] + (s[3] - s[1]) * f;
        if (t.out) {
          const tot = t.row[0] + t.row[1] + t.row[2] + t.row[3] || 1; let a0 = -Math.PI / 2;
          for (let k = 0; k < 4; k++) { if (!t.row[k]) continue; const a1 = a0 + (t.row[k] / tot) * Math.PI * 2; ctx.fillStyle = RES[k][1]; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, R, a0, a1); ctx.closePath(); ctx.fill(); a0 = a1; }
          ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.arc(x, y, R * 0.7, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
        }
        hits.push({ x, y, r: t.out ? R : R * 0.7, t });
      }
      ctx.restore();
    };
    const hit = (mx: number, my: number) => {
      const now = Date.now(), found = hits.filter(h => Math.hypot(h.x - mx, h.y - my) <= h.r + 3);
      if (!found.length) return null;
      return (
        <>
          {found.slice(0, 4).map(({ t }, i) => {
            const S = trd.v[t.sk], load = t.row.slice(0, 4).map((n, k) => (n ? `${fmt(n)} ${RES[k][0].toLowerCase()}` : '')).filter(Boolean).join(', ') || 'nothing';
            const a = t.dep + t.T, b = t.dep + 2 * t.T;
            return (
              <div key={i} style={{ marginTop: i ? 8 : 0 }}>
                {t.out ? <>
                  <div><b>Merchants → {t.r.name}</b></div>
                  <div>from {S.name} ({t.sk})</div>
                  <div>{t.row[5] || '?'} merchants carrying {load}</div>
                  <div>left {clock(t.dep)} · arrives <b>{clock(a)}</b> server time (in {hms((a - now) / 1000)})</div>
                  <div>your time {new Date(a).toLocaleTimeString('en-GB')}</div>
                </> : <>
                  <div><b>Merchants returning → {S.name}</b></div>
                  <div>delivered {load} to {t.r.name} at {clock(a)}</div>
                  <div>{t.row[5] || '?'} merchants, empty · back <b>{clock(b)}</b> server time (in {hms((b - now) / 1000)})</div>
                </>}
              </div>
            );
          })}
          {found.length > 4 && <div style={{ marginTop: 8 }}>+{found.length - 4} more here</div>}
        </>
      );
    };
    return { draw, hit };
  }, [on, trd, tick]); // eslint-disable-line react-hooks/exhaustive-deps
}
