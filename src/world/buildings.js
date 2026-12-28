import * as THREE from 'three';
import { lambert } from '../engine/sensor.js';
import { RAPIER, GRP } from '../engine/physics.js';
import { hash3, clamp, rand } from '../engine/util.js';
import { noiseTexture } from './terrain.js';

export const VS = 0.5; // voxel edge, metres

//            r    g    b    toughness  heat
export const MATS = [null,
  { c: [178, 158, 126], t: 1.0, h: 0.34 },  // 1 plaster
  { c: [140, 134, 124], t: 1.25, h: 0.30 }, // 2 slab
  { c: [150, 104, 78], t: 1.0, h: 0.34 },   // 3 brick
  { c: [88, 66, 46], t: 0.7, h: 0.26 },     // 4 wood
  { c: [40, 46, 52], t: 0.5, h: 0.42 },     // 5 window
  { c: [255, 196, 112], t: 0.5, h: 0.55 },  // 6 lit window
  { c: [112, 118, 120], t: 1.1, h: 0.46 },  // 7 sheet metal
  { c: [120, 104, 82], t: 1.0, h: 0.32 },   // 8 trim
  { c: [128, 122, 112], t: 1.9, h: 0.33 },  // 9 column
  { c: [158, 156, 150], t: 0.95, h: 0.36 }, // 10 painted steel
  { c: [86, 72, 66], t: 0.9, h: 0.25 },     // 11 pitched roof
  { c: [118, 106, 92], t: 0.8, h: 0.30 },   // 12 weatherboard
  { c: [122, 140, 142], t: 0.35, h: 0.40 }, // 13 greenhouse glass
];
// Patterns painted per material in the shader: planks, tiles, corrugation, panes. They fade out before they can shimmer.
const SKIN = { key: 'skin', vertexPars: 'varying vec3 vL, vNl; varying float vMat;\n', vertex: 'vL = position; vNl = normal; vMat = aHeat.z;', fragmentPars: 'varying vec3 vL, vNl; varying float vMat; uniform sampler2D tNoise;\n', fragment: `
  { float m = floor(vMat * 17.0 + 0.5); vec3 an = abs(vNl); vec2 st = an.y > 0.4 ? vL.xz : an.x > 0.5 ? vL.zy : vL.xy; vec4 nz = texture2D(tNoise, st * 0.09), nf = texture2D(tNoise, st * 0.42);
    float d = 0.80 + 0.30 * nz.r + 0.16 * (nf.g - 0.3), k = 0.0, fr = 0.0;
    if (m == 7.0 || m == 10.0) { k = st.x * 12.566; fr = 0.24; }                    // sheet: ribs
    else if (m == 12.0) { k = (an.y > 0.4 ? st.x : st.y) * 20.94; fr = 0.22; }      // boards
    else if (m == 11.0) { k = vL.y * 25.13; fr = 0.26; d *= 0.86 + 0.3 * nf.r; }     // tiles, row by row
    else if (m == 3.0) { k = st.y * 25.13; fr = 0.14; }                             // brick courses
    if (fr > 0.0) d *= 1.0 + fr * sin(k) * (1.0 - smoothstep(0.9, 2.6, fwidth(k)));
    if (m == 13.0) { vec2 g = abs(fract(st) - 0.5); d *= max(g.x, g.y) > 0.44 ? 1.5 : 0.55 + 0.5 * step(0.55, texture2D(tNoise, floor(st) * 0.137).g); }
    if (an.y < 0.4 && m < 4.0) d *= 1.0 - 0.22 * smoothstep(0.5, 0.75, texture2D(tNoise, vec2(st.x * 0.31, st.y * 0.02)).g); // rain streaks down the walls
    diffuseColor.rgb *= d * (1.0 - uWet * (an.y > 0.4 ? 0.3 : 0.15)); heat *= 0.86 + 0.16 * d; }` };

const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
// For each face: the four corners (counter-clockwise from outside) and the two tangent axes for AO.
const FACES = [
  { c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], u: 1, v: 2 }, { c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], u: 1, v: 2 },
  { c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], u: 0, v: 2 }, { c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], u: 0, v: 2 },
  { c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], u: 0, v: 1 }, { c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], u: 0, v: 1 }];

let material;
const tmpQ = [];

export class Building {
  constructor(G, spec) {
    this.G = G; this.spec = spec; this.name = spec.name; this.isHouse = !!spec.house; this.tough = 1;
    const { nx, ny, nz } = spec; this.nx = nx; this.ny = ny; this.nz = nz; this.sy = nx; this.sz = nx * ny; // index = x + y*nx + z*nx*ny
    this.yaw = spec.yaw || 0; this.cos = Math.cos(this.yaw); this.sin = Math.sin(this.yaw);
    this.x = spec.x; this.z = spec.z; this.y = spec.y || 0; this.hx = nx * VS / 2; this.hz = nz * VS / 2; this.h = ny * VS;
    this.R = Math.hypot(this.hx, this.hz); this.tint = spec.tint || [1, 1, 1];
    this.orig = spec.grid; this.grid = spec.grid.slice(); this.soot = new Uint8Array(this.grid.length); this.dist = new Uint8Array(this.grid.length);
    this.count = 0; for (const v of this.grid) if (v) this.count++; this.total = this.count;
    material ??= lambert({ vertexColors: true }, { attr: true, glow: true, extra: { ...SKIN, uniforms: { tNoise: { value: noiseTexture() } } } });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material); this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.position.set(this.x, this.y, this.z); this.mesh.rotation.y = this.yaw; G.scene.add(this.mesh);
    // Slabs may cantilever further than walls. Both limits start just above what the intact design needs.
    this.solve(); let slab = 0, wall = 0; for (let i = 0; i < this.grid.length; i++) if (this.grid[i] && this.dist[i] < 255) { if (isSlab(this.grid[i])) slab = Math.max(slab, this.dist[i]); else wall = Math.max(wall, this.dist[i]); }
    this.spanSlab = slab + 1; this.spanWall = wall + 1;
    this.addCollider(); this.build(); if (this.cap < this.faces * 1.35) { this.room = Math.ceil(this.faces * 1.45); this.build(); } this.dirty = false; this.pending = 0;
  }

  addCollider() {
    const v = [], g = this.grid; let i = 0;
    for (let z = 0; z < this.nz; z++) for (let y = 0; y < this.ny; y++) for (let x = 0; x < this.nx; x++, i++) if (g[i]) v.push(x, y, z);
    const w = this.G.physics.world; if (this.collider) w.removeCollider(this.collider, false); this.collider = null; if (!v.length) return;
    const o = this.toWorld(-this.hx, 0, -this.hz);
    this.collider = w.createCollider(RAPIER.ColliderDesc.voxels(new Int32Array(v), { x: VS, y: VS, z: VS }).setTranslation(o.x, o.y, o.z)
      .setRotation({ x: 0, y: Math.sin(this.yaw / 2), z: 0, w: Math.cos(this.yaw / 2) }).setFriction(0.8).setCollisionGroups(GRP.world));
  }

  reset() { this.blown = false; this.fuse = 0; this.grid.set(this.orig); this.soot.fill(0); this.count = this.total; this.addCollider(); this.build(); this.dirty = false; this.pending = 0; }

  // Local metres are centred in x/z with y=0 at the ground.
  toWorld(lx, ly, lz) { return { x: this.x + lx * this.cos + lz * this.sin, y: this.y + ly, z: this.z - lx * this.sin + lz * this.cos }; }
  lx(x, z) { return (x - this.x) * this.cos - (z - this.z) * this.sin; }
  lz(x, z) { return (x - this.x) * this.sin + (z - this.z) * this.cos; }
  cell(x, y, z) {
    const i = Math.floor((this.lx(x, z) + this.hx) / VS), k = Math.floor((this.lz(x, z) + this.hz) / VS), j = Math.floor((y - this.y) / VS);
    return i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz ? -1 : i + j * this.nx + k * this.sz;
  }
  solid(x, y, z) { const c = this.cell(x, y, z); return c >= 0 && this.grid[c] > 0; }
  // Highest solid surface at or below y, or -1.
  floorAt(x, y, z) {
    let c = this.cell(x, Math.min(y, this.y + this.h - 0.01), z); if (c < 0) return -1;
    let j = Math.floor((Math.min(y, this.y + this.h - 0.01) - this.y) / VS); for (; j >= 0; j--, c -= this.nx) if (this.grid[c]) return this.y + (j + 1) * VS;
    return -1;
  }

  // Load paths: climbing a column is free, reaching sideways or hanging costs one voxel. Anything past `span` falls.
  solve() {
    const { grid, dist, nx, ny, nz, sz } = this; dist.fill(255); let cur = [], next = [];
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) { const i = x + z * sz; if (grid[i]) { dist[i] = 0; cur.push(i); } }
    for (let d = 0; cur.length && d < 254; d++) {
      while (cur.length) {
        const i = cur.pop(); if (dist[i] !== d) continue; const y = ((i / nx) | 0) % ny, x = i % nx, z = (i / sz) | 0;
        if (y < ny - 1) { const u = i + nx; if (grid[u] && dist[u] > d) { dist[u] = d; cur.push(u); } }
        const d1 = d + 1, tryN = (j) => { if (grid[j] && dist[j] > d1) { dist[j] = d1; next.push(j); } };
        if (x > 0) tryN(i - 1); if (x < nx - 1) tryN(i + 1); if (z > 0) tryN(i - sz); if (z < nz - 1) tryN(i + sz); if (y > 0) tryN(i - nx);
      }
      [cur, next] = [next, cur];
    }
  }

  color(m, i, out) {
    const x = i % this.nx, y = ((i / this.nx) | 0) % this.ny, z = (i / this.sz) | 0, c = MATS[m].c, j = 0.88 + 0.2 * hash3(x, y, z) + 0.06 * hash3(x >> 2, y >> 2, z >> 2), s = 1 - this.soot[i] / 300;
    const t = m === 1 || m === 3 || m === 8 || m === 10 || m === 12 ? this.tint : m === 11 ? this.spec.roofTint || ONE : ONE, dirt = y < 2 ? 0.86 : 1;
    out[0] = c[0] * j * s * t[0] * dirt; out[1] = c[1] * j * s * t[1] * dirt; out[2] = c[2] * j * s * t[2] * dirt; return out;
  }

  build() {
    const { grid, nx, ny, nz, sz } = this, rg = this.spec.ridge, top = new Int16Array(nx * nz).fill(-1);
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) for (let y = ny - 1; y >= 0; y--) if (grid[x + y * nx + z * sz]) { top[x + z * nx] = y; break; }
    const at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz ? 0 : grid[x + y * nx + z * sz]);
    const need = (this.faces = this.faces || 0) + 64; let cap = this.cap || 0;
    const alloc = (n) => {
      this.cap = cap = n; const old = this.buf, b = this.buf = { p: new Float32Array(n * 12), n: new Int8Array(n * 16), c: new Uint8Array(n * 16), h: new Uint8Array(n * 16), i: new Uint32Array(n * 6) };
      if (old) { b.p.set(old.p); b.n.set(old.n); b.c.set(old.c); b.h.set(old.h); }
      for (let f = 0; f < n; f++) { const v = f * 4, k = f * 6; b.i[k] = v; b.i[k + 1] = v + 1; b.i[k + 2] = v + 2; b.i[k + 3] = v; b.i[k + 4] = v + 2; b.i[k + 5] = v + 3; }
      this.fresh = true;
    };
    if (!cap) alloc(Math.max(1500, need)); else if (this.room) { alloc(this.room); this.room = 0; } let f = 0; const col = [0, 0, 0], ao = [0, 0, 0, 0], o = [0, 0, 0], o2 = [0, 0, 0];
    for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
      const m = grid[i]; if (!m) continue; let coloured = false;
      for (let d = 0; d < 6; d++) {
        const D = DIRS[d], ax = x + D[0], ay = y + D[1], az = z + D[2]; if ((d === 3 && y === 0) || at(ax, ay, az)) continue;
        if (f >= cap) alloc(Math.ceil(cap * 1.4)); if (!coloured) { this.color(m, i, col); coloured = true; }
        const F = FACES[d], b = this.buf, covered = ax >= 0 && az >= 0 && ax < nx && az < nz && top[ax + az * nx] > ay ? 0.42 : 1, glow = m === 6 ? 1.6 : covered;
        for (let q = 0; q < 4; q++) {
          const C = F.c[q], v = f * 4 + q; b.p[v * 3] = (x + C[0]) * VS - this.hx; b.p[v * 3 + 1] = (y + C[1]) * VS; b.p[v * 3 + 2] = (z + C[2]) * VS - this.hz;
          o[0] = o[1] = o[2] = o2[0] = o2[1] = o2[2] = 0; o[F.u] = C[F.u] * 2 - 1; o2[F.v] = C[F.v] * 2 - 1;
          const s1 = at(ax + o[0], ay + o[1], az + o[2]) ? 1 : 0, s2 = at(ax + o2[0], ay + o2[1], az + o2[2]) ? 1 : 0, s3 = at(ax + o[0] + o2[0], ay + o[1] + o2[1], az + o[2] + o2[2]) ? 1 : 0;
          let a = s1 && s2 ? 3 : s1 + s2 + s3; if (ay === 0 && d !== 2 && C[1] === 0) a = Math.max(a, 1.5); a = 1 - a * 0.17; ao[q] = a; const k = a * glow, w = v * 4;
          b.c[w] = Math.min(255, col[0] * k); b.c[w + 1] = Math.min(255, col[1] * k); b.c[w + 2] = Math.min(255, col[2] * k); b.c[w + 3] = 255;
          b.n[w] = D[0] * 127; b.n[w + 1] = D[1] * 127; b.n[w + 2] = D[2] * 127; b.h[w] = 235 * (MATS[m].h * (0.85 + 0.15 * a) + (this.heat?.[i] || 0)) * (d === 2 ? 0.88 : 1); b.h[w + 1] = m === 6 ? 255 : 0; b.h[w + 2] = m * 15; if (m === 11 && d !== 3 && rg) { const side = rg === 'x' ? ((z + 0.5) * 2 < nz ? -1 : 1) : (x + 0.5) * 2 < nx ? -1 : 1; b.n[w] = rg === 'x' ? 0 : side * 57; b.n[w + 1] = 113; b.n[w + 2] = rg === 'x' ? side * 57 : 0; }
        }
        f++;
      }
    }
    this.faces = f; const g = this.mesh.geometry, b = this.buf;
    if (this.fresh) {
      g.dispose(); const n = this.mesh.geometry = new THREE.BufferGeometry(), dyn = (a, s, nm) => new THREE.BufferAttribute(a, s, nm).setUsage(THREE.DynamicDrawUsage);
      n.setAttribute('position', dyn(b.p, 3)); n.setAttribute('normal', dyn(b.n, 4, true)); n.setAttribute('color', dyn(b.c, 4, true)); n.setAttribute('aHeat', dyn(b.h, 4, true)); n.setIndex(new THREE.BufferAttribute(b.i, 1));
      n.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, this.h / 2, 0), Math.hypot(this.R, this.h / 2)); this.fresh = false;
    } else for (const k of ['position', 'normal', 'color', 'aHeat']) { const a = g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, f * 4 * a.itemSize); a.needsUpdate = true; }
    this.mesh.geometry.setDrawRange(0, f * 6);
  }

  // Blow a rough hole. Returns removed voxels as {i, m} for the debris system.
  carve(wx, wy, wz, r, soot = 1) {
    const X = this.lx(wx, wz) + this.hx, Z = this.lz(wx, wz) + this.hz, Y = wy - this.y, out = tmpQ; out.length = 0; r /= this.tough;
    const R = r * 1.9 + VS, { nx, ny, nz, sz, grid } = this, lo = (v) => Math.max(0, Math.floor((v - R) / VS)), hi = (v, n) => Math.min(n - 1, Math.floor((v + R) / VS));
    const seed = (Math.random() * 1e6) | 0; let touched = false;
    for (let z = lo(Z); z <= hi(Z, nz); z++) for (let y = lo(Y); y <= hi(Y, ny); y++) for (let x = lo(X); x <= hi(X, nx); x++) {
      const i = x + y * nx + z * sz, m = grid[i]; if (!m) continue;
      const d = Math.hypot((x + 0.5) * VS - X, (y + 0.5) * VS - Y, (z + 0.5) * VS - Z), n = hash3(x + seed, y, z);
      if (d * MATS[m].t < r * (0.72 + 0.55 * n)) { grid[i] = 0; this.count--; this.collider?.setVoxel(x, y, z, false); out.push({ i, m, x, y, z }); touched = true; }
      else if (d < r * 1.9) { this.soot[i] = Math.min(230, this.soot[i] + 190 * soot * (1 - d / (r * 1.9)) * (0.5 + n)); touched = true; }
    }
    if (touched) this.dirty = true; if (out.length) this.pending = this.pending || 0.09; this.bare(); return out;
  }

  // Overpressure: windows and greenhouse panes within r blow out. Returns some of them for the debris system.
  shatter(wx, wy, wz, r) {
    const X = this.lx(wx, wz) + this.hx, Z = this.lz(wx, wz) + this.hz, Y = wy - this.y, out = [], { nx, ny, sz, grid } = this;
    for (let i = 0; i < grid.length; i++) { const m = grid[i]; if (m !== 13 && m !== 5 && m !== 6) continue; const x = i % nx, y = ((i / nx) | 0) % ny, z = (i / sz) | 0; if (Math.hypot((x + 0.5) * VS - X, (y + 0.5) * VS - Y, (z + 0.5) * VS - Z) > r * (0.75 + 0.35 * Math.random())) continue; grid[i] = 0; this.count--; this.collider?.setVoxel(x, y, z, false); out.push({ i, m, x, y, z }); }
    if (out.length) { this.dirty = true; this.pending = this.pending || 0.2; this.bare(); } return out;
  }
  voxelWorld(x, y, z) { return this.toWorld((x + 0.5) * VS - this.hx, (y + 0.5) * VS, (z + 0.5) * VS - this.hz); }

  // Drop everything that lost its support, grouped into slabs.
  collapse() {
    this.solve(); const { grid, dist, nx, ny, nz, sz } = this, fall = [], lost = (1 - this.count / this.total) * (this.isHouse ? 0.35 : 1), ls = Math.max(3, this.spanSlab - lost * 26), lw = Math.max(2, this.spanWall - lost * 9);
    // The more of the building is gone, the less it can hold: damage cascades.
    for (let i = 0; i < grid.length; i++) if (grid[i] && dist[i] > (isSlab(grid[i]) ? ls : lw)) fall.push(i); if (!fall.length) return 0;
    const n = fall.length, bx = n > 500 ? 5 : n > 160 ? 4 : n > 40 ? 3 : 2, by = n > 160 ? 3 : 2, groups = new Map();
    for (const i of fall) {
      const x = i % nx, y = ((i / nx) | 0) % ny, z = (i / sz) | 0, key = ((x / bx) | 0) + ((y / by) | 0) * 100 + ((z / bx) | 0) * 10000;
      let g = groups.get(key); if (!g) groups.set(key, g = { x0: x, x1: x, y0: y, y1: y, z0: z, z1: z, n: 0, i, m: grid[i] });
      g.n++; g.x0 = Math.min(g.x0, x); g.x1 = Math.max(g.x1, x); g.y0 = Math.min(g.y0, y); g.y1 = Math.max(g.y1, y); g.z0 = Math.min(g.z0, z); g.z1 = Math.max(g.z1, z);
      grid[i] = 0; this.count--; this.collider?.setVoxel(x, y, z, false);
    }
    this.dirty = true; this.pending = 0.35; this.bare(); const col = [0, 0, 0];
    for (const g of groups.values()) {
      const c = this.toWorld((g.x0 + g.x1 + 1) / 2 * VS - this.hx, (g.y0 + g.y1 + 1) / 2 * VS, (g.z0 + g.z1 + 1) / 2 * VS - this.hz), m = g.m; this.color(m, g.i, col);
      const full = g.n / ((g.x1 - g.x0 + 1) * (g.y1 - g.y0 + 1) * (g.z1 - g.z0 + 1)), k = full > 0.7 ? 1 : 0.75 + full * 0.25;
      this.G.debris.chunk(c.x, c.y, c.z, (g.x1 - g.x0 + 1) * VS * k, (g.y1 - g.y0 + 1) * VS * k, (g.z1 - g.z0 + 1) * VS * k, col, rand(-0.6, 0.6), rand(-0.8, 0), rand(-0.6, 0.6), this.yaw, 0.1);
    }
    this.G.bus.emit('collapse', { building: this, voxels: n, x: this.x, z: this.z }); return n;
  }

  dispose() { this.G.scene.remove(this.mesh); this.mesh.geometry.dispose(); if (this.collider) this.G.physics.world.removeCollider(this.collider, false); }
  // The physics engine aborts on a voxel shape with nothing in it, so the shape goes with the last few blocks.
  bare() { if (this.collider && this.count < 3) { this.G.physics.world.removeCollider(this.collider, true); this.collider = null; } }
  update(dt) {
    if (this.spec.fuel && !this.blown && this.total - this.count > 12) { this.blown = true; this.fuse = rand(0.1, 0.35); } if (this.fuse > 0 && (this.fuse -= dt) <= 0) this.G.bus.emit('tank', this);
    if (this.pending > 0 && (this.pending -= dt) <= 0) { this.pending = 0; this.collapse(); }
  }
}
const ONE = [1, 1, 1], isSlab = (m) => m === 2 || m === 7 || m === 10 || m === 11 || m === 13;

// Holds every breakable structure and answers "what did this hit?"
export class Structures {
  constructor(G, specs) { this.G = G; this.list = specs.map((s) => new Building(G, s)); }
  // First solid voxel on the segment a→b, or null. Steps at half a voxel.
  raycast(ax, ay, az, bx, by, bz, skip) {
    const L = Math.hypot(bx - ax, by - ay, bz - az); if (L < 1e-4) return null; const dx = (bx - ax) / L, dy = (by - ay) / L, dz = (bz - az) / L; let best = L, hit = null;
    for (const b of this.list) {
      if (b === skip || !b.count) continue; const px = b.x - ax, pz = b.z - az, hl = Math.hypot(dx, dz); let t0 = 0, t1 = best;
      if (hl > 1e-4) { const tc = (px * dx + pz * dz) / (hl * hl), d2 = (px - dx * tc) ** 2 + (pz - dz * tc) ** 2, rr = b.R * b.R - d2; if (rr <= 0) continue; const s = Math.sqrt(rr) / hl; t0 = Math.max(0, tc - s); t1 = Math.min(best, tc + s); } else if (px * px + pz * pz > b.R * b.R) continue;
      const topY = b.y + b.h; if (Math.abs(dy) > 1e-4) { const ta = (topY - ay) / dy, tb = (b.y - ay) / dy; t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb)); } else if (ay > topY || ay < b.y) continue;
      for (let t = t0; t <= t1; t += 0.22) if (b.solid(ax + dx * t, ay + dy * t, az + dz * t)) { if (t < best) { best = t; hit = b; } break; }
    }
    return hit && { building: hit, t: best, x: ax + dx * best, y: ay + dy * best, z: az + dz * best };
  }
  blocked(ax, ay, az, bx, by, bz, skip) { return !!this.raycast(ax, ay, az, bx, by, bz, skip); }
  inside(x, y, z) { for (const b of this.list) if (Math.abs(b.lx(x, z)) < b.hx && Math.abs(b.lz(x, z)) < b.hz && b.solid(x, y, z)) return b; return null; }
  near(x, y, z, r, fn) { for (const b of this.list) if (b.count && Math.hypot(x - b.x, z - b.z) < b.R + r && y < b.y + b.h + r) fn(b); }
  update(dt) {
    let built = 0; for (const b of this.list) { b.update(dt); if (b.dirty && built < 2) { b.build(); b.dirty = false; built++; } }
  }
  reset() { for (const b of this.list) b.reset(); }
  dispose() { for (const b of this.list) b.dispose(); this.list.length = 0; }
}
