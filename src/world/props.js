import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lambert, U } from '../engine/sensor.js';
import { rand, rsym, hash2 } from '../engine/util.js';
import { distPath } from './terrain.js';

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), ax = new THREE.Vector3(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), K = new THREE.Color();

export function tinted(geo, r, g, b, heat) { // bake a flat colour and temperature into a piece of geometry
  geo = geo.index ? geo.toNonIndexed() : geo; const n = geo.attributes.position.count, c = new Float32Array(n * 3), h = new Float32Array(n).fill(heat); for (let i = 0; i < n; i++) { c[i * 3] = r / 255; c[i * 3 + 1] = g / 255; c[i * 3 + 2] = b / 255; }
  geo.deleteAttribute('uv'); geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); geo.setAttribute('aHeat', new THREE.BufferAttribute(h, 1)); return geo;
}
export const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

const SHAPES = {
  tree() {
    const parts = [tinted(new THREE.CylinderGeometry(0.1, 0.17, 2.4, 5).translate(0, 1.2, 0), 74, 60, 44, 0.24)];
    for (const [x, y, z, r, s] of [[0, 3, 0, 1.5, 1], [0.9, 2.6, 0.3, 1.05, 2], [-0.7, 2.5, 0.7, 1.1, 3], [-0.2, 2.4, -0.9, 1, 4]]) { const g = new THREE.IcosahedronGeometry(r, 1), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const k = 0.78 + 0.44 * hash2(Math.round(a.getX(i) * 40) + s * 99, Math.round(a.getY(i) * 40 + a.getZ(i) * 77)); a.setXYZ(i, a.getX(i) * k, a.getY(i) * k * 0.8, a.getZ(i) * k); } g.translate(x, y, z); g.computeVertexNormals(); parts.push(tinted(g, 78 + s * 5, 84 + s * 4, 50, 0.2)); }
    return parts;
  },
  palm() {
    const parts = [tinted(new THREE.CylinderGeometry(0.12, 0.2, 5.4, 5).translate(0, 2.7, 0), 96, 80, 58, 0.24)];
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + (i % 2) * 0.2, g = new THREE.BufferGeometry(), P = [], c = Math.cos(a), s = Math.sin(a), up = i % 2 ? 0.5 : 0.1; const pt = (d, y, w) => [c * d - s * w, 5.4 + y, s * d + c * w]; const A = [pt(0, 0, -0.08), pt(0, 0, 0.08), pt(1.3, 0.35 + up, -0.34), pt(1.3, 0.35 + up, 0.34), pt(2.7, -0.5 + up, 0)]; for (const f of [[0, 1, 2], [1, 3, 2], [2, 3, 4], [2, 1, 0], [2, 3, 1], [4, 3, 2]]) for (const k of f) P.push(...A[k]); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(P.length / 3 * 2, 2)); g.computeVertexNormals(); parts.push(tinted(g, 88, 98, 56, 0.2)); }
    return parts;
  },
  pine() { // four ragged skirts of needles
    const parts = [tinted(new THREE.CylinderGeometry(0.09, 0.2, 2.2, 5).translate(0, 1.1, 0), 58, 48, 40, 0.24)]; [[2.1, 2.9, 2.0], [1.65, 2.6, 3.7], [1.2, 2.3, 5.2], [0.7, 1.9, 6.7]].forEach(([r, h, y], n) => { const g = new THREE.ConeGeometry(r, h, 8, 1, true), a = g.attributes.position; for (let i = 0; i < a.count; i++) if (a.getY(i) < 0) { const k = (i % 9 % 8) % 2 ? 0.72 : 1.12; a.setXYZ(i, a.getX(i) * k, a.getY(i) - (k > 1 ? 0.25 : -0.15), a.getZ(i) * k); } g.rotateY(n * 0.7); g.translate(0, y, 0); g.computeVertexNormals(); parts.push(tinted(g, 40 + n * 5, 56 + n * 5, 40 + n * 3, 0.035 + n * 0.014)); });
    return parts;
  },
  fence: () => [...[-1.25, 1.25].map((x) => tinted(box(0.13, 1.25, 0.13, x, 0.62, 0), 96, 84, 68, 0.27)), tinted(box(2.5, 0.12, 0.06, 0, 1.0, 0), 108, 94, 76, 0.27), tinted(box(2.5, 0.12, 0.06, 0, 0.55, 0), 104, 90, 72, 0.27)],
  bale: () => [tinted(new THREE.CylinderGeometry(0.75, 0.75, 1.3, 10).rotateZ(Math.PI / 2).translate(0, 0.74, 0), 168, 146, 92, 0.31)],
  car: () => [tinted(box(1.75, 0.55, 4.1, 0, 0.62, 0), 150, 150, 150, 0.3), tinted(box(1.55, 0.5, 2.0, 0, 1.12, -0.15), 140, 140, 140, 0.28), tinted(box(1.58, 0.36, 1.7, 0, 1.12, -0.15), 34, 40, 44, 0.24), ...[[-0.8, 1.3], [0.8, 1.3], [-0.8, -1.3], [0.8, -1.3]].map(([x, z]) => tinted(new THREE.CylinderGeometry(0.33, 0.33, 0.26, 8).rotateZ(Math.PI / 2).translate(x, 0.33, z), 26, 26, 26, 0.26))],
  stall: () => [...[[-1.4, -1], [1.4, -1], [-1.4, 1], [1.4, 1]].map(([x, z]) => tinted(box(0.09, 2.2, 0.09, x, 1.1, z), 84, 64, 44, 0.24)), ...[0, 1, 2, 3].map((i) => tinted(box(0.8, 0.06, 2.9, -1.2 + i * 0.8, 2.3, 0).rotateX(0.12), ...(i % 2 ? [214, 206, 190] : [160, 70, 54]), 0.27)), tinted(box(2.6, 0.8, 0.9, 0, 0.4, 0.4), 112, 86, 58, 0.25), tinted(box(0.8, 0.22, 0.7, -0.8, 0.9, 0.4), 176, 122, 48, 0.24), tinted(box(0.8, 0.22, 0.7, 0.1, 0.9, 0.4), 96, 116, 58, 0.24), tinted(box(0.6, 0.6, 0.6, 1.1, 0.3, -0.7), 126, 98, 66, 0.24)],
  pole: () => [tinted(new THREE.CylinderGeometry(0.09, 0.14, 8, 5).translate(0, 4, 0), 88, 74, 58, 0.24), tinted(box(1.9, 0.12, 0.12, 0, 7.5, 0), 80, 68, 54, 0.24)],
};
const PAINT = [[1, 0.98, 0.92], [0.5, 0.62, 0.72], [0.78, 0.36, 0.3], [0.86, 0.78, 0.56], [0.42, 0.44, 0.44], [0.9, 0.9, 0.9]];

// Everything that stands about: instanced, knocked flat, set alight and charred by blasts.
export class Props {
  constructor(G, map) {
    this.G = G; this.sets = []; this.solid = map.cars.map(([x, z]) => ({ x, z })); const trees = [], palms = [], pines = []; let s = 5; const R = () => hash2(s++, 311), T = map.trees;
    const keep = map.keep || [], clear = (x, z, m = 0) => (map.push || Math.hypot(x, z) > 24) && !keep.some(([a, b, r]) => Math.hypot(x - a, z - b) < r) && Math.hypot(x - map.lz[0], z - map.lz[1]) > 13 && !map.roads.some((r) => distPath(r.pts, x, z) < r.w * 0.5 + 2.5) && !map.buildings.some((b) => Math.hypot(x - b.x, z - b.z) < Math.hypot(b.nx, b.nz) * 0.25 + 2) && !(map.river && distPath(map.river.pts, x, z) < map.river.w * 0.5 + 2) && !(map.aprons || []).some((a) => Math.abs(x - a.x) < a.w / 2 && Math.abs(z - a.z) < a.d / 2) && (m || !map.fields.some((f) => Math.abs(x - f.x) < f.w * 0.5 && Math.abs(z - f.z) < f.d * 0.5));
    for (let i = 0; i < 1200 && trees.length + palms.length < T.n; i++) { const x = (R() - 0.5) * 232, z = (R() - 0.5) * 232, bush = R() < 0.42; if (!clear(x, z)) continue; const palm = !bush && R() < T.palm, pine = !palm && !bush && R() < (T.pine || 0); (palm ? palms : pine ? pines : trees).push({ x, z, s: bush ? 0.35 + R() * 0.3 : palm ? 0.9 + R() * 0.45 : 0.85 + R() * 0.6, yaw: R() * 6.28, big: !bush }); }
    for (const [ox, oz, nx, nz] of T.orchard || []) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = ox + i * 5.5 + R(), z = oz + j * 5 + R(); if (clear(x, z, 1)) trees.push({ x, z, s: 0.75 + R() * 0.2, yaw: R() * 6.28, big: true }); }
    for (const [gx, gz, r, n] of T.groves || []) for (let i = 0; i < n; i++) { const a = R() * 6.283, d = Math.sqrt(R()) * r, x = gx + Math.cos(a) * d, z = gz + Math.sin(a) * d; if (clear(x, z, 1)) pines.push({ x, z, s: 0.75 + R() * 0.6, yaw: R() * 6.28, big: true }); }
    const fences = []; for (const l of map.fences || []) for (let i = 1; i < l.length; i++) { const [ax0, az0] = l[i - 1], [bx, bz] = l[i], L = Math.hypot(bx - ax0, bz - az0), n = Math.round(L / 2.5); for (let k = 0; k < n; k++) { if (R() < 0.07) continue; const t = (k + 0.5) / n; fences.push({ x: ax0 + (bx - ax0) * t, z: az0 + (bz - az0) * t, s: 1, yaw: -Math.atan2(bz - az0, bx - ax0) }); } }
    this.add('pine', pines); this.add('fence', fences); this.add('bale', (map.bales || []).map(([x, z], i) => ({ x, z, s: 1, yaw: i * 1.7 }))); this.lamps(map.lamps || []);
    this.add('tree', trees); this.add('palm', palms); this.add('car', map.cars.map(([x, z, yaw], i) => ({ x, z, yaw, s: 1, tint: PAINT[i % PAINT.length] }))); this.add('stall', map.stalls.map(([x, z, yaw]) => ({ x, z, yaw, s: 1 })));
    this.lines = map.poles; const poles = []; this.lines = map.poles.map((l) => l.map(([x, z], i) => { const n = l[i + 1] || l[i], p = l[i + 1] ? l[i] : l[i - 1], o = { x, z, s: 1, yaw: -Math.atan2(n[1] - p[1], n[0] - p[0]) + Math.PI / 2 }; poles.push(o); return o; })); this.add('pole', poles);
    const spans = this.lines.reduce((n, l) => n + l.length - 1, 0); this.wire = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(spans * 2 * 6 * 6), 3)), new THREE.LineBasicMaterial({ color: 0x141414, transparent: true, opacity: 0.7 })); this.wire.frustumCulled = false; G.scene.add(this.wire); this.reset();
  }
  add(kind, list) { if (!list.length) return; const mesh = new THREE.InstancedMesh(mergeGeometries(SHAPES[kind]()), lambert({ vertexColors: true }, { attr: true }), list.length); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; this.G.scene.add(mesh); this.sets.push({ kind, list, mesh }); }
  lamps(list) { // pools of light on the ground, drawn as one mesh. Thermal can't see them.
    if (!list.length) return; const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2); const m = this.glow = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: { uNight: U.uNight }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; vec4 w = instanceMatrix * vec4(position, 1.0); w.xyz += normalize(cameraPosition - w.xyz) * 4.0; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying vec2 vP; uniform float uNight; void main(){ float r = length(vP), a = pow(max(0.0, 1.0 - r), 2.0); gl_FragColor = vec4(vec3(1.0, 0.62, 0.27) * (a * 0.34 + smoothstep(0.09, 0.0, r) * 2.2) * uNight, 1.0); }' }), list.length);
    list.forEach(([x, z, r], i) => m.setMatrixAt(i, m4.makeScale(r, 1, r).setPosition(x, this.G.terrain.height(x, z) + 0.2, z))); m.frustumCulled = false; m.renderOrder = 5; this.G.scene.add(m);
  }
  dispose() { if (this.glow) { this.G.scene.remove(this.glow); this.glow.geometry.dispose(); this.glow.material.dispose(); this.glow.dispose(); } for (const s of this.sets) { this.G.scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose(); s.mesh.dispose(); } this.G.scene.remove(this.wire); this.wire.geometry.dispose(); this.wire.material.dispose(); }
  strings() { // two sagging wires per span, gone once either pole is down
    const a = this.wire.geometry.attributes.position, A = a.array; let k = 0; for (const l of this.lines) for (let i = 1; i < l.length; i++) { const p = l[i - 1], r = l[i]; if (p.goal || r.goal) continue; const hp = this.G.terrain.height(p.x, p.z) + 7.5, hr = this.G.terrain.height(r.x, r.z) + 7.5; for (const o of [-0.8, 0.8]) for (let j = 0; j < 6; j++) for (const t of [j / 6, (j + 1) / 6]) { const cp = Math.cos(p.yaw) * o, sp = -Math.sin(p.yaw) * o, cr = Math.cos(r.yaw) * o, sr = -Math.sin(r.yaw) * o; A[k++] = (p.x + cp) * (1 - t) + (r.x + cr) * t; A[k++] = hp * (1 - t) + hr * t - 4 * t * (1 - t) * 1.3; A[k++] = (p.z + sp) * (1 - t) + (r.z + sr) * t; } } this.wire.geometry.setDrawRange(0, k / 3); a.needsUpdate = true;
  }
  place(S, i) { const t = S.list[i]; q.setFromAxisAngle(ax.set(t.ax, 0, t.az), t.tilt).multiply(qy.setFromAxisAngle(UP, t.yaw)); m4.compose(p3.set(t.x, this.G.terrain.height(t.x, t.z) - 0.05 + (t.hop || 0), t.z), q, s3.setScalar(t.s)); S.mesh.setMatrixAt(i, m4); S.mesh.instanceMatrix.needsUpdate = true; }
  paint(S, i, k) { const t = S.list[i].tint; if (t) K.setRGB(t[0] * k, t[1] * k, t[2] * k); else K.setScalar(k); S.mesh.setColorAt(i, K); S.mesh.instanceColor.needsUpdate = true; }
  reset() { for (const S of this.sets) S.list.forEach((t, i) => { t.tilt = t.tv = t.burn = t.goal = t.sway = t.hop = t.hv = t.hurt = 0; t.air = false; t.ax = 1; t.az = 0; this.place(S, i); this.paint(S, i, 1); }); this.strings(); }
  blast(x, y, z, g, blast) {
    if (g.id === 'g25') { for (const S of this.sets) if (S.kind === 'car') S.list.forEach((t, i) => { if (!t.burn && Math.hypot(t.x - x, t.z - z) < 2.4 && (t.hurt = (t.hurt || 0) + 1) > 7) this.wreck(S, i, t, x, z); }); return; }
    const G = this.G, R = blast * 0.9; for (const S of this.sets) S.list.forEach((t, i) => {
      const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz); if (d < R * 1.9 && d > R * 0.7 && !t.goal && (t.big || S.kind === 'pole')) { t.ax = dz / d; t.az = -dx / d; t.sway = 1; t.st = -d / 115; t.sk = 0.34 * (1 - d / (R * 1.9)); } if (d > R) return; const k = 1 - d / R; if (S.kind === 'car') { if (k > 0.3 && !t.burn) this.wreck(S, i, t, x, z); return; }
      if (k > 0.25 && !t.goal) { t.ax = dz / (d + 0.01); t.az = -dx / (d + 0.01); t.goal = rand(1.2, 1.55); t.tv = 1 + k * 5; if (S.kind === 'pole') { this.strings(); for (let j = 0; j < 8; j++) G.fx.emit(t.x, 7, t.z, rsym(6), rand(1, 6), rsym(6), { life: 0.7, size: 0.1, r: 6, g: 6, b: 8, add: 1, up: -12, heat: 1.6, stretch: 0.05, glow: 1 }); } if (S.kind === 'fence') G.debris.bit(t.x, 0.8, t.z, 0.4, [108, 94, 76], dx + rsym(5), rand(4, 10), dz + rsym(5), 0.4); if (S.kind === 'stall') for (let j = 0; j < 5; j++) G.debris.bit(t.x, 1.2, t.z, rand(0.15, 0.4), [120, 84, 56], dx + rsym(5), rand(4, 10), dz + rsym(5), 0.4); }
      if (k > 0.4) { if (!t.burn && (t.big || S.kind === 'stall') && Math.random() < 0.7) G.fx.fire(t.x, 0.6, t.z, 1.1, rand(12, 24)); t.burn = 1; this.paint(S, i, 0.24); }
    });
  }
  wreck(S, i, t, x, z) { // a parked car goes up
    const G = this.G, d = Math.hypot(t.x - x, t.z - z) + 0.01; t.burn = 1; t.hurt = 0; t.ax = (t.z - z) / d; t.az = -(t.x - x) / d; t.goal = Math.random() < 0.4 ? Math.PI : rand(0.1, 0.35); t.tv = 2; t.hv = rand(5, 8); t.air = true; this.paint(S, i, 0.18); const y = G.terrain.height(t.x, t.z); G.fx.explosion(t.x, y + 0.6, t.z, 'rocket'); G.fx.fire(t.x, y + 0.6, t.z, 1.6, rand(24, 38)); G.terrain.scorch(t.x, t.z, 3.4, 0.7, 0.8); for (let j = 0; j < 5; j++) G.debris.bit(t.x, y + 1, t.z, rand(0.2, 0.5), [70, 66, 60], rsym(9), rand(6, 14), rsym(9), 1); G.audio.world('e40', { x: t.x, y, z: t.z }, G, { gain: 0.6, rate: 1.2 });
  }
  update(dt) {
    for (const S of this.sets) for (let i = 0; i < S.list.length; i++) { const t = S.list[i]; let mv = false; if (t.sway && !t.goal) { t.st += dt; if (t.st > 0) { t.tilt = t.sk * Math.sin(Math.min(t.st * 9, 1.57) + Math.max(0, t.st - 0.175) * 5) * Math.exp(-t.st * 1.5); if (t.st > 3.2) { t.sway = 0; t.tilt = 0; } mv = true; } } if (t.goal && t.tilt < t.goal) { t.tv += dt * 5; t.tilt = Math.min(t.goal, t.tilt + t.tv * dt); mv = true; } if (t.air) { const rest = t.goal > 2 ? 1.3 : 0; t.hv -= 14 * dt; t.hop += t.hv * dt; if (t.hv < 0 && t.hop <= rest) { t.hop = rest; t.air = false; } mv = true; } if (mv) this.place(S, i); }
  }
}
