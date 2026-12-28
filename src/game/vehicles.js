import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lambert } from '../engine/sensor.js';
import { RAPIER, GRP } from '../engine/physics.js';
import { rand, rsym, clamp } from '../engine/util.js';
import { tinted, box } from '../world/props.js';
import { SIDE } from './soldiers.js';

const CAP = 7, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qp = new THREE.Quaternion(), v3 = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), e = new THREE.Euler(), K = new THREE.Color(), R = new THREE.Matrix4(), T = new THREE.Vector3();
const wheel = (x, z, r) => tinted(new THREE.CylinderGeometry(r, r, 0.34, 9).rotateZ(Math.PI / 2).translate(x, r, z), 28, 28, 28, 0.62);

// Faces +z. Hood and exhaust glow in thermal.
const pickup = () => mergeGeometries([tinted(box(1.9, 0.55, 4.9, 0, 0.75, 0), 128, 116, 92, 0.42), tinted(box(1.74, 0.34, 1.35, 0, 1.12, 1.6), 128, 116, 92, 1.0), tinted(box(1.7, 0.72, 1.35, 0, 1.38, 0.35), 112, 102, 82, 0.5), tinted(box(1.6, 0.4, 1.42, 0, 1.44, 0.35), 34, 40, 44, 0.42), tinted(box(0.12, 0.45, 2.1, -0.89, 1.2, -1.4), 128, 116, 92, 0.38), tinted(box(0.12, 0.45, 2.1, 0.89, 1.2, -1.4), 128, 116, 92, 0.38),
  tinted(box(0.14, 1.0, 0.14, 0, 1.5, -1.35), 40, 40, 40, 0.4), tinted(box(0.5, 0.5, 0.1, 0, 2.0, -1.0), 70, 72, 62, 0.4), tinted(box(0.12, 0.12, 1.7, 0, 2.05, -0.6), 26, 26, 26, 0.75), tinted(box(0.46, 0.75, 0.32, 0, 1.75, -1.8), 60, 56, 48, 0.98), tinted(box(0.24, 0.27, 0.26, 0, 2.27, -1.75), 118, 88, 66, 1.15),
  wheel(-0.86, 1.55, 0.42), wheel(0.86, 1.55, 0.42), wheel(-0.86, -1.5, 0.42), wheel(0.86, -1.5, 0.42)]);
const truck = () => mergeGeometries([tinted(box(2.2, 0.4, 7, 0, 0.95, 0), 58, 60, 50, 0.4), tinted(box(2.2, 1.35, 1.5, 0, 1.75, 1.75), 86, 90, 68, 0.52), tinted(box(1.9, 0.8, 1.2, 0, 1.45, 2.95), 86, 90, 68, 1.0), tinted(box(2.0, 0.5, 1.56, 0, 2.05, 1.76), 32, 38, 42, 0.44), tinted(box(2.36, 1.75, 4.2, 0, 2.05, -1.35), 104, 100, 78, 0.55), tinted(box(2.1, 0.2, 4.0, 0, 3.0, -1.35), 112, 108, 84, 0.42),
  ...[2.6, -1.3, -2.6].flatMap((z) => [wheel(-0.95, z, 0.52), wheel(0.95, z, 0.52)])]);
// Eight wheels, sloped nose, small turret. Shrugs off everything but the 105.
const apc = () => { const slab = (w, h, d, x, y, z, k, heat) => { const g = new THREE.BoxGeometry(w, h, d), a = g.attributes.position; for (let i = 0; i < a.count; i++) { if (a.getY(i) > 0) a.setX(i, a.getX(i) * 0.78); if (a.getZ(i) > 0) a.setY(i, a.getY(i) * k); } g.translate(x, y, z); g.computeVertexNormals(); return tinted(g, 78, 84, 70, heat); };
  return mergeGeometries([slab(2.7, 1.25, 4.6, 0, 1.55, -1.1, 1, 0.42), slab(2.7, 1.25, 2.3, 0, 1.55, 2.35, 0.55, 0.46), tinted(box(2.1, 0.1, 1.5, 0.1, 2.22, -2.4), 66, 70, 60, 1.05), tinted(box(2.72, 0.5, 6.4, 0, 1.0, 0), 62, 66, 56, 0.4), tinted(new THREE.CylinderGeometry(0.62, 0.8, 0.6, 8).translate(0, 2.45, 0.2), 74, 80, 66, 0.44), tinted(box(0.14, 0.14, 2.3, 0, 2.5, 1.7), 34, 34, 34, 0.8), ...[2.5, 0.95, -0.95, -2.5].flatMap((z) => [wheel(-1.2, z, 0.56), wheel(1.2, z, 0.56)])]); };
const ARMOR = { g25: 0.03, g40: 0.24, rocket: 0.2, g105: 1 };
const KIND = { apc: { hp: 700, hx: 1.35, hy: 0.95, hz: 3.4, cy: 1.4, speed: 7.5, stop: 34, power: 3.2, armor: true, muzzle: 1.3 }, tech: { hp: 250, hx: 1, hy: 0.75, hz: 2.45, cy: 1.0, speed: 13, stop: 38 }, truck: { hp: 380, hx: 1.15, hy: 1.2, hz: 3.5, cy: 1.65, speed: 10.5, stop: 30, load: 4 } };

export class Vehicles {
  constructor(G) {
    this.G = G; this.mesh = {}; for (const [k, geo] of [['tech', pickup()], ['truck', truck()], ['apc', apc()]]) { const m = this.mesh[k] = new THREE.InstancedMesh(geo, lambert({ vertexColors: true }, { attr: true }), CAP); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.setColorAt(0, K.setScalar(1)); G.scene.add(m); } this.list = []; this.reset();
  }
  reset() { for (const v of this.list) if (v.body) this.G.physics.world.removeRigidBody(v.body); this.list.length = 0; this.free = { tech: [...Array(CAP).keys()], truck: [...Array(CAP).keys()], apc: [...Array(CAP).keys()] }; m4.makeScale(0, 0, 0).setPosition(0, -60, 0); for (const k in this.mesh) { for (let i = 0; i < CAP; i++) this.mesh[k].setMatrixAt(i, m4); this.mesh[k].instanceMatrix.needsUpdate = true; } }
  alive() { let n = 0; for (const v of this.list) if (!v.dead && !v.friend && !v.block) n++; return n; }

  spawn(kind, path, o = {}) {
    if (!this.free[kind].length) { const w = this.list.find((v) => v.kind === kind && v.dead && v.age > 6); if (!w) return null; this.drop(w); }
    const k = KIND[kind], v = { kind, k, slot: this.free[kind].pop(), path, d: 0, sp: k.speed, hp: k.hp, st: 'drive', t: 0, load: k.load || 0, burst: 2, age: 0, x: path[0][0], z: path[0][1], y: 0, yaw: 0, pitch: 0, roll: 0, off: rsym(1.1), stop: k.stop + rsym(7), ...o };
    this.mesh[kind].setColorAt(v.slot, K.setScalar(1)); this.mesh[kind].instanceColor.needsUpdate = true; this.along(v); v.yaw = v.want + (v.st === 'parked' ? 1.4 : 0); this.list.push(v); return v;
  }
  drop(v) { if (v.body) this.G.physics.world.removeRigidBody(v.body); if (v.fire) v.fire.dead = true; m4.makeScale(0, 0, 0).setPosition(0, -60, 0); this.mesh[v.kind].setMatrixAt(v.slot, m4); this.free[v.kind].push(v.slot); this.list.splice(this.list.indexOf(v), 1); }

  along(v) { let d = v.d; const p = v.path; for (let i = 1; i < p.length; i++) { const dx = p[i][0] - p[i - 1][0], dz = p[i][1] - p[i - 1][1], l = Math.hypot(dx, dz); if (d <= l || i === p.length - 1) { const t = Math.min(1, d / l); v.x = p[i - 1][0] + dx * t + dz / l * v.off; v.z = p[i - 1][1] + dz * t - dx / l * v.off; v.want = Math.atan2(dx, dz); v.end = i === p.length - 1 && t >= 1; return; } d -= l; } }

  // Position `t` seconds from now, if it keeps driving. Null when it isn't moving.
  lead(v, t, out) { if (v.dead || v.friend || v.st !== 'drive' || v.sp < 2.5) return null; const s = { x: v.x, z: v.z, want: v.want, end: v.end, d: v.d }, H = this.G.house, left = Math.max(0, Math.hypot(v.x - H.x, v.z - H.z) - H.R * 0.6 - v.stop); v.d += Math.min(v.sp * t, left + v.sp * 0.4); this.along(v); out.x = v.x; out.z = v.z; Object.assign(v, s); return out; }

  update(dt) {
    const G = this.G, H = G.house;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const v = this.list[i], mesh = this.mesh[v.kind]; v.age += dt;
      if (v.dead) {
        if (v.body) { const t = G.physics.keepAbove(v.body, G.terrain, v.k.hy * 0.9), o = v.body.rotation(); q.set(o.x, o.y, o.z, o.w); v.x = t.x; v.y = t.y; v.z = t.z; m4.compose(v3.set(t.x, t.y, t.z), q, ONE); m4.multiply(R.makeTranslation(0, -v.k.cy, 0)); mesh.setMatrixAt(v.slot, m4); if (v.age > 3 && v.body.isSleeping()) { G.physics.world.removeRigidBody(v.body); v.body = null; } }
      } else {
        const dist = Math.hypot(v.x - H.x, v.z - H.z) - H.R * 0.6; let ahead = null; for (const o of this.list) if (o !== v) { const ax = o.x - v.x, az = o.z - v.z, f = ax * Math.sin(v.yaw) + az * Math.cos(v.yaw); if (f > 0 && f < 11 && Math.abs(ax * Math.cos(v.yaw) - az * Math.sin(v.yaw)) < 2.3) ahead = o; }
        if (v.friend) { const go = v.cruise > 0 && !v.end && !(ahead && !ahead.dead && (ahead.friend || ahead.block)); v.sp += clamp((go ? v.cruise : 0) - v.sp, -dt * 7, dt * 2.5); v.d += v.sp * dt; if (G.view.mode !== 0 && G.mission.live && (v.age + v.slot * 0.3) % 1.1 < 0.13) G.fx.sprite(v.x, v.y + 3.2, v.z, 1.1, 7, 7, 7, 1); }
        else if (v.st === 'drive') { const cut = G.mission.cutAhead(v), go = dist > v.stop && !v.end && !ahead && !cut; v.sp += clamp((go ? v.k.speed : 0) - v.sp, -dt * 11, dt * 5); v.d += v.sp * dt; if (!go && v.sp < 0.4) { if (ahead && !ahead.dead && dist > v.stop) v.t += dt; else v.t += dt * 4; if (cut) v.end = true; if (v.t > 1.6) { v.st = 'stopped'; v.t = 0.4; if (v.load) G.bus.emit('dismount', v); } } else v.t = 0; }
        this.along(v); if (v.st === 'parked') v.want += 1.4; let dy = ((v.want - v.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; v.yaw += dy * Math.min(1, dt * 3.5); const s = Math.sin(v.yaw), c = Math.cos(v.yaw), h = (f, r) => G.terrain.height(v.x + s * f + c * r, v.z + c * f - s * r), f = h(v.k.hz, 0), b = h(-v.k.hz, 0), l = h(0, -1), r = h(0, 1); v.y = (f + b) / 2 + Math.sin(v.age * 21) * 0.012 * v.sp / 10; v.nose = (v.nose || 0) + (clamp((v.sp - (v.sp0 ?? v.sp)) / Math.max(dt, 1e-3), -9, 5) * -0.009 - (v.nose || 0)) * Math.min(1, dt * 5); v.sp0 = v.sp; v.pitch = -Math.atan2(f - b, v.k.hz * 2) + v.nose; v.roll = Math.atan2(r - l, 2) + clamp(dy * v.sp * 0.012, -0.07, 0.07);
        q.setFromEuler(e.set(v.pitch, v.yaw, v.roll, 'YXZ')); m4.compose(v3.set(v.x, v.y, v.z), q, ONE); mesh.setMatrixAt(v.slot, m4);
        if (G.map.env?.night && !v.block && (v.st === 'drive' || v.age < 60)) for (const r of [-0.7, 0.7]) G.fx.sprite(v.x + s * (v.k.hz + 0.1) + c * r, v.y + 0.95, v.z + c * (v.k.hz + 0.1) - s * r, 0.55, 5, 4.4, 3.2, 0.9, 0, 0, 0, 0, 0.6); // headlights
        if (v.sp > 3 && (v.dust = (v.dust || 0) - dt) <= 0) { v.dust = 0.13 / G.fx.mul; G.fx.emit(v.x - s * v.k.hz, v.y + 0.3, v.z - c * v.k.hz, rsym(1), rand(0.4, 1.2), rsym(1), { life: rand(1.6, 2.8), size: 0.8, grow: rand(2.6, 4), r: 0.44, g: 0.38, b: 0.3, a: G.map.env?.rain ? 0.09 : 0.26, drag: 1, heat: 0.27 }); }
        if (v.st === 'stopped') {
          if (v.load && (v.t -= dt) <= 0) { v.t = 0.42; v.load--; const o = G.soldiers.spawn(SIDE.ENEMY, v.x - s * (v.k.hz + 1) + rsym(0.7), v.z - c * (v.k.hz + 1) + rsym(0.7), { yaw: v.yaw + Math.PI + rsym(0.6), speed: G.mission.speed }); if (!o) v.load++; }
          if (v.kind !== 'truck' && (v.burst -= dt) <= 0) { v.burst = rand(1.7, 2.8); v.rounds = 7; v.gap = 0; G.mission.incoming(v, v.k.power || 2.3); }
          if (v.kind !== 'truck' && !v.end && dist > v.stop + 16 && !G.mission.cutAhead(v)) { v.st = 'drive'; v.t = 0; } // the target has moved on
        }
        if (v.kind !== 'truck' && v.rounds > 0) { v.pose = 0; const y0 = v.y; v.y += v.k.muzzle || 0.6; G.soldiers.shoot(v, dt, H.x + rsym(3), H.y + rand(1, H.h), H.z + rsym(3)); v.y = y0; }
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // Ray against each oriented box.
  raycast(x, y, z, dx, dy, dz, max) {
    let best = null; for (const v of this.list) { const c = Math.cos(v.yaw), s = Math.sin(v.yaw), py = (v.dead ? v.y : v.y + v.k.cy); const ox = x - v.x, oz = z - v.z, lx = ox * c - oz * s, lz = ox * s + oz * c, ly = y - py, ex = dx * c - dz * s, ez = dx * s + dz * c; let t0 = 0, t1 = max; for (const [o, d, h] of [[lx, ex, v.k.hx], [ly, dy, v.k.hy], [lz, ez, v.k.hz]]) { if (Math.abs(d) < 1e-6) { if (Math.abs(o) > h) { t1 = -1; break; } continue; } const a = (-h - o) / d, b = (h - o) / d; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); } if (t1 >= t0 && (!best || t0 < best.t)) best = { t: t0, x: x + dx * t0, y: y + dy * t0, z: z + dz * t0, kind: 'vehicle', vehicle: v }; } return best;
  }

  blast(x, y, z, g, blast, mul, res, hit) {
    const G = this.G;
    for (const v of this.list) {
      const cy = v.dead ? v.y : v.y + v.k.cy, dx = v.x - x, dy = cy - y, dz = v.z - z, d = Math.max(0, Math.hypot(dx, dy, dz) - v.k.hx); if (d > blast) continue; const near = 1 - d / blast;
      if (!v.dead) { v.hp -= (hit.vehicle === v ? g.damage * 1.25 : g.damage * near * near) * (v.friend ? (res.owner === 'player' ? 0.6 * G.close.brace : 0.35) : 1) * (v.k.armor ? ARMOR[g.id] ?? 1 : 1); if (v.k.armor && v.hp > 0 && hit.vehicle === v && res.owner === 'player') res.bounce = true; if (v.hp <= 0) { this.destroy(v, x, y, z, g, near); if (v.friend) { if (res.owner === 'player') { res.friendly++; G.mission.stats.ff++; } } else { res.vehicles++; res.kills += v.crew || 0; } } }
      else if (v.body || near > 0.45) { if (g.id !== 'g25') { this.body(v); const m = v.body.mass(), f = g.push * near * 0.6 * m, l = Math.hypot(dx, dz) + 0.5; v.body.applyImpulse({ x: dx / l * f, y: f * 0.8, z: dz / l * f }, true); v.body.applyTorqueImpulse({ x: rsym(f * 1.4), y: rsym(f * 0.5), z: rsym(f * 1.4) }, true); v.age = 0; } }
    }
  }
  body(v) {
    if (v.body) return; const m = new THREE.Matrix4(); this.mesh[v.kind].getMatrixAt(v.slot, m); m.multiply(R.makeTranslation(0, v.k.cy, 0)); m.decompose(T, q, v3);
    v.body = this.G.physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(T.x, T.y + 0.05, T.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setAngularDamping(0.5).setLinearDamping(0.1)); this.G.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(v.k.hx, v.k.hy, v.k.hz).setDensity(0.9).setFriction(0.8).setRestitution(0.08).setCollisionGroups(GRP.vehicle), v.body);
  }
  destroy(v, x, y, z, g, near) {
    const G = this.G; v.dead = true; if (v.friend && G.mission.live) G.mission.truckLost(v); v.crew = v.load; this.body(v); v.y += v.k.cy; const m = v.body.mass(), dx = v.x - x, dz = v.z - z, l = Math.hypot(dx, dz) + 0.6, f = (4 + g.push * near * 0.55) * m; v.body.setLinvel({ x: Math.sin(v.yaw) * v.sp, y: 0, z: Math.cos(v.yaw) * v.sp }, true);
    v.body.applyImpulse({ x: dx / l * f * 0.7, y: f * rand(0.75, 1.1), z: dz / l * f * 0.7 }, true); const tq = f * rand(1.1, 2.1), side = Math.random() < 0.5 ? -1 : 1; v.body.applyTorqueImpulse({ x: Math.sin(v.yaw) * tq * side + rsym(tq * 0.5), y: rsym(tq * 0.4), z: Math.cos(v.yaw) * tq * side + rsym(tq * 0.5) }, true); v.age = 0;
    this.mesh[v.kind].setColorAt(v.slot, K.setScalar(0.2)); this.mesh[v.kind].instanceColor.needsUpdate = true; v.fire = G.fx.fire(v.x, v.y, v.z, 1.9, rand(26, 40), () => v);
    if (g.id !== 'g105') { G.fx.explosion(v.x, v.y, v.z, 'g40'); G.terrain.scorch(v.x, v.z, 4, 0.7, 0.8); } for (let i = 0; i < 7; i++) G.debris.bit(v.x, v.y + 0.5, v.z, rand(0.2, 0.55), [58, 54, 48], rsym(11), rand(6, 17), rsym(11), 1); for (let i = 0; i < 3; i++) G.debris.chunk(v.x + rsym(1), v.y + 1, v.z + rsym(1), rand(0.4, 1.1), 0.15, rand(0.4, 1.1), [66, 62, 54], rsym(8), rand(7, 14), rsym(8), 0, 9, 0.9);
    for (let i = 0; i < Math.min(3, v.load); i++) { const s = G.soldiers.spawn(SIDE.ENEMY, v.x + rsym(1.4), v.z + rsym(1.4)); if (s) { G.soldiers.kill(s, rsym(8), rand(5, 10), rsym(8)); } } v.load = 0;
  }
}
