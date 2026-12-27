// Turns a short description ("two floors, flat roof, faces the road") into a voxel grid.
import { hash2 } from '../engine/util.js';

class Grid {
  constructor(nx, ny, nz) { this.nx = nx; this.ny = ny; this.nz = nz; this.g = new Uint8Array(nx * ny * nz); }
  set(x, y, z, m) { if (x >= 0 && y >= 0 && z >= 0 && x < this.nx && y < this.ny && z < this.nz) this.g[x + y * this.nx + z * this.nx * this.ny] = m; }
  get(x, y, z) { return this.g[x + y * this.nx + z * this.nx * this.ny]; }
  box(x0, y0, z0, x1, y1, z1, m) { for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, z, m); }
}

const F = 7; // voxels per storey: six of wall, one of slab

// w/d in metres
export function house({ w = 12, d = 10, floors = 2, wall = 1, seed = 1, hut = true, clutter = true, inner = true, ...rest }) {
  const X = Math.round(w * 2), Z = Math.round(d * 2), roof = floors * F, G = new Grid(X, roof + 8, Z), R = (n) => hash2(seed * 31 + n, seed * 17 + 3);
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
  // parapet with a worn top edge
  for (let x = 0; x < X; x++) for (const z of [0, Z - 1]) { G.set(x, roof, z, 8); if (R(x + z * 3 + 200) > 0.2) G.set(x, roof + 1, z, 8); }
  for (let z = 0; z < Z; z++) for (const x of [0, X - 1]) { G.set(x, roof, z, 8); if (R(z + x * 3 + 300) > 0.2) G.set(x, roof + 1, z, 8); }
  if (hut) { const hx = R(7) > 0.5 ? 2 : X - 8; G.box(hx, roof, 2, hx + 5, roof + 4, 6, wall); G.box(hx + 1, roof, 3, hx + 4, roof + 3, 5, 0); G.box(hx, roof + 5, 2, hx + 5, roof + 5, 6, 2); G.box(hx + 2, roof, 6, hx + 3, roof + 3, 6, 0); }
  if (clutter) { const tx = R(8) > 0.5 ? 3 : X - 6; G.box(tx, roof, Z - 6, tx + 2, roof + 2, Z - 4, 7); G.box(X >> 1, roof, Z >> 1, (X >> 1) + 1, roof + 1, (Z >> 1) + 1, 7); }
  return { ...rest, nx: G.nx, ny: G.ny, nz: G.nz, grid: G.g };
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
