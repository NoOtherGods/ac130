import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lambert } from '../engine/sensor.js';
import { rand, hash2, clamp } from '../engine/util.js';
import { distPath } from './terrain.js';

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), ax = new THREE.Vector3(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), K = new THREE.Color();

export function tinted(geo, r, g, b, heat) { // bake a flat colour and temperature into a piece of geometry
  geo = geo.index ? geo.toNonIndexed() : geo; const n = geo.attributes.position.count, c = new Float32Array(n * 3), h = new Float32Array(n).fill(heat); for (let i = 0; i < n; i++) { c[i * 3] = r / 255; c[i * 3 + 1] = g / 255; c[i * 3 + 2] = b / 255; }
  geo.deleteAttribute('uv'); geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); geo.setAttribute('aHeat', new THREE.BufferAttribute(h, 1)); return geo;
}
export const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// Trees and scrub: instanced, knocked flat and charred by blasts.
export class Props {
  constructor(G, map) {
    this.G = G; const parts = [tinted(new THREE.CylinderGeometry(0.1, 0.17, 2.4, 5).translate(0, 1.2, 0), 74, 60, 44, 0.24)];
    for (const [x, y, z, r, s] of [[0, 3, 0, 1.5, 1], [0.9, 2.6, 0.3, 1.05, 2], [-0.7, 2.5, 0.7, 1.1, 3], [-0.2, 2.4, -0.9, 1, 4]]) { const g = new THREE.IcosahedronGeometry(r, 1), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const k = 0.78 + 0.44 * hash2(Math.round(a.getX(i) * 40) + s * 99, Math.round(a.getY(i) * 40 + a.getZ(i) * 77)); a.setXYZ(i, a.getX(i) * k, a.getY(i) * k * 0.8, a.getZ(i) * k); } g.translate(x, y, z); g.computeVertexNormals(); parts.push(tinted(g, 78 + s * 5, 84 + s * 4, 50, 0.2)); }
    const spots = []; let s = 5; const R = () => hash2(s++, 311);
    for (let i = 0; i < 900 && spots.length < 95; i++) {
      const x = (R() - 0.5) * 232, z = (R() - 0.5) * 232; if (Math.hypot(x, z) < 24) continue; if (map.roads.some((r) => distPath(r.pts, x, z) < r.w * 0.5 + 2.5)) continue; if (map.buildings.some((b) => Math.hypot(x - b.x, z - b.z) < Math.hypot(b.nx, b.nz) * 0.25 + 2)) continue; if (map.fields.some((f) => Math.abs(x - f.x) < f.w * 0.5 && Math.abs(z - f.z) < f.d * 0.5)) continue;
      spots.push({ x, z, s: R() < 0.45 ? 0.35 + R() * 0.3 : 0.85 + R() * 0.6, yaw: R() * 6.28, tilt: 0, tv: 0, ax: 1, az: 0, burn: 0 });
    }
    this.list = spots; this.mesh = new THREE.InstancedMesh(mergeGeometries(parts), lambert({ vertexColors: true }, { attr: true }), spots.length); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; G.scene.add(this.mesh); this.reset();
  }
  place(i) { const t = this.list[i]; q.setFromAxisAngle(ax.set(t.ax, 0, t.az), t.tilt).multiply(qy.setFromAxisAngle(UP, t.yaw)); m4.compose(p3.set(t.x, this.G.terrain.height(t.x, t.z) - 0.05, t.z), q, s3.setScalar(t.s)); this.mesh.setMatrixAt(i, m4); this.mesh.instanceMatrix.needsUpdate = true; }
  reset() { this.list.forEach((t, i) => { t.tilt = t.tv = t.burn = 0; t.goal = 0; this.place(i); this.mesh.setColorAt(i, K.setScalar(1)); }); this.mesh.instanceColor.needsUpdate = true; }
  blast(x, y, z, g, blast) {
    if (g.id === 'g25') return; this.list.forEach((t, i) => { const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz); if (d > blast * 0.9) return; const k = 1 - d / (blast * 0.9); if (k > 0.25 && !t.goal) { t.ax = dz / (d + 0.01); t.az = -dx / (d + 0.01); t.goal = rand(1.2, 1.55); t.tv = 1 + k * 5; } if (k > 0.4) { if (!t.burn && t.s > 0.7) this.G.fx.fire(t.x, t.y || 0.6, t.z, 1, rand(8, 16)); t.burn = 1; this.mesh.setColorAt(i, K.setScalar(0.24)); this.mesh.instanceColor.needsUpdate = true; } });
  }
  update(dt) { for (let i = 0; i < this.list.length; i++) { const t = this.list[i]; if (t.goal && t.tilt < t.goal) { t.tv += dt * 5; t.tilt = Math.min(t.goal, t.tilt + t.tv * dt); this.place(i); } } }
}
