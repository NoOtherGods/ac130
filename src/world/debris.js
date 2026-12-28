import * as THREE from 'three';
import { CFG } from '../config.js';
import { lambert } from '../engine/sensor.js';
import { RAPIER, GRP } from '../engine/physics.js';
import { rand, rsym, hash2 } from '../engine/util.js';
import { MATS } from './buildings.js';

const C = CFG.caps, N = C.chunks + C.rubble + C.bits;
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), qa = new THREE.Quaternion(), ax = new THREE.Vector3();

// Three tiers in one draw call:
//   chunks: real rigid bodies, few    rubble: settled chunks frozen in place    bits: cheap ballistic crumbs
export class Debris {
  constructor(G) {
    this.G = G; const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), k = (X > 0 ? 1 : 0) + (Y > 0 ? 2 : 0) + (Z > 0 ? 4 : 0); p.setXYZ(i, X * (0.86 + 0.28 * hash2(k, 1)), Y * (0.8 + 0.34 * hash2(k, 2)), Z * (0.86 + 0.28 * hash2(k, 3))); }
    g.computeVertexNormals(); this.heat = new THREE.InstancedBufferAttribute(new Float32Array(N).fill(0.3), 1); g.setAttribute('aHeat', this.heat);
    const m = this.mesh = new THREE.InstancedMesh(g, lambert({}, { attr: true }), N); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color()); G.scene.add(m);
    this.chunks = []; this.free = []; this.rub = 0; this.bits = Array.from({ length: C.bits }, () => ({ on: false })); this.bitHead = 0; this.reset();
  }
  hide(i) { m4.makeScale(0, 0, 0); m4.setPosition(0, -50, 0); this.mesh.setMatrixAt(i, m4); }
  paint(i, col, k = 1, heat = 0.32) { const a = this.mesh.instanceColor.array, l = (c) => c * k / 255; a[i * 3] = l(col[0]); a[i * 3 + 1] = l(col[1]); a[i * 3 + 2] = l(col[2]); this.mesh.instanceColor.needsUpdate = true; this.heat.array[i] = heat; this.heat.needsUpdate = true; }

  chunk(x, y, z, sx, sy, sz, col, vx, vy, vz, yaw = 0, spin = 3, heat = 0.32) {
    if (!this.free.length) this.freeze(this.oldest()); const slot = this.free.pop(), w = this.G.physics.world;
    const b = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }).setLinvel(vx, vy, vz).setAngvel({ x: rsym(spin), y: rsym(spin), z: rsym(spin) }).setAngularDamping(0.6).setLinearDamping(0.05));
    w.createCollider(RAPIER.ColliderDesc.cuboid(sx * 0.46, sy * 0.44, sz * 0.46).setDensity(1.8).setFriction(0.85).setRestitution(0.05).setCollisionGroups(GRP.debris), b);
    const c = { b, slot, sx, sy, sz, col: [col[0], col[1], col[2]], t: 0, vy: vy, vol: sx * sy * sz, heat }; this.chunks.push(c); this.paint(slot, col, 1, heat); return c;
  }
  oldest() { let o = this.chunks[0]; for (const c of this.chunks) if (c.t * (c.b.isSleeping() ? 3 : 1) / (0.5 + c.vol) > o.t / (0.5 + o.vol)) o = c; return o; }
  // Swap a body for a static rubble instance.
  freeze(c, keep = true) {
    const i = this.chunks.indexOf(c); this.chunks.splice(i, 1); if (keep) { const t = c.b.translation(), r = c.b.rotation(), y = Math.min(t.y, this.support(t.x, t.y, t.z) + c.sy * 0.45), slot = C.chunks + this.rub; this.rub = (this.rub + 1) % C.rubble; m4.compose(v3.set(t.x, y, t.z), q.set(r.x, r.y, r.z, r.w), s3.set(c.sx, c.sy, c.sz)); this.mesh.setMatrixAt(slot, m4); this.paint(slot, c.col, 1, 0.27); }
    this.hide(c.slot); this.free.push(c.slot); this.G.physics.world.removeRigidBody(c.b);
  }
  support(x, y, z) { let h = this.G.terrain.height(x, z); for (const b of this.G.structures.list) if (Math.hypot(x - b.x, z - b.z) < b.R) { const f = b.floorAt(x, y, z); if (f > h) h = f; } return h; }
  bit(x, y, z, size, col, vx, vy, vz, heat = 0.32) { const i = this.bitHead; this.bitHead = (i + 1) % C.bits; const b = this.bits[i]; Object.assign(b, { on: true, x, y, z, s: size, sy: size * rand(0.5, 1), vx, vy, vz, a: rand(6), w: rsym(12), ax: rsym(1), az: rsym(1), t: 0 }); this.paint(C.chunks + C.rubble + i, col, rand(0.75, 1.05), heat); }

  // Voxels a blast removed → a handful of physical chunks, more crumbs, and dust for the rest.
  fromVoxels(b, list, x, y, z, force) {
    const n = list.length; if (!n) return; const col = [0, 0, 0], nc = Math.min(26, Math.ceil(n * 0.14)), nb = Math.min(70, Math.ceil(n * 0.4)), step = n / (nc + nb);
    for (let k = 0; k < nc + nb; k++) {
      const v = list[Math.min(n - 1, (k * step + Math.random() * step) | 0)], p = b.voxelWorld(v.x, v.y, v.z); b.color(v.m, v.i, col); let dx = p.x - x, dy = p.y - y + 0.6, dz = p.z - z; const d = Math.hypot(dx, dy, dz) + 0.4, f = force * rand(0.35, 1.1) / (0.7 + d * 0.28);
      dx = dx / d * f + rsym(1.5); dy = Math.abs(dy) / d * f * 0.8 + rand(1, 4); dz = dz / d * f + rsym(1.5);
      if (k < nc) this.chunk(p.x, p.y, p.z, rand(0.35, 1.25), rand(0.3, 0.8), rand(0.35, 1.25), col, dx, dy, dz, rand(6), 7, 0.5); else this.bit(p.x, p.y, p.z, rand(0.12, 0.34), col, dx * 1.4, dy * 1.3, dz * 1.4, 0.45);
    }
  }
  glass(b, list, x, z, force) { // glittering, cold, thrown away from the blast
    const n = Math.min(60, list.length), st = list.length / n; for (let k = 0; k < n; k++) { const v = list[(k * st) | 0], p = b.voxelWorld(v.x, v.y, v.z), dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) + 1, f = force * rand(0.15, 0.5); this.bit(p.x, p.y, p.z, rand(0.1, 0.28), [205, 222, 228], dx / d * f + rsym(3), rand(1, 7), dz / d * f + rsym(3), 0.42); }
  }
  impulse(x, y, z, r, force) { for (const c of this.chunks) { const t = c.b.translation(), dx = t.x - x, dy = t.y - y + 0.8, dz = t.z - z, d = Math.hypot(dx, dy, dz); if (d > r) continue; const f = force * (1 - d / r) * c.b.mass() * 0.8 / (0.5 + c.vol * 0.4) / (d + 0.3); c.b.applyImpulse({ x: dx * f, y: Math.abs(dy) * f + f * 0.4, z: dz * f }, true); } }

  update(dt, stepped) {
    const T = this.G.terrain;
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i]; c.t += dt; const t = this.G.physics.keepAbove(c.b, T, 0.3), v = c.b.linvel();
      if (stepped) { // hard landing: puff of dust, big slabs crack in two and punch what they land on
        const sp = Math.hypot(v.x, v.y, v.z), hit = (c.sp || 0) - sp; c.sp = sp;
        if (hit > 3.5) {
          if (c.vol > 0.25) this.G.fx.dust(t.x, t.y - c.sy * 0.3, t.z, Math.min(3.4, 1.1 + c.vol * 0.7), c.vol > 1 ? 3 : 1, 0.45);
          if (c.vol > 0.7 && hit > 4.5) {
            if (c.vol > 1.4 && hit > 7) this.G.structures.near(t.x, t.y, t.z, 1, (b) => { const l = b.carve(t.x, t.y - c.sy * 0.5 - 0.3, t.z, 0.55, 0.2); if (l.length) this.fromVoxels(b, l, t.x, t.y, t.z, 2); });
            this.split(c, t, v); continue;
          }
        }
      }
      if (c.t > 1 && (c.b.isSleeping() || c.t > 14)) { this.freeze(c); continue; }
      const r = c.b.rotation(); m4.compose(v3.set(t.x, t.y, t.z), q.set(r.x, r.y, r.z, r.w), s3.set(c.sx, c.sy, c.sz)); this.mesh.setMatrixAt(c.slot, m4);
    }
    const base = C.chunks + C.rubble;
    for (let i = 0; i < C.bits; i++) {
      const b = this.bits[i]; if (!b.on) continue; b.t += dt; b.vy -= 9.81 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.a += b.w * dt; const g = T.height(b.x, b.z) + b.sy * 0.4;
      if (b.y < g) { b.y = g; if (b.s > 0.5 && b.vy < -9) this.G.fx.dust(b.x, b.y, b.z, 1.1, 1, 0.4); if (Math.abs(b.vy) < 1.6) b.on = false; b.vy *= -0.32; b.vx *= 0.55; b.vz *= 0.55; b.w *= 0.5; }
      qa.setFromAxisAngle(ax.set(b.ax, 0.3, b.az).normalize(), b.a); m4.compose(v3.set(b.x, b.y, b.z), qa, s3.set(b.s, b.sy, b.s)); this.mesh.setMatrixAt(base + i, m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  split(c, t, v) {
    const k = c.sx > c.sz ? 'sx' : 'sz', o = k === 'sx' ? 'sz' : 'sx', half = c[k] / 2, r = c.b.rotation(); q.set(r.x, r.y, r.z, r.w); ax.set(k === 'sx' ? 1 : 0, 0, k === 'sz' ? 1 : 0).applyQuaternion(q);
    const yaw = 2 * Math.atan2(r.y, r.w), a = [t.x, t.y, t.z], col = c.col, sy = c.sy, os = c[o]; this.freeze(c, false);
    for (const s of [-1, 1]) this.chunk(a[0] + ax.x * s * half / 2, a[1] + 0.15, a[2] + ax.z * s * half / 2, k === 'sx' ? half * 0.95 : os * rand(0.7, 1), sy * rand(0.7, 1), k === 'sz' ? half * 0.95 : os * rand(0.7, 1), col, v.x * 0.5 + ax.x * s * 1.5, rand(0.5, 2), v.z * 0.5 + ax.z * s * 1.5, yaw, 2);
    for (let i = 0; i < 4; i++) this.bit(a[0], a[1], a[2], rand(0.12, 0.3), col, rsym(4), rand(1, 4), rsym(4));
  }
  reset() {
    for (const c of this.chunks) this.G.physics.world.removeRigidBody(c.b); this.chunks.length = 0; this.free = Array.from({ length: C.chunks }, (_, i) => i); this.rub = 0; for (const b of this.bits) b.on = false; for (let i = 0; i < N; i++) this.hide(i); this.mesh.instanceMatrix.needsUpdate = true;
  }
}
