import { CFG } from '../config.js';
import { distPath } from './terrain.js';

const C = 2, N = CFG.mapSize / C, HALF = CFG.mapSize / 2; // two-metre cells

// A flow field: every cell knows which way leads to the house. Hundreds of men can share one.
export class Nav {
  constructor(G, goal) { this.G = G; this.goal = goal; this.cuts = []; this.block = new Uint8Array(N * N); this.cost = new Float32Array(N * N); this.dirty = true; this.wait = 0; this.route = { goal: null, cost: new Float32Array(N * N) }; }
  idx(x, z) { const i = Math.floor((x + HALF) / C), j = Math.floor((z + HALF) / C); return i < 0 || j < 0 || i >= N || j >= N ? -1 : i + j * N; }
  blocked(x, z) { const i = this.idx(x, z); return i < 0 || this.block[i] > 0; }
  update(dt) { this.wait -= dt; if (this.dirty && this.wait <= 0) { this.rebuild(); this.dirty = this.moved = false; this.wait = 1.2; } else if (this.moved && this.wait <= 0) { this.flood(this.goal, this.cost); this.moved = false; this.wait = 0.8; } }
  setRoute(goal) { this.route.goal = goal; this.flood(goal, this.route.cost); }
  rebuild() {
    const B = this.block; B.fill(0);
    for (const b of this.G.structures.list) {
      if (!b.count) continue; const x0 = Math.floor((b.x - b.R + HALF) / C), x1 = Math.ceil((b.x + b.R + HALF) / C), z0 = Math.floor((b.z - b.R + HALF) / C), z1 = Math.ceil((b.z + b.R + HALF) / C);
      for (let j = Math.max(0, z0); j <= Math.min(N - 1, z1); j++) for (let i = Math.max(0, x0); i <= Math.min(N - 1, x1); i++) {
        const x = i * C - HALF, z = j * C - HALF; let n = 0; for (let a = 0.25; a < 2; a += 0.5) for (let c = 0.25; c < 2; c += 0.5) if (b.solid(x + a, b.y + 0.75, z + c)) n++;
        if (n > 1) B[i + j * N] = 1;
      }
    }
    const M = this.G.map; if (M.river) { if (!this.wetCells) { this.wetCells = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + 0.5) * C - HALF, z = (j + 0.5) * C - HALF; if (distPath(M.river.pts, x, z) < M.river.w * 0.5 && !M.roads.some((r) => distPath(r.pts, x, z) < r.w * 0.5 + 0.8)) this.wetCells.push(i + j * N); } } for (const i of this.wetCells) B[i] = 1; for (const c of this.cuts) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (Math.hypot((i + 0.5) * C - HALF - c.x, (j + 0.5) * C - HALF - c.z) < c.r) B[i + j * N] = 1; }
    for (const p of this.G.props?.solid || []) { const i = this.idx(p.x, p.z); if (i >= 0) B[i] = 1; }
    this.flood(this.goal, this.cost); if (this.route.goal) this.flood(this.route.goal, this.route.cost);
  }
  flood(g, K) { // Dijkstra with a bucket queue
    const B = this.block; K.fill(1e9); const Q = []; const push = (i, c) => { K[i] = c; const q = Math.round(c * 2); (Q[q] ||= []).push(i); };
    const r = Math.ceil((g.R + 2) / C); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const id = this.idx(g.x + i * C, g.z + j * C); if (id >= 0 && !B[id]) push(id, 0); }
    for (let q = 0; q < Q.length; q++) { const l = Q[q]; if (!l) continue; for (let n = 0; n < l.length; n++) { const i = l[n]; if (Math.round(K[i] * 2) !== q) continue; const x = i % N, z = (i / N) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dz) continue; const X = x + dx, Z = z + dz; if (X < 0 || Z < 0 || X >= N || Z >= N) continue; const k = X + Z * N; if (B[k] || (dx && dz && (B[x + Z * N] || B[X + z * N]))) continue; const c = K[i] + (dx && dz ? 1.414 : 1); if (c < K[k] - 0.01) push(k, c); } } }
  }
  // Unit direction towards the goal, written into out.
  dir(x, z, out, K = this.cost, g = this.goal) {
    const i = this.idx(x, z); let bx = -x, bz = -z; if (i >= 0) { const cx = i % N, cz = (i / N) | 0; let best = this.block[i] ? 1e9 : K[i]; const o = best; let f = false;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const X = cx + dx, Z = cz + dz; if (X < 0 || Z < 0 || X >= N || Z >= N) continue; const c = K[X + Z * N]; if (c < best) { best = c; bx = (X + 0.5) * C - HALF - x; bz = (Z + 0.5) * C - HALF - z; f = true; } } if (!f && o > 1e8) { bx = g.x - x; bz = g.z - z; } }
    const l = Math.hypot(bx, bz) || 1; out.x = bx / l; out.z = bz / l; return out;
  }
}
