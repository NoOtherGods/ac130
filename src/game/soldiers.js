import * as THREE from 'three';
import { CFG } from '../config.js';
import { lambert } from '../engine/sensor.js';
import { RAPIER, GRP } from '../engine/physics.js';
import { rand, rsym, clamp, lerp } from '../engine/util.js';

export const SIDE = { ENEMY: 0, FRIEND: 1, CIVILIAN: 2 }; // civilians arrive in a later build
const P = 10, LIVE = 58, RAG = CFG.caps.ragdolls, CORPSE = CFG.caps.corpses, TOTAL = (LIVE + RAG + CORPSE) * P;
// segment order: torso head armL armR thighL shinL thighR shinR | rifle pack
const W = [0.23, 0.125, 0.072, 0.072, 0.098, 0.078, 0.098, 0.078, 0.038, 0.15], DP = [0.15, 0.13, 0.072, 0.072, 0.098, 0.078, 0.098, 0.078, 0.05, 0.1];
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), Y = new THREE.Vector3(), X = new THREE.Vector3(), Z = new THREE.Vector3(), S3 = new THREE.Vector3(), out = { x: 0, z: 0 };
const J = Array.from({ length: P * 2 }, () => new THREE.Vector3()); // segment end points in world space
let SC = 1.12; // grows as the gunner zooms out so men never shrink to a speck

export class Soldiers {
  constructor(G) {
    this.G = G; const g = new THREE.CylinderGeometry(0.86, 1, 1, 7, 1); g.computeVertexNormals(); this.heat = new THREE.InstancedBufferAttribute(new Float32Array(TOTAL).fill(0.9), 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aHeat', this.heat);
    const m = this.mesh = new THREE.InstancedMesh(g, lambert({}, { attr: true }), TOTAL); m.castShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color()); G.scene.add(m);
    this.list = []; this.rags = []; this.corpses = []; this.reset();
  }
  reset() {
    for (const r of this.rags) this.dropBodies(r); this.list.length = 0; this.rags.length = 0; this.corpses.length = 0; this.corpseHead = 0; this.free = Array.from({ length: LIVE }, (_, i) => LIVE - 1 - i); this.ragFree = Array.from({ length: RAG }, (_, i) => i);
    m4.makeScale(0, 0, 0).setPosition(0, -60, 0); for (let i = 0; i < TOTAL; i++) this.mesh.setMatrixAt(i, m4); this.mesh.instanceMatrix.needsUpdate = true;
  }
  count(side) { let n = 0; for (const s of this.list) if (s.side === side) n++; return n; }

  spawn(side, x, z, o = {}) {
    if (!this.free.length) return null; const G = this.G, s = { side, slot: this.free.pop(), x, z, y: G.terrain.height(x, z), yaw: o.yaw ?? rand(6.28), hp: side === SIDE.FRIEND ? 100 : 60, st: 'run', t: 0, ph: rand(6), sp: rand(3.1, 4.4) * (o.speed || 1), v: 0, hold: rand(16, 42), burst: rand(1, 3), rocket: !!o.rocket, pose: 0, off: rsym(0.7), stuck: 0, blink: rand(1.2), leads: 0, ...o };
    if (side === SIDE.FRIEND) { s.st = 'hold'; s.pose = 1; s.y = o.y ?? s.y; } if (s.rocket) s.hold = rand(38, 52); this.list.push(s); this.paint(s.slot * P, side, s.rocket); return s;
  }
  paint(base, side, rocket) {
    const E = [[62, 58, 50], [70, 62, 50], [54, 54, 52], [78, 70, 56]][(Math.random() * 4) | 0], cloth = side === SIDE.FRIEND ? [96, 102, 74] : E, legs = side === SIDE.FRIEND ? [100, 98, 76] : [48, 46, 44], skin = side === SIDE.FRIEND ? [84, 90, 66] : [120, 88, 66], cols = [cloth, skin, cloth, cloth, legs, legs, legs, legs, [26, 26, 26], side === SIDE.FRIEND ? [82, 84, 62] : [60, 50, 38]], c = this.mesh.instanceColor.array;
    for (let i = 0; i < P; i++) { for (let k = 0; k < 3; k++) c[(base + i) * 3 + k] = cols[i][k] / 255; this.heat.array[base + i] = i === 8 ? (rocket ? 0.5 : 0.35) : i === 9 ? 0.55 : i === 1 ? 1.15 : i > 3 ? 0.88 : 0.98; } this.mesh.instanceColor.needsUpdate = this.heat.needsUpdate = true;
  }

  // Fill J with the soldier's segment end points for his current pose.
  joints(s) {
    const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), set = (k, f, r, u) => J[k].set(s.x + (sy * f + cy * r) * SC, s.y + u * SC, s.z + (cy * f - sy * r) * SC), run = clamp(s.v / 3.4, 0, 1), p = s.pose;
    if (p > 1.5) { // prone
      set(0, -0.1, 0, 0.17); set(1, 0.45, 0, 0.24); set(2, 0.5, 0, 0.27); set(3, 0.74, 0, 0.32); for (const [k, r] of [[4, -1], [6, 1]]) { set(k, 0.4, r * 0.2, 0.22); set(k + 1, 0.85, r * 0.12, 0.14); } for (const [k, r] of [[8, -1], [12, 1]]) { set(k, -0.12, r * 0.1, 0.14); set(k + 1, -0.55, r * 0.2, 0.1); set(k + 2, -0.55, r * 0.2, 0.1); set(k + 3, -0.98, r * 0.28, 0.08); } set(16, 0.6, 0.06, 0.24); set(17, 1.3, 0.04, 0.26); set(18, 0, 0, 0.32); set(19, 0.32, 0, 0.36); return;
    }
    const hip = lerp(0.92, 0.5, p) - run * 0.05 + Math.abs(Math.sin(s.ph)) * 0.05 * run, lean = 0.06 + run * 0.24 + p * 0.1, sh = hip + 0.52; set(0, 0, 0, hip); set(1, lean, 0, sh); set(2, lean + 0.02, 0, sh + 0.06); set(3, lean + 0.05, 0, sh + 0.31);
    for (const [k, r, ph] of [[8, -1, 0], [12, 1, Math.PI]]) {
      const w = Math.sin(s.ph + ph) * run, kneel = p * (r > 0 ? 1 : 0), th = w * 0.75 + p * (r > 0 ? -0.05 : 0.95) + 0.05, kn = Math.max(0, -Math.cos(s.ph + ph)) * 1.25 * run + kneel * 1.45 + p * (r > 0 ? 0 : 0.95), kf = Math.sin(th) * 0.45, ku = hip - Math.cos(th) * 0.45, a = th - kn;
      set(k, 0, r * 0.1, hip); set(k + 1, kf, r * 0.11, Math.max(0.07, ku)); set(k + 2, kf, r * 0.11, Math.max(0.07, ku)); set(k + 3, kf + Math.sin(a) * 0.46, r * 0.11, Math.max(0.03, ku - Math.cos(a) * 0.46)); }
    const aim = s.st === 'fire' || s.st === 'hold' ? 1 : 0, gx = lerp(0.2, 0.32, aim), gy = lerp(sh - 0.3, sh - 0.02, aim); set(4, lean, -0.23, sh - 0.03); set(5, lean + gx + 0.18, -0.06, gy); set(6, lean, 0.23, sh - 0.03); set(7, lean + gx - 0.1, 0.12, gy - 0.05);
    if (s.rocket) { set(16, lean - 0.45, 0.17, sh + 0.08); set(17, lean + 0.75, 0.15, sh + 0.12); } else { set(16, lean + gx - 0.22, 0.1, gy + 0.02 - (1 - aim) * 0.02); set(17, lean + gx + lerp(0.42, 0.52, aim), lerp(-0.22, 0.04, aim), gy + 0.04); } set(18, lean * 0.4 - 0.17, 0, hip + 0.12); set(19, lean - 0.16, 0, sh - 0.02);
  }
  segment(slot, a, b, k, cy, sy) { // stretch one cylinder between two points
    Y.subVectors(b, a); const L = Y.length() || 0.01; Y.multiplyScalar(1 / L); X.set(cy, 0, -sy); Z.crossVectors(X, Y); if (Z.lengthSq() < 0.02) Z.set(sy, 0, cy); Z.normalize(); X.crossVectors(Y, Z); m4.makeBasis(X.multiplyScalar(W[k] * SC), Y.multiplyScalar(L * (k < 8 ? 1.08 : 1)), Z.multiplyScalar(DP[k] * SC)); m4.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); this.mesh.setMatrixAt(slot, m4);
  }
  hideSlots(base) { m4.makeScale(0, 0, 0).setPosition(0, -60, 0); for (let i = 0; i < P; i++) this.mesh.setMatrixAt(base + i, m4); }

  remove(s) { const i = this.list.indexOf(s); if (i < 0) return; this.list.splice(i, 1); this.hideSlots(s.slot * P); this.free.push(s.slot); }

  kill(s, vx, vy, vz, cause = 'player') {
    if (s.dead) return; s.dead = true; this.joints(s); this.remove(s);
    if (!this.ragFree.length) this.settle(this.rags.reduce((a, b) => (a.t > b.t ? a : b)));
    const slot = this.ragFree.pop(), base = (LIVE + slot) * P, r = { slot, base, t: 0, bodies: [], len: [], heat: 1, side: s.side }, w = this.G.physics.world; const c0 = this.mesh.instanceColor.array; c0.copyWithin(base * 3, s.slot * P * 3, (s.slot + 1) * P * 3); this.heat.array.copyWithin(base, s.slot * P, (s.slot + 1) * P); this.mesh.instanceColor.needsUpdate = this.heat.needsUpdate = true;
    for (let k = 0; k < 8; k++) {
      const a = J[k * 2], b = J[k * 2 + 1]; Y.subVectors(b, a); const L = Math.max(0.12, Y.length()); Y.multiplyScalar(1 / L); q.setFromUnitVectors(X.set(0, 1, 0), Y); const rr = k === 0 ? 0.15 : k === 1 ? 0.11 : 0.07;
      const body = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.05, (a.z + b.z) / 2).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setLinvel(vx + rsym(1), vy + rand(0.6), vz + rsym(1)).setAngvel({ x: rsym(5), y: rsym(4), z: rsym(5) }).setLinearDamping(0.12).setAngularDamping(1.4));
      w.createCollider(RAPIER.ColliderDesc.capsule(Math.max(0.03, L / 2 - rr), rr).setDensity(k === 0 ? 3 : 1.6).setFriction(0.9).setCollisionGroups(GRP.ragdoll), body); r.bodies.push(body); r.len.push(L);
    }
    const local = (body, p) => { const t = body.translation(), o = body.rotation(); C.set(p.x - t.x, p.y - t.y - 0.05, p.z - t.z).applyQuaternion(q.set(-o.x, -o.y, -o.z, o.w)); return { x: C.x, y: C.y, z: C.z }; };
    const join = (i, j, p) => w.createImpulseJoint(RAPIER.JointData.spherical(local(r.bodies[i], p), local(r.bodies[j], p)), r.bodies[i], r.bodies[j], true);
    join(0, 1, J[2]); join(0, 2, J[4]); join(0, 3, J[6]); join(0, 4, J[8]); join(4, 5, J[10]); join(0, 6, J[12]); join(6, 7, J[14]); this.hideSlots(base); this.rags.push(r); this.G.bus.emit('death', { side: s.side, cause, x: s.x, z: s.z });
  }
  dropBodies(r) { for (const b of r.bodies) this.G.physics.world.removeRigidBody(b); r.bodies.length = 0; }
  ragMatrices(r, base) { for (let k = 0; k < 8; k++) { const t = r.bodies[k].translation(), o = r.bodies[k].rotation(); m4.compose(A.set(t.x, t.y, t.z), q.set(o.x, o.y, o.z, o.w), S3.set(W[k] * SC, r.len[k] * 1.08, DP[k] * SC)); this.mesh.setMatrixAt(base + k, m4); } }
  settle(r) { // freeze a ragdoll into a cheap corpse
    const c = this.corpseHead; this.corpseHead = (c + 1) % CORPSE; const base = (LIVE + RAG + c) * P; this.hideSlots(base); this.ragMatrices(r, base); this.mesh.instanceColor.array.copyWithin(base * 3, r.base * 3, (r.base + P) * 3); this.mesh.instanceColor.needsUpdate = true; this.corpses[c] = { base, heat: r.heat }; for (let i = 0; i < P; i++) this.heat.array[base + i] = 0.95 * r.heat; this.heat.needsUpdate = true;
    this.hideSlots(r.base); this.ragFree.push(r.slot); this.dropBodies(r); this.rags.splice(this.rags.indexOf(r), 1);
  }

  blast(x, y, z, g, blast, mul, res, hit) {
    const G = this.G, kr = g.kill * mul;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i], dx = s.x - x, dy = s.y + 0.9 - y, dz = s.z - z, d = Math.hypot(dx, dy, dz); if (d > blast * 1.7) continue;
      let dmg = d < kr ? 999 : d < blast ? 130 * (1 - (d - kr) / (blast - kr)) : 0; if (dmg && d > 1.3 && G.structures.blocked(x, y + 0.5, z, s.x, s.y + 1.1, s.z)) dmg = d < kr * 0.45 ? dmg : dmg * 0.22; if (s.side === SIDE.FRIEND) dmg *= res.owner === 'player' ? 0.75 : 0.16;
      s.hp -= dmg; if (s.hp <= 0) { const f = (g.push * 0.95) / (0.8 + d * 0.16) * rand(0.7, 1.15), l = d + 0.4; this.kill(s, dx / l * f, Math.min(11, f * rand(0.5, 0.85) + 1), dz / l * f, res.owner); if (s.side === SIDE.FRIEND) res.friendly++; else res.kills++; }
      else if (s.side !== SIDE.FRIEND && g.id !== 'g25' ? d < blast * 1.7 : d < 3) { if (s.side !== SIDE.FRIEND && s.st !== 'dive' && Math.random() < 0.75) { s.st = 'dive'; s.t = rand(1, 2.6); } }
    }
    if (g.id !== 'g25') for (const r of this.rags) for (const b of r.bodies) { const t = b.translation(), dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, t.y - y, dz); if (d < blast) { const f = g.push * (1 - d / blast) * b.mass(); b.applyImpulse({ x: dx / (d + 0.3) * f, y: f * 0.8, z: dz / (d + 0.3) * f }, true); } }
  }

  update(dt) {
    SC = 1.12 + 0.5 * clamp((this.G.plane.fov - 6) / 16, 0, 1); const G = this.G, H = G.house, L = this.list, now = (this.clock = (this.clock || 0) + dt);
    for (let i = L.length - 1; i >= 0; i--) {
      const s = L[i]; s.t -= dt;
      if (s.side === SIDE.ENEMY) this.think(s, dt, H); else this.holdFast(s, dt, H); if (s.dead) continue;
      const want = s.st === 'dive' ? 2 : s.st === 'fire' && !s.rocket ? 1 : s.side === SIDE.FRIEND ? s.stance : 0; s.pose += clamp(want - s.pose, -dt * 5, dt * 6); s.ph += s.v * dt * 2.9;
      this.joints(s); const b = s.slot * P, cy = Math.cos(s.yaw), sy = Math.sin(s.yaw); for (let k = 0; k < P; k++) this.segment(b + k, J[k * 2], J[k * 2 + 1], k, cy, sy);
      if (s.side === SIDE.FRIEND && G.view.mode === 2) { const p = (now + s.blink) % 1.15; if (p < 0.13) G.fx.sprite(s.x, s.y + 2.05, s.z, 1.5 * clamp(G.plane.fov / 11, 0.7, 1.7), 7, 7, 7, 1); } // IR strobe
    }
    for (let i = this.rags.length - 1; i >= 0; i--) { const r = this.rags[i]; r.t += dt; let mv = 0; for (const b of r.bodies) { G.physics.keepAbove(b, G.terrain, 0.12); const v = b.linvel(); mv = Math.max(mv, Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z)); } this.ragMatrices(r, r.base); if ((r.t > 1.5 && mv < 0.25) || r.t > 9) this.settle(r); }
    if ((this.cool = (this.cool || 0) - dt) < 0) { this.cool = 1; for (const c of this.corpses) if (c && c.heat > 0.27) { c.heat = Math.max(0.27, c.heat * 0.975); for (let i = 0; i < P; i++) this.heat.array[c.base + i] = 0.95 * c.heat; this.heat.needsUpdate = true; } }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  think(s, dt, H) {
    const G = this.G, dx = H.x - s.x, dz = H.z - s.z, dist = Math.hypot(dx, dz) - H.R * 0.8; let want = 0; s.dist = dist;
    if (s.st === 'dive') { if (s.t <= 0) { s.st = 'run'; s.hold = Math.max(9, s.hold * 0.85); } }
    else if (s.st === 'run') {
      want = s.sp; G.nav.dir(s.x, s.z, out); let ax = out.x + out.z * s.off * 0.25, az = out.z - out.x * s.off * 0.25;
      for (const o of this.list) { if (o === s || o.side !== 0) continue; const ex = s.x - o.x, ez = s.z - o.z, d2 = ex * ex + ez * ez; if (d2 < 3.6 && d2 > 0.001) { const f = 0.55 / d2; ax += ex * f; az += ez * f; } }
      const yaw = Math.atan2(ax, az); let dy = ((yaw - s.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; s.yaw += dy * Math.min(1, dt * 7);
      if (dist < s.hold && s.t <= 0) { s.t = 0.4; if (dist < 5 || !G.structures.blocked(s.x, s.y + 1.4, s.z, H.x, H.y + 3.5, H.z, H)) { s.st = 'fire'; s.t = dist < 5 ? 999 : rand(5, 10); s.burst = rand(0.4, 1.6); } }
    } else if (s.st === 'fire') {
      const yaw = Math.atan2(dx, dz), dy = ((yaw - s.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; s.yaw += dy * Math.min(1, dt * 9);
      if ((s.burst -= dt) <= 0) { if (s.rocket) { s.burst = rand(6, 9); G.mission.rocket(s); } else { s.burst = rand(1.5, 3.2); s.rounds = 4; s.gap = 0; G.mission.incoming(s, dist < 6 ? 2.4 : 1); } }
      if (s.t <= 0) { s.st = 'run'; s.hold = Math.max(3, s.hold * 0.55); s.t = rand(1, 2); }
    }
    this.shoot(s, dt, H.x + rsym(3), H.y + rand(1, H.h), H.z + rsym(3));
    s.v += clamp(want - s.v, -dt * 14, dt * 9);
    if (s.v > 0.05) { const f = s.v * dt, nx = s.x + Math.sin(s.yaw) * f, nz = s.z + Math.cos(s.yaw) * f; if (!G.nav.blocked(nx, nz) || G.nav.blocked(s.x, s.z)) { s.x = nx; s.z = nz; } else if (!G.nav.blocked(nx, s.z)) s.x = nx; else if (!G.nav.blocked(s.x, nz)) s.z = nz; else s.yaw += dt * 6; }
    s.y = G.terrain.height(s.x, s.z);
  }
  holdFast(s, dt, H) { // squad in the house: pick a target, shoot now and then, fall if the floor goes
    const G = this.G, fl = Math.max(G.terrain.height(s.x, s.z), H.floorAt(s.x, s.y + 0.6, s.z)); if (s.y > fl + 0.05) { s.vy = (s.vy || 0) - 9.8 * dt; s.y = Math.max(fl, s.y + s.vy * dt); if (s.y === fl) { if (s.vy < -6) { s.hp -= 45; if (s.hp <= 0) { this.kill(s, 0, 1, 0, 'fall'); return; } } s.vy = 0; } }
    if ((s.burst -= dt) <= 0) { s.burst = rand(1.6, 4.5); let best = null, bd = 60; for (const o of this.list) if (o.side === 0) { const d = Math.hypot(o.x - s.x, o.z - s.z) + rand(14); if (d < bd) { bd = d; best = o; } } s.target = best; if (best) { s.rounds = 3; s.gap = 0; if (Math.random() < 0.05 && bd < 40 && !G.structures.blocked(s.x, s.y + 1.5, s.z, best.x, best.y + 1, best.z, H)) this.kill(best, rsym(1), 1, rsym(1), 'squad'); } }
    const t = s.target; if (t && !t.dead) { const dy = ((Math.atan2(t.x - s.x, t.z - s.z) - s.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; s.yaw += dy * Math.min(1, dt * 5); this.shoot(s, dt, t.x, t.y + 1, t.z); } else s.rounds = 0;
  }
  shoot(s, dt, tx, ty, tz) {
    if (!(s.rounds > 0) || (s.gap -= dt) > 0) return; s.gap = 0.09; s.rounds--; const G = this.G, h = s.y + 1.45 - s.pose * 0.4, mx = s.x + Math.sin(s.yaw) * 1.1, mz = s.z + Math.cos(s.yaw) * 1.1, x = tx - mx, y = ty - h, z = tz - mz, l = Math.hypot(x, y, z), sp = 190;
    G.fx.sprite(mx, h, mz, 0.5, 5, 3.4, 1.5, 1); if (s.rounds & 1) { const p = G.fx.emit(mx, h, mz, x / l * sp, y / l * sp, z / l * sp, { life: l / sp, size: 0.07, r: s.side ? 5 : 3, g: s.side ? 1.6 : 4, b: 1, add: 1, drag: 0, stretch: 0.014, heat: 1.3, glow: 1, wind: 0 }); p.life = p.max = l / sp; }
  }
}
