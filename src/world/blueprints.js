// Turns a short description ("two floors, flat roof, faces the road") into a voxel grid.
import { hash2 } from '../engine/util.js';

class Grid {
  constructor(nx, ny, nz) { this.nx = nx; this.ny = ny; this.nz = nz; this.g = new Uint8Array(nx * ny * nz); }
  set(x, y, z, m) { if (x >= 0 && y >= 0 && z >= 0 && x < this.nx && y < this.ny && z < this.nz) this.g[x + y * this.nx + z * this.nx * this.ny] = m; }
  get(x, y, z) { return this.g[x + y * this.nx + z * this.nx * this.ny]; }
  box(x0, y0, z0, x1, y1, z1, m) { for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, z, m); }
}

const F = 7; // voxels per storey: six of wall, one of slab

// Pitched roof with the ridge along x, sitting on walls that stop at height H. Ends are filled in with `wall`.
function gable(G, X, Z, H, wall) {
  for (let z = 0; z < Z; z++) { const y = H + (Math.min(z, Z - 1 - z) >> 1); G.box(0, H, z, 0, y, z, wall); G.box(X - 1, H, z, X - 1, y, z, wall); G.box(0, Math.max(H, y), z, X - 1, y + 1, z, 11); }
}

// Timber barn: big doors at both long sides' middle, hay loft posts inside.
export function barn({ w = 18, d = 12, h = 5, ...rest }) {
  const X = Math.round(w * 2), Z = Math.round(d * 2), H = Math.round(h * 2), G = new Grid(X, H + (Z >> 2) + 3, Z);
  G.box(0, 0, 0, X - 1, H - 1, 0, 12); G.box(0, 0, Z - 1, X - 1, H - 1, Z - 1, 12); G.box(0, 0, 0, 0, H - 1, Z - 1, 12); G.box(X - 1, 0, 0, X - 1, H - 1, Z - 1, 12); gable(G, X, Z, H, 12);
  for (let x = 6; x < X - 4; x += 7) for (const z of [Math.round(Z * 0.3), Math.round(Z * 0.7)]) G.box(x, 0, z, x, H + (Math.min(z, Z - 1 - z) >> 1) - 1, z, 4);
  const c = X >> 1; for (const z of [0, Z - 1]) { G.box(c - 4, 0, z, c + 4, 6, z, 0); for (const x of [6, X - 8]) G.box(x, 5, z, x + 1, 6, z, 5); }
  return { ...rest, ridge: 'x', nx: G.nx, ny: G.ny, nz: G.nz, grid: G.g };
}

// Long glasshouse: thin frame, glass everywhere, open ends.
export function greenhouse({ len = 20, w = 8, h = 2.5, ...rest }) {
  const X = Math.round(len * 2), Z = Math.round(w * 2), H = Math.round(h * 2), G = new Grid(X, H + (Z >> 2) + 3, Z);
  gable(G, X, Z, H, 13); for (let i = 0; i < G.g.length; i++) if (G.g[i]) G.g[i] = 13;
  G.box(0, 0, 0, X - 1, H - 1, 0, 13); G.box(0, 0, Z - 1, X - 1, H - 1, Z - 1, 13); G.box(0, 0, 0, 0, H - 1, Z - 1, 13); G.box(X - 1, 0, 0, X - 1, H - 1, Z - 1, 13); G.box(0, 0, 0, X - 1, 0, 0, 2); G.box(0, 0, Z - 1, X - 1, 0, Z - 1, 2);
  for (let x = 0; x < X; x += 8) for (const z of [0, Z - 1]) G.box(x, 0, z, x, H, z, 9);
  for (const x of [0, X - 1]) G.box(x, 0, (Z >> 1) - 1, x, 4, (Z >> 1) + 1, 0); for (const z of [4, Z - 5]) for (let x = 2; x < X - 2; x++) if (x % 9) G.set(x, 0, z, 4); // beds
  return { ...rest, ridge: 'x', nx: G.nx, ny: G.ny, nz: G.nz, grid: G.g };
}

// Grain silo with a stepped cap.
export function silo({ r = 3, h = 11, ...rest }) {
  const N = Math.round(r * 4), H = h * 2, C = 4, G = new Grid(N, H + C, N), c = (N - 1) / 2; for (let y = 0; y < H + C; y++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const d = Math.hypot(x - c, z - c), lim = y < H ? c + 0.4 : (c + 0.4) * (1 - (y - H + 0.5) / (C + 0.5)); if (d < lim && (y >= H || d > c - 0.9)) G.set(x, y, z, y % 6 === 5 && y < H ? 7 : 10); }
  return { ...rest, nx: G.nx, ny: G.ny, nz: G.nz, grid: G.g };
}

// w/d in metres
export function house({ w = 12, d = 10, floors = 2, wall = 1, seed = 1, hut = true, clutter = true, inner = true, shop = false, pitched = false, ...rest }) {
  const X = Math.round(w * 2), Z = Math.round(d * 2), roof = floors * F, G = new Grid(X, pitched ? roof + (Z >> 2) + 4 : roof + 8, Z), R = (n) => hash2(seed * 31 + n, seed * 17 + 3);
  for (let f = 0; f < floors; f++) {
    const y = f * F; G.box(0, y, 0, X - 1, y + F - 2, 0, wall); G.box(0, y, Z - 1, X - 1, y + F - 2, Z - 1, wall); G.box(0, y, 0, 0, y + F - 2, Z - 1, wall); G.box(X - 1, y, 0, X - 1, y + F - 2, Z - 1, wall);
    G.box(0, y + F - 1, 0, X - 1, y + F - 1, Z - 1, 2);
    for (const cx of [0, X - 1]) for (const cz of [0, Z - 1]) G.box(cx, y, cz, cx, y + F - 1, cz, 9);
    if (inner) { const ix = Math.round(X * (0.4 + 0.2 * R(0))); G.box(ix, y, 1, ix, y + F - 2, Z - 2, wall); G.box(ix, y, (Z >> 1) - 1, ix, y + 4, Z >> 1, 0); if (X > 26) { const iz = Z >> 1; G.box(1, y, iz, ix - 1, y + F - 2, iz, wall); G.box(3, y, iz, 4, y + 4, iz, 0); } }
    const win = (along, fixed, axis, k) => { const m = R(k + f * 50 + 9) < 0.12 ? 6 : 5; for (let a = 0; a < 2; a++) for (let h = 2; h < 5; h++) axis ? G.set(fixed, y + h, along + a, m) : G.set(along + a, y + h, fixed, m); };
    let k = 0; for (let x = 3; x < X - 4; x += 5) { if (R(k) > 0.15) win(x, 0, 0, k); if (R(k + 20) > 0.15) win(x, Z - 1, 0, k + 20); k++; }
    for (let z = 3; z < Z - 4; z += 5) { if (R(k) > 0.2) win(z, 0, 1, k); if (R(k + 20) > 0.2) win(z, X - 1, 1, k + 20); k++; }
  }
  const dx = Math.round(X * 0.5) - 1; G.box(dx, 0, Z - 1, dx + 2, 4, Z - 1, 4);
  if (shop) { G.box(2, 0, Z - 1, X - 3, 4, Z - 1, 0); for (let x = 2; x < X - 3; x += 6) G.box(x, 0, Z - 1, x, 4, Z - 1, 9); } // open front
  if (pitched) { gable(G, X, Z, roof, wall); const c = R(5) > 0.5 ? 3 : X - 5; G.box(c, roof, (Z >> 1) - 1, c + 1, G.ny - 1, Z >> 1, 3); return { ...rest, roof, ridge: 'x', nx: G.nx, ny: G.ny, nz: G.nz, grid: G.g }; }
  // parapet with a worn top edge
  for (let x = 0; x < X; x++) for (const z of [0, Z - 1]) { G.set(x, roof, z, 8); if (R(x + z * 3 + 200) > 0.2) G.set(x, roof + 1, z, 8); }
  for (let z = 0; z < Z; z++) for (const x of [0, X - 1]) { G.set(x, roof, z, 8); if (R(z + x * 3 + 300) > 0.2) G.set(x, roof + 1, z, 8); }
  if (hut) { const hx = R(7) > 0.5 ? 2 : X - 8; G.box(hx, roof, 2, hx + 5, roof + 4, 6, wall); G.box(hx + 1, roof, 3, hx + 4, roof + 3, 5, 0); G.box(hx, roof + 5, 2, hx + 5, roof + 5, 6, 2); G.box(hx + 2, roof, 6, hx + 3, roof + 3, 6, 0); }
  if (clutter) { const tx = R(8) > 0.5 ? 3 : X - 6; G.box(tx, roof, Z - 6, tx + 2, roof + 2, Z - 4, 7); G.box(X >> 1, roof, Z >> 1, (X >> 1) + 1, roof + 1, (Z >> 1) + 1, 7); }
  return { ...rest, roof, nx: G.nx, ny: G.ny, nz: G.nz, grid: G.g };
}

// Big single-storey shed with a sheet roof.
export function shed({ w = 18, d = 11, h = 5, seed = 1, ...rest }) {
  const X = Math.round(w * 2), Z = Math.round(d * 2), H = h * 2, G = new Grid(X, H + 1, Z);
  G.box(0, 0, 0, X - 1, H - 1, 0, 3); G.box(0, 0, Z - 1, X - 1, H - 1, Z - 1, 3); G.box(0, 0, 0, 0, H - 1, Z - 1, 3); G.box(X - 1, 0, 0, X - 1, H - 1, Z - 1, 3);
  for (let x = 0; x < X; x += 6) { G.box(x, 0, 0, x, H - 1, 0, 9); G.box(x, 0, Z - 1, x, H - 1, Z - 1, 9); if (x > 0 && x < X - 4) G.box(x, 0, Z >> 1, x, H - 1, Z >> 1, 9); }
  G.box(0, H, 0, X - 1, H, Z - 1, 7); G.box((X >> 1) - 4, 0, Z - 1, (X >> 1) + 4, 7, Z - 1, 0); for (let x = 4; x < X - 4; x += 6) G.box(x, 6, 0, x + 2, 7, 0, 5);
  return { ...rest, nx: G.nx, ny: G.ny, nz: G.nz, grid: G.g };
}

// Straight garden wall, `len` metres long.
export function wall({ len = 12, h = 2.5, gap = null, ...rest }) {
  const X = Math.round(len * 2), H = Math.round(h * 2), G = new Grid(X, H, 1); G.box(0, 0, 0, X - 1, H - 1, 0, 1);
  for (let x = 0; x < X; x += 7) G.box(x, 0, 0, x, H - 1, 0, 9); if (gap) G.box(gap[0], 0, 0, gap[1], H - 1, 0, 0);
  return { ...rest, wall: true, nx: G.nx, ny: G.ny, nz: G.nz, grid: G.g };
}

// Two house blocks meeting at a corner, one storey lower on the wing.
export function ell({ w = 15, d = 13, seed = 1, ...rest }) {
  const a = house({ w, d: d * 0.5, floors: 2, seed, hut: false }), b = house({ w: w * 0.45, d, floors: 1, seed: seed + 40, hut: false }), G = new Grid(a.nx, a.ny, b.nz);
  for (const s of [b, a]) for (let z = 0; z < s.nz; z++) for (let y = 0; y < s.ny; y++) for (let x = 0; x < s.nx; x++) { const m = s.grid[x + y * s.nx + z * s.nx * s.ny]; if (m) G.set(x, y, z, m); }
  return { ...rest, nx: G.nx, ny: G.ny, nz: G.nz, grid: G.g };
}

// Water tower: four legs, cross braces and a tank.
export function tower({ h = 9, ...rest }) {
  const H = h * 2, G = new Grid(9, H + 8, 9); for (const x of [1, 7]) for (const z of [1, 7]) G.box(x, 0, z, x, H, z, 9);
  for (let y = 5; y < H; y += 6) { G.box(1, y, 1, 7, y, 1, 7); G.box(1, y, 7, 7, y, 7, 7); G.box(1, y, 1, 1, y, 7, 7); G.box(7, y, 1, 7, y, 7, 7); }
  G.box(0, H, 0, 8, H, 8, 7); for (let y = H + 1; y < H + 7; y++) for (let z = 0; z < 9; z++) for (let x = 0; x < 9; x++) { const r = Math.hypot(x - 4, z - 4); if (r < 4.5 && (r > 3.4 || y === H + 6)) G.set(x, y, z, 10); }
  return { ...rest, nx: G.nx, ny: G.ny, nz: G.nz, grid: G.g };
}

// Steel fuel tank. Goes up when holed.
export function tank({ r = 5, h = 7, ...rest }) {
  const N = Math.round(r * 4), H = h * 2, G = new Grid(N, H + 1, N), c = (N - 1) / 2; for (let y = 0; y <= H; y++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const d = Math.hypot(x - c, z - c); if (d < c + 0.4 && (d > c - 0.9 || y === H)) G.set(x, y, z, y === H ? 7 : y % 5 === 4 ? 7 : 10); }
  return { ...rest, fuel: true, nx: G.nx, ny: G.ny, nz: G.nz, grid: G.g };
}

// Shipping containers, stacked `n` high.
export function container({ len = 6, n = 1, ...rest }) {
  const X = len * 2, G = new Grid(X, 5 * n, 5); for (let k = 0; k < n; k++) { G.box(0, k * 5, 0, X - 1, k * 5 + 4, 4, 10); G.box(1, k * 5 + 1, 1, X - 2, k * 5 + 3, 3, 0); for (const x of [0, X - 1]) for (const z of [0, 4]) G.box(x, k * 5, z, x, k * 5 + 4, z, 9); }
  return { ...rest, crate: true, nx: G.nx, ny: G.ny, nz: G.nz, grid: G.g };
}
