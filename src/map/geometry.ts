// Region outlines on the 401×401 tile grid: rasterised from the official SVG paths, corrected by the villages
// (ground truth), with a label anchor and a colour per region. Runs once at start.
import { hslToRgb } from './colors';
import type { Region, Village } from '../data/world';

export const N = 401, MIN = -200;
const S = N / 185;   // the outline paths are drawn on a 185-unit canvas

export interface Geometry {
  grid: Int16Array; anchor: ({ d: number; row: number; col: number } | null)[]; area: number[];
  colors: string[]; rgb: number[][]; counts: number[]; accuracy: { agree: number; checked: number };
}

export function buildRegions(REG: Region[], villages: Village[]): Geometry {
  const V = villages.map(v => [v.x, v.y, v.r] as const);
  const NR = REG.length;
  const colors = REG.map((_, i) => {
    const h = (i * 137.508) % 360, s = 45 + (i % 3) * 12, l = 42 + ((i * 7) % 4) * 6;
    return `hsl(${h.toFixed(1)},${s}%,${l}%)`;
  });
  const rgb = colors.map(hslToRgb);
  const counts: number[] = new Array(NR).fill(0);
  for (const [, , r] of V) if (r >= 0) counts[r]++;

  // ----- rasterise the official region outlines -----
  const grid = new Int16Array(N * N).fill(-1);   // index = row*N+col, row 0 = y 200 (north)
  {
    const oc = document.createElement('canvas'); oc.width = N; oc.height = N;
    const octx = oc.getContext('2d', { willReadFrequently: true })!;
    REG.forEach((reg, r) => {
      octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, N, N);
      octx.setTransform(S, 0, 0, S, 0, 0); octx.fillStyle = '#000';
      for (const d of reg.d) octx.fill(new Path2D(d), 'evenodd');
      const px = octx.getImageData(0, 0, N, N).data;
      for (let i = 0; i < N * N; i++) if (px[i * 4 + 3] >= 128) grid[i] = r;
    });
  }
  // close hairline gaps between neighbouring outlines (does not grow into open sea)
  for (let pass = 0; pass < 2; pass++) {
    const g2 = grid.slice();
    for (let row = 1; row < N - 1; row++) for (let col = 1; col < N - 1; col++) {
      const i = row * N + col; if (grid[i] >= 0) continue;
      const c: Record<number, number> = {}; let best = -1, bc = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const r = grid[i + dy * N + dx]; if (r < 0) continue; c[r] = (c[r] || 0) + 1; if (c[r] > bc) { bc = c[r]; best = r; } }
      if (bc >= 5) g2[i] = best;
    }
    grid.set(g2);
  }
  // check against the server's own village list, then let villages override (they are ground truth)
  let agree = 0, nVil = 0;
  for (const [x, y, r] of V) {
    if (r < 0) continue;
    const i = (200 - y) * N + (x - MIN); nVil++;
    if (grid[i] === r) { agree++; continue; }
    // The outline is a smoothed drawing, so a few villages sit 1-3 tiles outside their region.
    // Repaint the shortest tile path from the village back to its region, so the correction joins
    // the region instead of leaving a lone coloured tile that looks like a village dot.
    const prev = new Map<number, number>([[i, -1]]); let q = [i], found = -1;
    for (let d = 0; d < 6 && found < 0 && q.length; d++) {
      const nq: number[] = [];
      for (const j of q) {
        const row = (j / N) | 0, col = j % N;
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const rr = row + dr, cc = col + dc;
          if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
          const k = rr * N + cc; if (prev.has(k)) continue;
          prev.set(k, j); if (grid[k] === r) { found = k; break; }
          nq.push(k);
        }
        if (found >= 0) break;
      }
      q = nq;
    }
    if (found < 0) continue;   // far from its outline (rare): leave the map alone; the tooltip still shows the village's own region
    for (let j = prev.get(found)!; j !== -1; j = prev.get(j)!) grid[j] = r;
  }
  // Merge tiny leftover slivers (no village on them) into the region around them, so the map has no
  // stray single-tile specks that could be mistaken for village markers.
  {
    const hasV = new Uint8Array(N * N); for (const [x, y] of V) hasV[(200 - y) * N + (x - MIN)] = 1;
    const seen = new Uint8Array(N * N), D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < N * N; i++) {
      if (seen[i] || grid[i] < 0) continue;
      const r = grid[i], comp = [i], st = [i]; seen[i] = 1; let vil = false;
      while (st.length) {
        const j = st.pop()!; if (hasV[j]) vil = true;
        const row = (j / N) | 0, col = j % N;
        for (const [dr, dc] of D4) {
          const rr = row + dr, cc = col + dc; if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
          const k = rr * N + cc;
          if (!seen[k] && grid[k] === r) { seen[k] = 1; st.push(k); comp.push(k); }
        }
      }
      if (comp.length > 3 || vil) continue;
      const c: Record<number, number> = {}; let best = -1, bc = 0;
      for (const j of comp) {
        const row = (j / N) | 0, col = j % N;
        for (const [dr, dc] of D4) {
          const rr = row + dr, cc = col + dc; if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
          const n = grid[rr * N + cc];
          if (n < 0 || n === r) continue;
          c[n] = (c[n] || 0) + 1; if (c[n] > bc) { bc = c[n]; best = n; }
        }
      }
      if (best >= 0) for (const j of comp) grid[j] = best;
    }
  }

  // ----- label anchor: the interior tile furthest from the border, per region -----
  const dist = new Int16Array(N * N);
  {
    const q: number[] = [];
    for (let row = 0; row < N; row++) for (let col = 0; col < N; col++) {
      const i = row * N + col, r = grid[i]; if (r < 0) continue;
      let edge = row == 0 || col == 0 || row == N - 1 || col == N - 1;
      if (!edge) edge = grid[i - 1] !== r || grid[i + 1] !== r || grid[i - N] !== r || grid[i + N] !== r;
      if (edge) { dist[i] = 1; q.push(i); } else dist[i] = 0;
    }
    for (let h = 0; h < q.length; h++) {
      const i = q[h], r = grid[i];
      for (const j of [i - 1, i + 1, i - N, i + N]) if (j >= 0 && j < N * N && grid[j] === r && dist[j] === 0) { dist[j] = dist[i] + 1; q.push(j); }
    }
  }
  const anchor: Geometry['anchor'] = new Array(NR).fill(null), area: number[] = new Array(NR).fill(0);
  for (let i = 0; i < N * N; i++) {
    const r = grid[i]; if (r < 0) continue;
    area[r]++;
    if (!anchor[r] || dist[i] > anchor[r]!.d) anchor[r] = { d: dist[i], row: Math.floor(i / N), col: i % N };
  }
  return { grid, anchor, area, colors, rgb, counts, accuracy: { agree, checked: nVil } };
}
