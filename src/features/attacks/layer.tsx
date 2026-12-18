// The attack plan on the map: an arrow per send (sender → target) in the send's kind colour, fakes dashed,
// and a ring on each target. Optionally only one landing's sends.
import { useMemo } from 'react';
import { xyKey } from '../../lib/format';
import { toScreen, type MapLayer, type View } from '../../map/render';
import { KIND_COL } from './model';
import { useAttack } from './state';

export function useAttackLayer(): MapLayer | null {
  const atk = useAttack(s => s.atk);
  return useMemo(() => {
    if (!atk.map || !atk.s.length) return null;
    const D = atk.mode === 'defence', A = new Map(atk.a.map(a => [xyKey(a[0], a[1]), a])), T = new Map(atk.t.map(t => [xyKey(t[0], t[1]), t]));
    const list = atk.s.filter(s => !atk.ml || s.l === atk.ml);
    const draw = (ctx: CanvasRenderingContext2D, v: View) => {
      const scale = v.scale, tk = new Map<string, string>();
      ctx.save(); ctx.lineCap = 'round';
      for (const s of list) {
        const [ak, tkey] = s.k.split('>'), a = A.get(ak), t = T.get(tkey); if (!a || !t) continue;
        const kind = D ? 'support' : s.c;
        if (tk.get(tkey) !== 'real' && tk.get(tkey) !== 'support') tk.set(tkey, kind);
        const [x1, y1] = toScreen(v, a[0], a[1]), [x2, y2] = toScreen(v, t[0], t[1]), col = KIND_COL[kind];
        const ang = Math.atan2(y2 - y1, x2 - x1), hl = Math.max(7, Math.min(14, scale * 1.2)), r = Math.max(3, scale * 0.6);
        const ex = x2 - Math.cos(ang) * r, ey = y2 - Math.sin(ang) * r;
        ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.setLineDash(kind === 'fake' ? [6, 4] : []); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(ex, ey);
        ctx.lineTo(ex - hl * Math.cos(ang - 0.4), ey - hl * Math.sin(ang - 0.4)); ctx.lineTo(ex - hl * Math.cos(ang + 0.4), ey - hl * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fill();
      }
      for (const t of atk.t) {
        const [x, y] = toScreen(v, t[0], t[1]), k = tk.get(xyKey(t[0], t[1])) as keyof typeof KIND_COL | undefined;
        ctx.strokeStyle = k ? KIND_COL[k] : 'rgba(160,160,160,.8)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, Math.max(5, scale * 0.9), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    };
    return { draw };
  }, [atk]);
}
