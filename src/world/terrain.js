import * as THREE from 'three';
import { CFG } from '../config.js';
import { lambert } from '../engine/sensor.js';
import { RAPIER, GRP } from '../engine/physics.js';
import { fbm, vnoise, smooth, clamp, hash2 } from '../engine/util.js';

const S = CFG.mapSize, N = 192, V = N + 1, CELL = S / N, HALF = S / 2;
const D = 480, DPX = D / S; // damage map

export const WATER = -0.75; let noiseShared; export const noiseTexture = () => noiseShared;

export class Terrain {
  constructor(scene, physics, layout) {
    this.physics = physics; this.layout = layout; this.scene = scene;
    this.H = new Float32Array(V * V); this.base = new Float32Array(V * V);
    for (let z = 0; z < V; z++) for (let x = 0; x < V; x++) this.H[z * V + x] = this.relief(x * CELL - HALF, z * CELL - HALF);
    this.base.set(this.H);

    this.dmg = new Uint8Array(D * D * 4);
    this.dmgTex = new THREE.DataTexture(this.dmg, D, D, THREE.RGBAFormat); this.dmgTex.magFilter = this.dmgTex.minFilter = THREE.LinearFilter;
    this.dmgTex.unpackAlignment = 1; this.dmgTex.needsUpdate = true;
    this.hot = 0; this.coolT = 0;

    const noise = (noiseShared ||= this.noiseTex());
    const near = this.paint(2048, S), far = this.paint(2048, 1400);
    this.mesh = new THREE.Mesh(this.grid(), this.material(near, noise, S, true));
    this.mesh.receiveShadow = true; scene.add(this.mesh);

    const fg = new THREE.PlaneGeometry(1400, 1400, 90, 90); fg.rotateX(-Math.PI / 2);
    const p = fg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), out = Math.max(Math.abs(x), Math.abs(z));
      p.setY(i, out < HALF - 16 ? -5 : -0.05 + smooth(HALF + 10, 420, out) * fbm(x * 0.006 + 40, z * 0.006, 4) * 46);
    }
    fg.computeVertexNormals();
    this.far = new THREE.Mesh(fg, this.material(far, noise, 1400, false)); this.far.receiveShadow = false; scene.add(this.far);
    if (layout.river) this.water();
    this.syncPhysics();
  }

  relief(x, z) {
    const r = Math.max(Math.abs(x), Math.abs(z)), edge = 1 - smooth(HALF - 14, HALF - 1, r);
    let h = (fbm(x * 0.021 + 9, z * 0.021 + 4, 4) - 0.5) * 3.2 * smooth(26, 75, Math.hypot(x, z));
    for (const f of this.layout.flats || []) { // level pads under buildings
      const d = Math.hypot(x - f.x, z - f.z); h *= smooth(f.r, f.r + 9, d);
    }
    for (const road of this.layout.roads || []) h *= 0.25 + 0.75 * smooth(road.w * 0.5, road.w * 0.5 + 6, distPath(road.pts, x, z));
    const w = this.layout.river; if (w) { // bed, with earth causeways where roads cross
      const d = distPath(w.pts, x, z), bank = 1 - smooth(w.w * 0.5 - 2.5, w.w * 0.5 + 3, d); if (bank > 0) { let road = 0; for (const r of this.layout.roads) road = Math.max(road, 1 - smooth(r.w * 0.5 + 0.6, r.w * 0.5 + 3.4, distPath(r.pts, x, z))); h = h * (1 - bank) - 2.2 * bank * (1 - road); }
    }
    return h * edge;
  }

  water() {
    const { pts, w } = this.layout.river, P = [], I = [], N3 = []; pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), hw = w * 0.5 + 3; for (const s of [-1, 1]) { P.push(p[0] - dz / l * hw * s, WATER, p[1] + dx / l * hw * s); N3.push(0, 1, 0); } if (i) { const k = i * 2; I.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N3, 3)); g.setIndex(I);
    const m = lambert({ color: 0x1d2c2c, side: THREE.DoubleSide }, { heat: 0.1, extra: { key: 'water', uniforms: { tNoise: { value: noiseShared } }, vertexPars: 'varying vec3 vW;\n', vertex: 'vW = position;', fragmentPars: 'varying vec3 vW; uniform sampler2D tNoise;\n',
      fragment: 'float rip = texture2D(tNoise, vW.xz * 0.05 + vec2(uTime * 0.02, uTime * 0.006)).g * texture2D(tNoise, vW.xz * 0.034 - vec2(uTime * 0.011, 0.0)).g; diffuseColor.rgb *= 0.55 + rip * 2.4; diffuseColor.rgb += smoothstep(0.42, 0.62, rip) * vec3(0.10, 0.12, 0.12); heat += rip * 0.09;' } });
    this.wmesh = new THREE.Mesh(g, m); this.wmesh.receiveShadow = true; this.scene.add(this.wmesh);
  }
  wet(x, z) { return !!this.layout.river && this.height(x, z) < WATER; }
  dispose() {
    for (const m of [this.mesh, this.far, this.wmesh]) if (m) { this.scene.remove(m); m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); } this.dmgTex.dispose(); if (this.collider) this.physics.world.removeCollider(this.collider, false);
  }

  grid() {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(V * V * 3), uv = new Float32Array(V * V * 2), idx = new Uint32Array(N * N * 6);
    for (let z = 0, i = 0; z < V; z++) for (let x = 0; x < V; x++, i++) {
      pos[i * 3] = x * CELL - HALF; pos[i * 3 + 1] = this.H[i]; pos[i * 3 + 2] = z * CELL - HALF; uv[i * 2] = x / N; uv[i * 2 + 1] = 1 - z / N;
    }
    for (let z = 0, k = 0; z < N; z++) for (let x = 0; x < N; x++) { const a = z * V + x; idx[k++] = a; idx[k++] = a + V; idx[k++] = a + 1; idx[k++] = a + 1; idx[k++] = a + V; idx[k++] = a + V + 1; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(V * V * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), S);
    this.geo = g; this.normals(0, 0, N, N); return g;
  }

  normals(x0, z0, x1, z1) {
    const n = this.geo.attributes.normal.array, H = this.H;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * V + x, l = H[x > 0 ? i - 1 : i], r = H[x < N ? i + 1 : i], u = H[z > 0 ? i - V : i], d = H[z < N ? i + V : i];
      const nx = l - r, nz = u - d, ny = 2 * CELL, k = 1 / Math.hypot(nx, ny, nz);
      n[i * 3] = nx * k; n[i * 3 + 1] = ny * k; n[i * 3 + 2] = nz * k;
    }
  }

  noiseTex() {
    const s = 256, d = new Uint8Array(s * s * 4);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4;
      d[i] = 255 * fbm(x / 32, y / 32, 5, 8); d[i + 1] = 255 * (0.6 * vnoise(x / 4, y / 4, 64) + 0.4 * hash2(x, y)); d[i + 2] = 255 * fbm(x / 64 + 5, y / 64, 4, 4); d[i + 3] = 255;
    }
    const t = new THREE.DataTexture(d, s, s); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }

  material(map, noise, size, damage) {
    return lambert({ map }, { heat: 0.2, extra: {
      key: damage ? 'ground' : 'far', uniforms: { tNoise: { value: noise }, tDmg: { value: this.dmgTex } },
      vertexPars: 'varying vec3 vW;\n', vertex: 'vW = position;',
      fragmentPars: 'varying vec3 vW; uniform sampler2D tNoise, tDmg;\n',
      fragment: `
        vec4 n1 = texture2D(tNoise, vW.xz * 0.021), n2 = texture2D(tNoise, vW.xz * 0.16);
float det = 0.62 + 0.42 * n1.r + 0.34 * n2.g * (0.6 + n1.b);
        ${damage ? 'vec4 n3 = texture2D(tNoise, vW.xz * 0.61); det *= 0.8 + 0.4 * n3.g; ' : ''}
        diffuseColor.rgb *= det;
        heat = -0.045 + sqrt(diffuseColor.g) * 0.78 + (n1.r - 0.5) * 0.10 + (n2.r - 0.5) * 0.07;
        float pud = uWet * smoothstep(0.55, 0.66, n1.b * 0.75 + n2.r * 0.25) * (0.7 + 0.3 * n2.g); // standing water
        diffuseColor.rgb *= 1.0 - uWet * 0.28; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.19, 0.23) * (0.75 + 0.5 * texture2D(tNoise, vW.xz * 0.23 + uTime * 0.19).g), pud * 0.8); heat -= pud * 0.045;
        ${damage ? `vec4 dm = texture2D(tDmg, vW.xz / ${S.toFixed(1)} + 0.5);
        float sc = clamp(dm.r * 1.5 + (n2.g - 0.5) * 0.9 * smoothstep(0.02, 0.3, dm.r), 0.0, 1.0), bl = smoothstep(0.30, 0.46, dm.b + (n3.r - 0.5) * 0.7 * smoothstep(0.0, 0.12, dm.b));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.030, 0.026) * (0.6 + n2.g), sc * 0.88);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.006, 0.005) * (0.6 + n3.g * 0.8), bl * 0.9);
        heat += dm.g * (0.7 + n2.g * 0.9) + sc * 0.03;` : ''}` } });
  }

  // One set of vector commands in world metres, rasterised at two scales so roads line up across the seam.
  paint(px, size) {
    const c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d');
    const T = this.layout.tone || [1, 1, 1], rgb = (r, gg, b, a = 1) => `rgba(${Math.min(255, r * T[0]) | 0},${Math.min(255, gg * T[1]) | 0},${Math.min(255, b * T[2]) | 0},${a})`;
    g.fillStyle = rgb(136, 120, 94); g.fillRect(0, 0, px, px);
    const k = px / size; g.setTransform(k, 0, 0, k, px / 2, px / 2);
    let seed = 1; const R = () => hash2(seed++, 77);
    for (let i = 0; i < 900; i++) { // broad soil variation
      const x = (R() - 0.5) * 1400, z = (R() - 0.5) * 1400, r = 6 + R() * 38, d = R();
      const gr = g.createRadialGradient(x, z, 0, x, z, r); const col = d < 0.35 ? [104, 100, 70] : d < 0.7 ? [150, 132, 104] : [112, 96, 74];
      gr.addColorStop(0, rgb(...col, 0.34)); gr.addColorStop(1, rgb(...col, 0)); g.fillStyle = gr; g.fillRect(x - r, z - r, r * 2, r * 2);
    }
    for (const f of this.layout.fields || []) {
      g.save(); g.translate(f.x, f.z); g.rotate(f.a || 0); g.fillStyle = rgb(...f.c, 0.8); g.fillRect(-f.w / 2, -f.d / 2, f.w, f.d);
      for (let x = -f.w / 2; x < f.w / 2; x += 1.6) { g.fillStyle = rgb(58, 56, 36, 0.35); g.fillRect(x, -f.d / 2, 0.6, f.d); } g.restore();
    }
    g.lineCap = g.lineJoin = 'round';
    if (this.layout.river) { const w = this.layout.river; for (const [lw, c] of [[w.w + 12, rgb(92, 98, 62, 0.5)], [w.w + 5, rgb(84, 76, 58, 0.8)], [w.w - 1, 'rgb(38,50,49)']]) { g.lineWidth = lw; g.strokeStyle = c; g.beginPath(); w.pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); } }
    for (const r of this.layout.roads || []) {
      const line = (w, s) => { g.lineWidth = w; g.strokeStyle = s; g.beginPath(); r.pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); };
      line(r.w + 4, rgb(150, 134, 108, 0.35)); line(r.w + 1.6, rgb(158, 142, 116, 0.55)); line(r.w, r.paved ? rgb(92, 88, 82) : rgb(164, 148, 122, 0.9));
      if (!r.paved) for (const o of [-1.1, 1.1]) { g.save(); g.translate(o * 0.5, o); line(0.55, rgb(116, 102, 80, 0.7)); g.restore(); }
    }
    for (const a of this.layout.aprons || []) { g.save(); g.translate(a.x, a.z); g.rotate(a.a || 0); g.fillStyle = rgb(118, 114, 106, 0.9); g.fillRect(-a.w / 2, -a.d / 2, a.w, a.d); g.strokeStyle = rgb(84, 80, 74, 0.5); g.lineWidth = 0.25; for (let x = -a.w / 2; x <= a.w / 2; x += 6) { g.beginPath(); g.moveTo(x, -a.d / 2); g.lineTo(x, a.d / 2); g.stroke(); } g.restore(); } // concrete
    for (const f of this.layout.flats || []) { // trodden earth around buildings
      const gr = g.createRadialGradient(f.x, f.z, f.r * 0.4, f.x, f.z, f.r * 1.35); gr.addColorStop(0, rgb(156, 140, 114, 0.75)); gr.addColorStop(1, rgb(156, 140, 114, 0)); g.fillStyle = gr; g.fillRect(f.x - f.r * 2, f.z - f.r * 2, f.r * 4, f.r * 4);
    }
    for (let i = 0; i < 5200; i++) { // stones and scrub
      const x = (R() - 0.5) * 300, z = (R() - 0.5) * 300, r = 0.08 + R() * R() * R() * 0.8; const s = R();
      g.fillStyle = s < 0.5 ? rgb(84, 80, 54, 0.42) : s < 0.8 ? rgb(170, 156, 132, 0.4) : rgb(92, 80, 62, 0.45); g.beginPath(); g.ellipse(x, z, r, r * (0.5 + R() * 0.5), R() * 3, 0, 6.3); g.fill();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }

  height(x, z) {
    const fx = clamp((x + HALF) / CELL, 0, N - 0.001), fz = clamp((z + HALF) / CELL, 0, N - 0.001), xi = fx | 0, zi = fz | 0, u = fx - xi, v = fz - zi, i = zi * V + xi, H = this.H;
    return (H[i] * (1 - u) + H[i + 1] * u) * (1 - v) + (H[i + V] * (1 - u) + H[i + V + 1] * u) * v;
  }

  crater(x, z, r, depth) {
    const R = r * 1.9, x0 = clamp(Math.floor((x - R + HALF) / CELL), 0, N), x1 = clamp(Math.ceil((x + R + HALF) / CELL), 0, N), z0 = clamp(Math.floor((z - R + HALF) / CELL), 0, N), z1 = clamp(Math.ceil((z + R + HALF) / CELL), 0, N);
    const pos = this.geo.attributes.position, nor = this.geo.attributes.normal;
    for (let zi = z0; zi <= z1; zi++) for (let xi = x0; xi <= x1; xi++) {
      const i = zi * V + xi, d = Math.hypot(xi * CELL - HALF - x, zi * CELL - HALF - z) / r; if (d > 1.9) continue;
      const bowl = d < 1 ? -(1 - d * d) : 0, rim = Math.exp(-((d - 1.12) ** 2) * 14) * 0.24;
      const lim = this.base[i] - 2.6, dh = (bowl + rim * (0.6 + 0.8 * hash2(xi, zi))) * depth;
      this.H[i] = clamp(this.H[i] + dh * (this.H[i] - lim < 1 ? 0.35 : 1), lim, this.base[i] + 0.8); pos.array[i * 3 + 1] = this.H[i];
    }
    const nx0 = Math.max(0, x0 - 1), nx1 = Math.min(N, x1 + 1), nz0 = Math.max(0, z0 - 1), nz1 = Math.min(N, z1 + 1); this.normals(nx0, nz0, nx1, nz1);
    for (const a of [pos, nor]) { a.addUpdateRange(nz0 * V * 3, (nz1 - nz0 + 1) * V * 3); a.needsUpdate = true; }
    this.physDirty = true;
  }

  splat(x, z, r, ch, amount, heat, keep = 235) { // stamp a ragged blot into one channel (0 scorch, 2 blood) plus heat, and upload only those rows
    const cx = (x + HALF) * DPX, cz = (z + HALF) * DPX, R = Math.max(0.8, r * DPX), d = this.dmg, j0 = Math.max(0, Math.floor(cz - R)), j1 = Math.min(D - 1, Math.floor(cz + R)), i0 = Math.max(0, Math.floor(cx - R)), i1 = Math.min(D - 1, Math.floor(cx + R)); if (j1 < j0 || i1 < i0) return;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const t = 1 - Math.hypot(i - cx, j - cz) / R; if (t <= 0) continue; const ang = Math.atan2(j - cz, i - cx), ray = 0.6 + 0.4 * vnoise(ang * 3 + x, x + z), k = (j * D + i) * 4;
      d[k + ch] = Math.min(keep, d[k + ch] + 255 * amount * Math.min(1, t * 1.7) * ray); d[k + 1] = Math.min(255, d[k + 1] + 255 * heat * t * t);
    }
    if (heat > 0) this.hot = 12; this.touch(j0, j1, i0, i1);
  }
  touch(j0, j1, i0 = 0, i1 = D - 1) { const q = this.dirtyBox ||= { j0: 1e9, j1: -1, i0: 1e9, i1: -1 }; q.j0 = Math.min(q.j0, j0); q.j1 = Math.max(q.j1, j1); q.i0 = Math.min(q.i0, i0); q.i1 = Math.max(q.i1, i1); }
  flush() { // three.js uploads one row per range
    const q = this.dirtyBox; if (!q || q.j1 < 0) return; if (q.j1 - q.j0 < 40) for (let j = q.j0; j <= q.j1; j++) this.dmgTex.addUpdateRange((j * D + q.i0) * 4, (q.i1 - q.i0 + 1) * 4); else this.dmgTex.clearUpdateRanges(); this.dmgTex.needsUpdate = true; q.j0 = q.i0 = 1e9; q.j1 = q.i1 = -1;
  }
  scorch(x, z, r, amount, heat) { this.splat(x, z, r, 0, amount, heat); }
  stain(x, z, r) { this.splat(x, z, r, 2, 0.75, 0.55, 250); }

  syncPhysics() {
    const w = this.physics.world, rh = new Float32Array(V * V);
    for (let x = 0; x < V; x++) for (let z = 0; z < V; z++) rh[x * V + z] = this.H[z * V + x]; // Rapier wants column-major
    if (this.collider) w.removeCollider(this.collider, false);
    this.collider = w.createCollider(RAPIER.ColliderDesc.heightfield(N, N, rh, { x: S, y: 1, z: S }).setFriction(0.9).setCollisionGroups(GRP.world));
    this.physDirty = false; this.physT = 0;
  }

  update(dt) {
    this.physT = (this.physT || 0) + dt; if (this.physDirty && this.physT > 0.15) this.syncPhysics();
    if (this.hot > 0 && (this.coolT += dt) > 0.33) { // hot craters fade in thermal
      this.coolT = 0; this.hot -= 0.33; const d = this.dmg; let any = 0; for (let i = 1; i < d.length; i += 4) if (d[i]) { d[i] = d[i] > 6 ? (d[i] * 0.955) | 0 : 0; any = 1; } this.touch(0, D - 1);
      if (this.hot <= 0) this.hot = any ? 4 : 0;
    }
    this.flush();
  }

  reset() {
    this.H.set(this.base); this.dmg.fill(0); this.touch(0, D - 1); this.flush(); const p = this.geo.attributes.position;
    for (let i = 0; i < V * V; i++) p.array[i * 3 + 1] = this.H[i]; p.clearUpdateRanges(); p.needsUpdate = true; this.normals(0, 0, N, N); this.geo.attributes.normal.clearUpdateRanges(); this.geo.attributes.normal.needsUpdate = true; this.syncPhysics();
  }
}

export function distPath(pts, x, z) {
  let m = 1e9;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return m;
}
