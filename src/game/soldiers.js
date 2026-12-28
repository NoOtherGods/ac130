import * as THREE from 'three';
import { CFG } from '../config.js';
import { lambert } from '../engine/sensor.js';
import { RAPIER, GRP } from '../engine/physics.js';
import { rand, rsym, clamp, lerp, smooth } from '../engine/util.js';

import { Panic, beaten } from './panic.js';
export const SIDE = { ENEMY: 0, FRIEND: 1, CIVILIAN: 2 };
const P = 16, LIVE = 64, RAG = CFG.caps.ragdolls, CORPSE = CFG.caps.corpses, TOTAL = (LIVE + RAG + CORPSE) * P;
// segments: chest head upperL upperR thighL shinL thighR shinR | rifle pack foreL foreR bootL bootR hat hips. The first eight are ragdoll bodies.
const W = [0.22, 0.112, 0.07, 0.07, 0.096, 0.07, 0.096, 0.07, 0.036, 0.15, 0.056, 0.056, 0.062, 0.062, 0.142, 0.185], DP = [0.145, 0.125, 0.07, 0.07, 0.096, 0.07, 0.096, 0.07, 0.05, 0.1, 0.056, 0.056, 0.115, 0.115, 0.155, 0.14];
const foot = { f: 0, u: 0, pitch: 0 }, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), Y = new THREE.Vector3(), X = new THREE.Vector3(), Z = new THREE.Vector3(), S3 = new THREE.Vector3(), out = { x: 0, z: 0 };
const J = Array.from({ length: P * 2 }, () => new THREE.Vector3()); // segment end points in world space
const F = new Float32Array(P * 6), F2 = new Float32Array(P * 6); // the same in the soldier's own frame: forward, right, up
let T = F; const set = (k, f, r, u) => { T[k * 3] = f; T[k * 3 + 1] = r; T[k * 3 + 2] = u; };
let SC = 1.12; // grows as the gunner zooms out so men never shrink to a speck

export class Soldiers {
  constructor(G) {
    this.G = G; const g = new THREE.LatheGeometry([[0.02, -0.5], [0.74, -0.49], [1, -0.32], [0.95, 0.1], [0.84, 0.36], [0.6, 0.49], [0.02, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 7); this.heat = new THREE.InstancedBufferAttribute(new Float32Array(TOTAL).fill(0.9), 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aHeat', this.heat);
    const m = this.mesh = new THREE.InstancedMesh(g, lambert({}, { attr: true }), TOTAL); m.castShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color()); G.scene.add(m);
    this.panic = new Panic(G); this.list = []; this.rags = []; this.corpses = []; this.reset();
  }
  reset() {
    for (const r of this.rags) this.dropBodies(r); this.list.length = 0; this.rags.length = 0; this.corpses.length = 0; this.corpseHead = 0; this.free = Array.from({ length: LIVE }, (_, i) => LIVE - 1 - i); this.ragFree = Array.from({ length: RAG }, (_, i) => i);
    m4.makeScale(0, 0, 0).setPosition(0, -60, 0); for (let i = 0; i < TOTAL; i++) this.mesh.setMatrixAt(i, m4); this.mesh.instanceMatrix.needsUpdate = true;
  }
  count(side) { let n = 0; for (const s of this.list) if (s.side === side) n++; return n; }

  spawn(side, x, z, o = {}) {
    if (!this.free.length) return null; const G = this.G, s = { side, slot: this.free.pop(), x, z, y: G.terrain.height(x, z), yaw: o.yaw ?? rand(6.28), hp: side === SIDE.FRIEND ? 100 : 60, st: 'run', t: 0, ph: rand(1), sp: rand(3.1, 4.4) * (o.speed || 1), v: 0, hold: rand(26, 52), burst: rand(1, 3), rocket: !!o.rocket, pose: 0, off: rsym(0.7), stuck: 0, blink: rand(1.2), leads: 0, build: rand(0.94, 1.07), gait: rand(0.9, 1.12), prone: Math.random() < 0.3, hunch: 0, id: side === SIDE.FRIEND || !G.mission?.tier?.id, off: rsym(0.7 + (G.mission?.tier?.spread || 0) * 1.6), ...o };
    if (side === SIDE.CIVILIAN) { s.unarmed = true; s.rocket = false; }
    if (side === SIDE.FRIEND) { s.st = 'hold'; s.pose = 1; s.y = o.y ?? s.y; } if (s.rocket) s.hold = rand(38, 52); this.list.push(s); this.paint(s.slot * P, side, s.rocket); if (o.st === 'rope') s.t = 9; if (o.perch) { s.st = 'perch'; s.y = o.y; s.hold = 0; } return s;
  }
  paint(base, side, rocket) {
    const pk = (l) => l[(Math.random() * l.length) | 0], fr = side === SIDE.FRIEND, cv = side === SIDE.CIVILIAN, cloth = fr ? [96, 102, 74] : cv ? pk([[196, 186, 168], [150, 62, 52], [74, 104, 148], [204, 172, 88], [128, 96, 132]]) : pk([[62, 58, 50], [84, 72, 54], [54, 56, 60], [92, 84, 68], [58, 66, 48], [104, 92, 74]]), legs = fr ? [100, 98, 76] : pk([[48, 46, 44], [70, 62, 50], [44, 50, 60]]), skin = [126, 92, 70], vest = fr ? [74, 78, 56] : cv ? cloth : Math.random() < 0.45 ? pk([[44, 46, 36], [70, 56, 38]]) : cloth, hat = fr ? [82, 88, 64] : pk([[150, 140, 122], [40, 38, 38], [120, 44, 38], skin, cloth]), boot = [38, 32, 28];
    const cols = [vest, skin, cloth, cloth, legs, legs, legs, legs, [26, 26, 26], fr ? [82, 84, 62] : [60, 50, 38], Math.random() < 0.4 ? skin : cloth, skin, boot, boot, hat, legs], H = [0.98, 1.15, 0.98, 0.98, 0.9, 0.86, 0.9, 0.86, rocket ? 0.5 : 0.35, 0.55, 1.04, 1.08, 0.7, 0.7, fr ? 0.62 : 0.86, 0.95], c = this.mesh.instanceColor.array;
    for (let i = 0; i < P; i++) { for (let k = 0; k < 3; k++) c[(base + i) * 3 + k] = cols[i][k] / 255; this.heat.array[base + i] = H[i]; } this.mesh.instanceColor.needsUpdate = this.heat.needsUpdate = true;
  }

  prone(s) { // elbows down, legs splayed; crawls when moving
    const w = Math.sin(s.ph * 6.283) * Math.min(1, s.v * 2), aim = s.st === 'fire' ? 1 : 0; set(0, 0.02, 0, 0.17); set(1, 0.44, 0, 0.27); set(2, 0.5, 0, 0.3); set(3, 0.72, 0, 0.36);
    for (const [u, f, r] of [[4, 20, -1], [6, 22, 1]]) { const e = 0.62 + r * w * 0.14; set(u, 0.4, r * 0.2, 0.24); set(u + 1, e, r * 0.27, 0.07); set(f, e, r * 0.27, 0.07); set(f + 1, 0.86 + r * w * 0.1, r * 0.07, 0.2); }
    for (const [k, b, r] of [[8, 24, -1], [12, 26, 1]]) { const n = r * w * 0.16; set(k, -0.12, r * 0.1, 0.14); set(k + 1, -0.52 + n, r * (0.22 + Math.abs(n) * 0.5), 0.1); set(k + 2, -0.52 + n, r * (0.22 + Math.abs(n) * 0.5), 0.1); set(k + 3, -0.94 + n, r * 0.3, 0.09); set(b, -0.94 + n, r * 0.3, 0.07); set(b + 1, -1.08 + n, r * 0.35, 0.04); }
    if (s.unarmed) { set(16, 0, 0, 0.2); set(17, 0, 0, 0.21); } else if (s.rocket) { set(16, 0.05, 0.2, 0.36); set(17, 1.25, 0.18, 0.4); } else { set(16, 0.6, 0.06, 0.24 + aim * 0.06); set(17, 1.3, 0.04, 0.26 + aim * 0.06); } set(18, 0, 0, 0.32); set(19, 0.32, 0, 0.38); set(28, 0.64, 0, 0.4); set(29, 0.75, 0, 0.42); set(30, -0.16, 0, 0.15); set(31, 0.06, 0, 0.18);
  }
  // Where one ankle is, `c` of the way through its own stride. Planted feet travel back at exactly walking speed, so they never slide.
  stride(c, run, m, L, o) {
    const duty = lerp(0.62, 0.36, run), S = L * duty, front = S * 0.44, back = S * 0.56; let f, u, pitch;
    if (c < duty) { const t = c / duty, off = smooth(0.55, 1, t); f = front - S * t; u = 0.08 + off * lerp(0.07, 0.12, run); pitch = 0.28 * (1 - smooth(0, 0.16, t)) - off * 0.8; }
    else { const t = (c - duty) / (1 - duty), t2 = t * t, t3 = t2 * t, e = -L * (1 - duty) * 0.62; f = (2 * t3 - 3 * t2 + 1) * -back + (t3 - 2 * t2 + t) * e + (3 * t2 - 2 * t3) * front + (t3 - t2) * e; u = lerp(0.08 + lerp(0.07, 0.12, run), 0.08, t) + Math.sin(Math.PI * t ** 0.72) * lerp(0.07, 0.34, run); pitch = lerp(-0.8 - run * 0.75, 0.28, smooth(0.1, 0.9, t)); }
    o.f = f * m; o.u = 0.08 + (u - 0.08) * m; o.pitch = pitch * m;
  }
  upright(s, p) { // p: 0 standing, 1 kneeling
    const run = clamp((s.v - 1.2) / 2.2, 0, 1), m = clamp(s.v / 0.9, 0, 1), T2 = Math.PI * 2, ph = s.ph, mid = lerp(0.31, 0.18, run), breathe = Math.sin((this.clock || 0) * 2 + s.off * 9) * 0.006, hn = s.hunch * (1 - p);
    const bob = Math.cos((ph - mid) * T2 * 2) * lerp(0.018, -0.042, run) * m, tw = Math.cos(ph * T2) * lerp(0.05, 0.085, run) * m, sway = -Math.cos((ph - mid) * T2) * 0.028 * m, hip = lerp(0.9, 0.5, p) - run * 0.05 - hn * 0.17 + bob;
    const lean = 0.04 + run * 0.17 + clamp(s.acc || 0, -6, 6) * 0.022 + p * 0.1 + hn * 0.24, sh = hip + 0.52 - lean * lean * 0.5 + breathe, aim = s.aimK || 0, look = Math.sin((this.clock || 0) * 0.7 + s.off * 20) * 0.035 * (1 - aim) * (1 - run);
    set(30, -0.01, sway, hip - 0.05); set(31, lean * 0.25, sway, hip + 0.16); set(0, lean * 0.18, sway, hip + 0.1); set(1, lean, sway * 0.4, sh); set(2, lean + 0.02, 0, sh + 0.05); set(3, lean + 0.05 + aim * 0.02, aim * 0.03 + look, sh + 0.3); set(28, lean + 0.045 + aim * 0.02, aim * 0.03 + look * 0.8, sh + 0.21); set(29, lean + 0.04 + aim * 0.02, aim * 0.03 + look, sh + 0.345);
    for (const [k, b, r, o] of [[8, 24, -1, 0], [12, 26, 1, 0.5]]) { // put the ankle where the stride says, then bend the knee to reach it
      this.stride((ph + o) % 1, run, m, s.len || 2.2, foot); const idle = 1 - m, hf = -r * tw * 0.55, hr = r * 0.1 + sway; let af = foot.f + (r < 0 ? 0.13 : -0.13) * idle, au = foot.u, pitch = foot.pitch;
      if (p > 0) { af = lerp(af, r < 0 ? 0.36 : -0.36, p); au = lerp(au, r < 0 ? 0.08 : 0.12, p); pitch = lerp(pitch, r < 0 ? 0 : -1.05, p); }
      let df = af - hf, du = au - hip, d = Math.hypot(df, du); if (d > 0.875) { const q = 0.875 / d; df *= q; du *= q; d = 0.875; af = hf + df; au = hip + du; } const h = Math.sqrt(Math.max(0.0004, 0.445 * 0.445 - d * d / 4)), ar = r * lerp(0.115, 0.065, run) + r * idle * 0.03, kf = hf + df / 2 - du / d * h, ku = Math.max(0.07, hip + du / 2 + df / d * h);
      set(k, hf, hr, hip); set(k + 1, kf, (hr + ar) / 2 + r * 0.015, ku); set(k + 2, kf, (hr + ar) / 2 + r * 0.015, ku); set(k + 3, af, ar, au); set(b, af - 0.055 * Math.cos(pitch), ar, au - 0.02 - 0.05 * Math.sin(pitch)); set(b + 1, af + 0.16 * Math.cos(pitch), ar + r * 0.015, Math.max(0.025, au - 0.04 + 0.16 * Math.sin(pitch)));
    }
    // both hands on the weapon: low ready and swinging with the shoulders while moving, shouldered to fire
    const gx = lerp(0.24 + tw * 0.5, 0.32, aim), gy = lerp(sh - 0.29 - bob * 0.4, sh - 0.02, aim), gr = lerp(-0.02 + tw * 0.8, 0.05, aim); let lf = lean + gx + 0.2, lr = gr - 0.1, lu = gy + 0.01, rf = lean + gx - 0.08, rr = gr + 0.1, ru = gy - 0.05;
    if (s.rocket) { set(16, lean - 0.45, 0.17, sh + 0.08); set(17, lean + 0.75, 0.15, sh + 0.12); lf = lean + 0.36; lr = 0.1; lu = sh + 0.04; rf = lean + 0.12; rr = 0.2; ru = sh + 0.02; } else { set(16, lean + gx - 0.24, gr + 0.08, gy + 0.02 - (1 - aim) * 0.03); set(17, lean + gx + lerp(0.4, 0.54, aim), lerp(gr - 0.24, 0.05, aim), gy + lerp(-0.02, 0.05, aim)); }
    if (s.arms || s.duck > 0) { const c = (this.clock || 0) * 9 + s.off * 20, k = s.arms; // 1 both hands over the head, 2 one hand to the head, 3 flailing
      if (k === 3) { const a = Math.sin(c) * 0.3, b = Math.cos(c * 1.15) * 0.3; lf = lean + 0.2 + a; lr = -0.34; lu = sh + 0.22 + b; rf = lean + 0.2 - a; rr = 0.34; ru = sh + 0.22 - b; } else { rf = lean + 0.1; rr = 0.12; ru = sh + 0.38; if (k !== 2) { lf = lean + 0.1; lr = -0.12; lu = sh + 0.38; } else { lf = lean + 0.25; lr = -0.42; lu = sh - 0.1; } } }
    if (s.unarmed) { set(16, lean, 0, hip); set(17, lean, 0, hip + 0.01); } else if (s.arms) { set(16, lean + 0.12, 0.2, hip + 0.1); set(17, lean + 0.6, 0.1, hip - 0.25); }
    for (const [u, f, r, hf, hr, hu] of [[4, 20, -1, lf, lr, lu], [6, 22, 1, rf, rr, ru]]) { const sf = lean + r * tw, su = sh - 0.03, sr = r * 0.22, ef = (sf + hf) / 2 - 0.05, er = (sr + hr) / 2 + r * 0.1, eu = (su + hu) / 2 - 0.12; set(u, sf, sr, su); set(u + 1, ef, er, eu); set(f, ef, er, eu); set(f + 1, hf, hr, hu); }
    set(18, lean * 0.4 - 0.18, 0, hip + 0.14); set(19, lean - 0.17, 0, sh - 0.02);
    if (s.st === 'rope') { // sliding down a line, legs wrapped
      const w = Math.sin((this.clock || 0) * 5 + s.off * 9) * 0.05; for (const [u, f, r] of [[4, 20, -1], [6, 22, 1]]) { set(u, lean, r * 0.2, sh - 0.03); set(u + 1, lean + 0.2, r * 0.16, sh + 0.2 + r * 0.05); set(f, lean + 0.2, r * 0.16, sh + 0.2 + r * 0.05); set(f + 1, 0.26, 0, sh + 0.42 + r * 0.09); }
      for (const [k, b, r] of [[8, 24, -1], [12, 26, 1]]) { set(k, 0, r * 0.1, hip); set(k + 1, 0.26 + w, r * 0.1, hip - 0.34); set(k + 2, 0.26 + w, r * 0.1, hip - 0.34); set(k + 3, 0.12 - w, r * 0.04, hip - 0.72); set(b, 0.12 - w, r * 0.04, hip - 0.74); set(b + 1, 0.24 - w, r * 0.05, hip - 0.82); }
    }
  }
  // Fill J with the soldier's segment end points for his current pose, blending between kneeling and prone.
  joints(s) {
    const p = s.pose, k = SC * s.build, roll = s.roll || 0, cy = Math.cos(s.yaw), sy = Math.sin(s.yaw); T = F; if (p >= 2) this.prone(s); else { this.upright(s, Math.min(1, p)); if (p > 1) { T = F2; this.prone(s); T = F; const t = p - 1; for (let i = 0; i < F.length; i++) F[i] += (F2[i] - F[i]) * t; } }
    for (let i = 0; i < P * 2; i++) { const f = F[i * 3], r = F[i * 3 + 1] + F[i * 3 + 2] * roll; J[i].set(s.x + (sy * f + cy * r) * k, s.y + F[i * 3 + 2] * k, s.z + (cy * f - sy * r) * k); }
  }
  segment(slot, a, b, k, cy, sy) { // stretch one cylinder between two points
    Y.subVectors(b, a); const L = Y.length() || 0.01; Y.multiplyScalar(1 / L); X.set(cy, 0, -sy); Z.crossVectors(X, Y); if (Z.lengthSq() < 0.02) Z.set(sy, 0, cy); Z.normalize(); X.crossVectors(Y, Z); m4.makeBasis(X.multiplyScalar(W[k] * SC), Y.multiplyScalar(L * (k < 8 ? 1.1 : 1.04)), Z.multiplyScalar(DP[k] * SC)); m4.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); this.mesh.setMatrixAt(slot, m4);
  }
  hideSlots(base) { m4.makeScale(0, 0, 0).setPosition(0, -60, 0); for (let i = 0; i < P; i++) this.mesh.setMatrixAt(base + i, m4); }

  remove(s) { const i = this.list.indexOf(s); if (i < 0) return; this.list.splice(i, 1); this.hideSlots(s.slot * P); this.free.push(s.slot); }

  kill(s, vx, vy, vz, cause = 'player', gun = '', near = 0) { // near: 0..1, how close the shell was
    if (s.dead) return; s.dead = true; this.joints(s); this.remove(s);
    if (!this.ragFree.length) this.settle(this.rags.reduce((a, b) => (a.t > b.t ? a : b)));
    const slot = this.ragFree.pop(), base = (LIVE + slot) * P, r = { slot, base, t: 0, bodies: [], len: [], heat: 1, side: s.side }, w = this.G.physics.world; const c0 = this.mesh.instanceColor.array; c0.copyWithin(base * 3, s.slot * P * 3, (s.slot + 1) * P * 3); this.heat.array.copyWithin(base, s.slot * P, (s.slot + 1) * P); this.mesh.instanceColor.needsUpdate = this.heat.needsUpdate = true;
    for (let k = 0; k < 8; k++) {
      const a = J[k * 2], b = k === 2 ? J[21] : k === 3 ? J[23] : J[k * 2 + 1]; Y.subVectors(b, a); const L = Math.max(0.12, Y.length()); Y.multiplyScalar(1 / L); q.setFromUnitVectors(X.set(0, 1, 0), Y); const rr = k === 0 ? 0.15 : k === 1 ? 0.11 : 0.07;
      const body = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.05, (a.z + b.z) / 2).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setLinvel(vx + rsym(1), vy + rand(0.6), vz + rsym(1)).setAngvel({ x: rsym(5), y: rsym(4), z: rsym(5) }).setLinearDamping(0.12).setAngularDamping(1.4));
      w.createCollider(RAPIER.ColliderDesc.capsule(Math.max(0.03, L / 2 - rr), rr).setDensity(k === 0 ? 3 : 1.6).setFriction(0.9).setCollisionGroups(GRP.ragdoll), body); r.bodies.push(body); r.len.push(L);
    }
    const local = (body, p) => { const t = body.translation(), o = body.rotation(); C.set(p.x - t.x, p.y - t.y - 0.05, p.z - t.z).applyQuaternion(q.set(-o.x, -o.y, -o.z, o.w)); return { x: C.x, y: C.y, z: C.z }; };
    const gore = this.G.settings.gore, off = new Set(), fx = this.G.fx; r.bleed = []; // what comes off depends on what hit him
    if (gore && gun) { const n = gun === 'g105' ? (near > 0.55 ? 5 : near > 0.2 ? 2 : 0) : gun === 'g40' ? (near > 0.45 ? 2 : Math.random() < 0.4 ? 1 : 0) : gun === 'g25' && Math.random() < 0.12 ? 1 : 0, c = [1, 2, 3, 4, 5, 6, 7]; for (let i = 0; i < n; i++) off.add(c.splice((Math.random() * c.length) | 0, 1)[0]);
      for (const k of off) { const b = r.bodies[k], v = b.linvel(), f = gun === 'g25' ? 2 : 6; b.setLinvel({ x: v.x + rsym(f), y: v.y + rand(1, f), z: v.z + rsym(f) }, true); r.bleed.push(b); } }
    fx.blood(s.x, s.y + 1.1, s.z, vx, vy, vz, gun === 'g105' ? 2 : gun === 'g40' ? 1.4 : 0.6); if (gore) r.stain = 0.7;
    const join = (i, j, p) => !off.has(j) && w.createImpulseJoint(RAPIER.JointData.spherical(local(r.bodies[i], p), local(r.bodies[j], p)), r.bodies[i], r.bodies[j], true);
    join(0, 1, J[2]); join(0, 2, J[4]); join(0, 3, J[6]); join(0, 4, J[8]); join(4, 5, J[10]); join(0, 6, J[12]); join(6, 7, J[14]); this.hideSlots(base); this.rags.push(r); this.G.bus.emit('death', { side: s.side, name: s.name, hostage: s.hostage, cause, x: s.x, z: s.z });
  }
  dropBodies(r) { for (const b of r.bodies) this.G.physics.world.removeRigidBody(b); r.bodies.length = 0; }
  ragMatrices(r, base) { for (let k = 0; k < 8; k++) { const t = r.bodies[k].translation(), o = r.bodies[k].rotation(); m4.compose(A.set(t.x, t.y, t.z), q.set(o.x, o.y, o.z, o.w), S3.set(W[k] * SC, r.len[k] * 1.08, DP[k] * SC)); this.mesh.setMatrixAt(base + k, m4);
    // parts that ride on a body: forearms, boots, hat, hips
    const L = r.len[k], put = (i, y, len) => { m4.compose(B.set(0, y, 0).applyQuaternion(q).add(A), q, S3.set(W[i] * SC, len, DP[i] * SC)); this.mesh.setMatrixAt(base + i, m4); };
    if (k === 0) put(15, -L * 0.5, 0.26); else if (k === 1) put(14, L * 0.3, 0.15); else if (k === 2 || k === 3) { m4.compose(B.set(0, -L * 0.22, 0).applyQuaternion(q).add(A), q, S3.set(W[k] * SC, L * 0.56, DP[k] * SC)); this.mesh.setMatrixAt(base + k, m4); put(k + 8, L * 0.25, L * 0.52); } else if (k === 5) put(12, L * 0.5, 0.14); else if (k === 7) put(13, L * 0.5, 0.14); } }
  settle(r) { // freeze a ragdoll into a cheap corpse
    const c = this.corpseHead; this.corpseHead = (c + 1) % CORPSE; const base = (LIVE + RAG + c) * P; this.hideSlots(base); this.ragMatrices(r, base); this.mesh.instanceColor.array.copyWithin(base * 3, r.base * 3, (r.base + P) * 3); this.mesh.instanceColor.needsUpdate = true; this.corpses[c] = { base, heat: r.heat }; for (let i = 0; i < P; i++) this.heat.array[base + i] = 0.95 * r.heat; this.heat.needsUpdate = true;
    this.hideSlots(r.base); this.ragFree.push(r.slot); this.dropBodies(r); this.rags.splice(this.rags.indexOf(r), 1);
  }

  // One of ours is hit badly enough to go down. He gets a second chance unless it was your shell.
  fell(s, vx, vy, vz, cause) {
    if (s.dead) return; if (s.side === SIDE.FRIEND && cause !== 'player' && this.G.mission.live && (s.falls = (s.falls || 0) + 1) < 3) { s.hurt = true; s.hp = 38; s.calm = 0; s.mend = 0; s.carrier = null; s.rounds = 0; this.G.radio.say('man_hurt', { m: s.name }); this.G.bus.emit('hurt', s); return; } this.kill(s, vx, vy, vz, cause);
  }

  blast(x, y, z, g, blast, mul, res, hit) {
    const G = this.G, kr = g.kill * mul;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i], dx = s.x - x, dy = s.y + 0.9 - y, dz = s.z - z, d = Math.hypot(dx, dy, dz); if (d > blast * 1.7) continue; const alive = s.side === SIDE.ENEMY && !s.perch && s.st !== 'rope' && !s.dead;
      let dmg = d < kr ? 999 : d < blast ? (g.id === 'g25' ? 34 : g.id === 'g105' ? 95 : 84) * (1 - (d - kr) / (blast - kr)) : 0; if (dmg && d > 1.3 && G.structures.blocked(x, y + 0.5, z, s.x, s.y + 1.1, s.z)) dmg = d < kr * (g.id === 'g40' && G.weapons.mods.air && res.owner === 'player' ? 0.95 : 0.45) ? dmg : dmg * 0.22; if (s.side === SIDE.FRIEND) dmg *= res.owner === 'player' ? 0.75 * G.close.brace * (s.hurt ? 0.5 : 1) : 0.16; else if (s.side === SIDE.CIVILIAN) dmg *= s.hostage ? 0.35 : 0.8;
      s.hp -= dmg; if (s.hp <= 0) { const f = (g.push * 0.95) / (0.8 + d * 0.16) * rand(0.7, 1.15) * (g.id === 'g25' ? 0.34 : g.id === 'g40' ? 0.72 : 1.05), l = d + 0.4; if (s.side === SIDE.FRIEND && res.owner !== 'player') { this.fell(s, dx / l * f, 2, dz / l * f, res.owner); continue; } this.kill(s, dx / l * f, g.id === 'g25' ? rand(0.2, 1.2) : Math.min(12, f * rand(0.5, 0.85) + 1), dz / l * f, res.owner, g.id, clamp(1 - d / (kr * 1.2), 0, 1)); if (s.side === SIDE.FRIEND) res.friendly++; else if (s.side === SIDE.CIVILIAN) res.civ++; else res.kills++; }
      else if (s.side === SIDE.CIVILIAN) { if (g.id !== 'g25' || d < 8) G.civs.scare(s, x, z, d, blast); }
      else if (s.perch) s.burst = Math.max(s.burst, g.id === 'g105' ? rand(4, 8) : rand(1.5, 3)); // heads down
      else if (alive && g.id !== 'g25') this.panic?.shock(s, x, z, d, 1 - d / (blast * 1.7), g.id, dmg > 32);
      else if (alive && d < 5) { s.fear = (s.fear || 0) + 0.05; if (dmg > 14 && s.hp < 40 && !beaten(s) && Math.random() < 0.5) this.panic?.set(s, 'crawl'); else if (s.fear > 0.9 && !beaten(s) && s.st !== 'cower') this.panic?.decide(s); else if ((s.st === 'run' || s.st === 'fire') && Math.random() < 0.3) { s.st = 'dive'; s.t = rand(1, 2.4); } }
      else if (s.side === SIDE.FRIEND && g.id === 'g105') s.duck = rand(1.2, 2.4); // your own side ducks too
    }
    if (res.kills && g.id !== 'g25') this.panic?.witness(x, z, res.kills);
    if (g.id !== 'g25') for (const r of this.rags) for (const b of r.bodies) { const t = b.translation(), dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, t.y - y, dz); if (d < blast) { const f = g.push * (1 - d / blast) * b.mass(); b.applyImpulse({ x: dx / (d + 0.3) * f, y: f * 0.8, z: dz / (d + 0.3) * f }, true); } }
  }

  update(dt) {
    SC = 1.12 + 0.5 * clamp((this.G.plane.fov - 6) / 16, 0, 1); const G = this.G, H = G.house, L = this.list, now = (this.clock = (this.clock || 0) + dt);
    for (let i = L.length - 1; i >= 0; i--) {
      const s = L[i]; s.t -= dt;
      if (s.side === SIDE.ENEMY) { if (s.perch) this.perched(s, dt, H); else this.think(s, dt, H); } else if (s.go) { if (!this.evacuate(s, dt)) continue; } else if (s.side === SIDE.CIVILIAN) G.civs.man(s, dt); else if (G.mission.escort) G.mission.escort.man(s, dt, H); else this.holdFast(s, dt, H); if (s.dead) continue;
      const want = s.st === 'dive' || s.st === 'down' || s.st === 'crawl' || s.hurt ? 2 : s.st === 'cover' && s.v < 0.4 ? 1.15 : s.st === 'aim' ? 0.75 : s.st === 'cower' || s.duck > 0 ? 1.15 : s.st === 'help' ? (s.v < 1.6 ? 0.45 : 0) : s.st === 'perch' ? 0.8 : s.st === 'fire' && !s.rocket ? (s.prone ? 2 : 1) : s.side === SIDE.FRIEND && !s.go ? s.stance : 0; s.aimK = lerp(s.aimK || 0, s.st === 'fire' || s.st === 'hold' || s.st === 'perch' || s.st === 'aim' ? 1 : 0, Math.min(1, dt * 7)); if (s.duck > 0) s.duck -= dt; s.hunch = Math.max(s.st === 'cower' || s.duck > 0 ? 1 : s.st === 'reel' || s.st === 'help' ? 0.75 : s.side === 0 && s.st === 'run' && s.dist < 34 ? 0.45 : 0, s.hunch - dt * 0.6); s.pose += clamp(want - s.pose, -dt * 5, dt * 6); s.len = lerp(1.35, 2.35, clamp((s.v - 1.2) / 2.2, 0, 1)) * s.gait; s.ph = (s.ph + s.v * dt / (s.len * SC * s.build)) % 1; if (dt > 0) { const a = (s.v - (s.v0 ?? s.v)) / dt, ty = ((s.yaw - (s.yaw0 ?? s.yaw) + Math.PI * 3) % (Math.PI * 2) - Math.PI) / dt, e = Math.min(1, dt * 6); s.acc = lerp(s.acc || 0, a, e); s.roll = lerp(s.roll || 0, clamp(ty * s.v * 0.022, -0.2, 0.2), e); s.v0 = s.v; s.yaw0 = s.yaw; }
      this.joints(s); const b = s.slot * P, cy = Math.cos(s.yaw), sy = Math.sin(s.yaw); for (let k = 0; k < P; k++) this.segment(b + k, J[k * 2], J[k * 2 + 1], k, cy, sy);
      if (s.side === SIDE.FRIEND && (G.view.mode === 2 || (G.view.mode === 1 && G.mission.escort))) { const p = (now + s.blink) % 1.15; if (p < 0.13) G.fx.sprite(s.x, s.y + 2.05, s.z, (G.view.mode === 1 ? 0.8 : 1.5) * clamp(G.plane.fov / 11, 0.7, 1.7), 7, 7, 7, 1); } // IR strobe
    }
    for (let i = this.rags.length - 1; i >= 0; i--) { const r = this.rags[i]; r.t += dt; let mv = 0;
      if (r.t < 0.9 && r.bleed.length && (r.drip = (r.drip || 0) - dt) <= 0) { r.drip = 0.045; for (const b of r.bleed) { const t = b.translation(), v = b.linvel(); G.fx.emit(t.x, t.y, t.z, v.x * 0.4 + rsym(0.6), v.y * 0.4, v.z * 0.4 + rsym(0.6), { life: 0.7, size: 0.11, grow: 0.07, r: 0.2, g: 0.012, b: 0.01, a: 0.9, drag: 0.5, up: -13, stretch: 0.04, heat: 1.1, wind: 0 }); } }
      if (r.stain && r.t > r.stain) { r.stain = 0; for (const b of [r.bodies[0], ...r.bleed]) { const t = b.translation(); if (t.y - G.terrain.height(t.x, t.z) < 1.2) G.terrain.stain(t.x, t.z, b === r.bodies[0] ? rand(0.8, 1.5) : rand(0.4, 0.8)); } } for (const b of r.bodies) { G.physics.keepAbove(b, G.terrain, 0.12); const v = b.linvel(); mv = Math.max(mv, Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z)); } this.ragMatrices(r, r.base); if ((r.t > 1.5 && mv < 0.25) || r.t > 9) this.settle(r); }
    if ((this.cool = (this.cool || 0) - dt) < 0) { this.cool = 1; for (const c of this.corpses) if (c && c.heat > 0.27) { c.heat = Math.max(0.27, c.heat * 0.975); for (let i = 0; i < P; i++) this.heat.array[c.base + i] = 0.95 * c.heat; this.heat.needsUpdate = true; } }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  think(s, dt, H) {
    if ((this.panic ||= new Panic(this.G)).update(s, dt)) { if (!s.dead) s.dist = Math.hypot(H.x - s.x, H.z - s.z); return; }
    const G = this.G, dx = H.x - s.x, dz = H.z - s.z, dist = Math.hypot(dx, dz) - H.R * 0.8; let want = 0; s.dist = dist;
    if (s.st === 'rope') { s.v = 0; s.y -= 6.2 * dt; const g = G.terrain.height(s.x, s.z); if (s.y <= g) { s.y = g; s.st = 'run'; s.rope = null; s.hunch = 1; } return; }
    const T = G.mission.tier, loading = T?.smart && G.weapons.state.g105.reload > 1;
    if (s.st === 'aim') { s.v = Math.max(0, s.v - dt * 8); const P = G.plane.pos, dy = ((Math.atan2(P.x - s.x, P.z - s.z) - s.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; s.yaw += dy * Math.min(1, dt * 5); if (!s.rocket) { s.sam = false; s.st = 'run'; } else if (s.t <= 0) { if (G.mission.live) G.air.launch(s); else s.st = 'run'; } return; }
    if (s.st === 'cover') { // behind a wall, as seen from the aircraft, until the big gun is empty
      const c = s.cover, cx = c.x - s.x, cz = c.z - s.z, d = Math.hypot(cx, cz); if (d > 0.9 && s.t > 4) this.panic.move(s, dt, Math.atan2(cx, cz), Math.min(s.sp * 1.15, 0.8 + d)); else { s.v = Math.max(0, s.v - dt * 9); s.y = G.terrain.height(s.x, s.z); } if (loading || s.t <= 0 || (d < 1 && !G.structures.blocked(G.plane.pos.x, G.plane.pos.y, G.plane.pos.z, s.x, s.y + 0.9, s.z) && s.t < 6)) { s.st = 'run'; s.t = rand(0.3, 1); s.hid = rand(9, 16); } return;
    }
    if (s.st === 'run' && !s.rush && dist > 14) { if (T?.smoke && G.air.pop <= 0 && dist < 60 && (s.fear > 0.15 || Math.random() < dt * 0.03) && !G.nav.blocked(s.x, s.z)) G.air.smoke(s.x + Math.sin(s.yaw) * 5, s.z + Math.cos(s.yaw) * 5); if (T?.smart && !loading && (s.hid = (s.hid ?? rand(2, 7)) - dt) <= 0) this.hide(s); }
    if (s.st === 'dive') { want = s.t < 0.7 ? 0 : 0.5; if (s.t <= 0) { s.st = 'run'; s.hunch = 1; s.hold = Math.max(9, s.hold * 0.85); } }
    else if (s.st === 'run') {
      want = s.sp * (loading ? 1.28 : 1); G.nav.dir(s.x, s.z, out); let ax = out.x + out.z * s.off * 0.25, az = out.z - out.x * s.off * 0.25;
      for (const o of this.list) { if (o === s || o.side !== 0) continue; const ex = s.x - o.x, ez = s.z - o.z, d2 = ex * ex + ez * ez; if (d2 < 3.6 + (T?.spread || 0) * 26 && d2 > 0.001) { const f = (0.55 + (T?.spread || 0) * 1.6) / d2; ax += ex * f; az += ez * f; } }
      const yaw = Math.atan2(ax, az); let dy = ((yaw - s.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; s.yaw += dy * Math.min(1, dt * 7);
      if (dist < s.hold && s.t <= 0) { s.t = 0.4; if (dist < 5 || !G.structures.blocked(s.x, s.y + 1.4, s.z, H.x, H.y + 3.5, H.z, H)) { s.st = 'fire'; s.t = dist < 5 ? 999 : rand(5, 10); s.burst = rand(0.4, 1.6); } }
    } else if (s.st === 'fire') {
      const yaw = Math.atan2(dx, dz), dy = ((yaw - s.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; s.yaw += dy * Math.min(1, dt * 9);
      if ((s.burst -= dt) <= 0) { if (s.rocket) { s.burst = rand(6, 9); G.mission.rocket(s); } else { s.burst = rand(1.5, 3.2); s.rounds = 4; s.gap = 0; G.mission.incoming(s, dist < 6 ? 2.4 : 1); } }
      if (s.t <= 0) { s.st = 'run'; s.hold = Math.max(3, s.hold * 0.55); s.t = rand(1, 2); }
    }
    this.shoot(s, dt, H.x + rsym(3), H.y + rand(1, H.h), H.z + rsym(3));
    s.v += clamp(want - s.v, -dt * 9, dt * 6.5);
    if (s.v > 0.05) { const f = s.v * dt, nx = s.x + Math.sin(s.yaw) * f, nz = s.z + Math.cos(s.yaw) * f; if (!G.nav.blocked(nx, nz) || G.nav.blocked(s.x, s.z)) { s.x = nx; s.z = nz; } else if (!G.nav.blocked(nx, s.z)) s.x = nx; else if (!G.nav.blocked(s.x, nz)) s.z = nz; else s.yaw += dt * 6; }
    s.y = G.terrain.height(s.x, s.z);
  }
  hide(s) { // nearest wall that puts itself between him and the gunner
    const G = this.G, P = G.plane.pos; s.hid = rand(5, 9); let best = null, bd = 20; for (const b of G.structures.list) { if (!b.spec.roof || b === G.house || b.count < b.total * 0.4) continue; const d = Math.hypot(b.x - s.x, b.z - s.z) - b.R; if (d < bd) { bd = d; best = b; } } if (!best) return;
    const l = Math.hypot(P.x, P.z) || 1, r = Math.min(best.R, Math.max(best.hx, best.hz)) + 1.4, x = best.x - P.x / l * r + rsym(2.5), z = best.z - P.z / l * r + rsym(2.5); if (G.nav.blocked(x, z)) return; s.cover = { x, z }; s.st = 'cover'; s.t = rand(9, 14); s.rounds = 0;
  }
  perched(s, dt, H) { // shooting from a window or a roof until the floor goes
    const G = this.G, b = s.perch, fl = Math.max(G.terrain.height(s.x, s.z), b.floorAt(s.x, s.y + 0.5, s.z)); s.v = 0; s.dist = Math.hypot(H.x - s.x, H.z - s.z);
    if (s.y > fl + 0.05) { s.vy = (s.vy || 0) - 9.8 * dt; s.y = Math.max(fl, s.y + s.vy * dt); if (s.y === fl) { const hard = s.vy < -5; s.vy = 0; if (hard || s.y < b.y + 1) { this.kill(s, rsym(1), 0.5, rsym(1)); return; } } }
    s.yaw = Math.atan2(H.x - s.x, H.z - s.z); if ((s.burst -= dt) <= 0) { s.burst = rand(2.2, 4.2); s.rounds = 4; s.gap = 0; G.mission.incoming(s, 1.1); } this.shoot(s, dt, H.x + rsym(3), H.y + rand(2, H.h), H.z + rsym(3));
  }
  // Put up to n men in a building's windows and on its roof, facing the house. Returns how many fitted.
  garrison(b, n, roofOk) {
    const H = this.G.house, spots = [], dx = H.x - b.x, dz = H.z - b.z, L = Math.hypot(dx, dz), lx = (dx * b.cos - dz * b.sin) / L, lz = (dx * b.sin + dz * b.cos) / L, at = (x, y, z) => b.grid[x + y * b.nx + z * b.sz];
    const side = Math.abs(lx) > Math.abs(lz) ? [lx > 0 ? b.nx - 1 : 0, 0] : [0, lz > 0 ? b.nz - 1 : 0], alongX = Math.abs(lz) >= Math.abs(lx), fix = alongX ? side[1] : side[0], inn = fix ? -1 : 1, N = alongX ? b.nx : b.nz;
    for (let y = 4; y < b.ny; y += 7) for (let a = 2; a < N - 2; a++) { const m = alongX ? at(a, y, fix) : at(fix, y, a); if (m !== 5 && m !== 6) continue; const x = alongX ? a + 1 : fix + inn * 2.5, z = alongX ? fix + inn * 2.5 : a + 1; if (at(x | 0, y, z | 0) || at(x | 0, y - 2, z | 0)) continue; spots.push([x, y - 4, z]); a += 2; }
    if (roofOk && !b.spec.ridge) { const top = b.spec.roof; if (top) for (const t of [0.25, 0.5, 0.75]) { const a = N * t | 0, x = alongX ? a : fix + inn * 2.5, z = alongX ? fix + inn * 2.5 : a; if (!at(x | 0, top + 1, z | 0) && at(x | 0, top - 1, z | 0)) spots.push([x, top, z]); } }
    let k = 0; while (k < n && spots.length) { const [x, y, z] = spots.splice((Math.random() * spots.length) | 0, 1)[0], w = b.toWorld(x * 0.5 - b.hx, y * 0.5 + 0.02, z * 0.5 - b.hz); if (!this.spawn(SIDE.ENEMY, w.x, w.z, { y: w.y, perch: b, hp: 60 })) break; k++; } return k;
  }
  evacuate(s, dt) { // out of the door and into the helicopter
    const G = this.G, g = s.go[0]; s.st = 'run'; if (!g) return true; if (g.wait) { if ((g.wait -= dt) > 0) return true; s.go.shift(); return true; }
    if (g.door) { const p = g.door; s.x = p.x; s.z = p.z; s.y = G.terrain.height(s.x, s.z); s.pose = 0; s.go.shift(); return true; }
    const dx = g.x - s.x, dz = g.z - s.z, d = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), dy = ((yaw - s.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; s.yaw += dy * Math.min(1, dt * 8); s.v += clamp(4.6 - s.v, -dt * 14, dt * 9); s.x += Math.sin(s.yaw) * s.v * dt; s.z += Math.cos(s.yaw) * s.v * dt; s.y = Math.max(G.terrain.height(s.x, s.z), g.roof ? G.house.floorAt(s.x, s.y + 0.8, s.z) : -9);
    if (d < 1.3) { s.go.shift(); if (!s.go.length) { this.remove(s); G.mission.boarded(s); return false; } } return true;
  }
  holdFast(s, dt, H) { // squad in the house: pick a target, shoot now and then, fall if the floor goes
    const G = this.G, fl = Math.max(G.terrain.height(s.x, s.z), H.floorAt(s.x, s.y + 0.6, s.z)); if (s.y > fl + 0.05) { s.vy = (s.vy || 0) - 9.8 * dt; s.y = Math.max(fl, s.y + s.vy * dt); if (s.y === fl) { if (s.vy < -6) { s.hp -= 45; if (s.hp <= 0) { this.kill(s, 0, 1, 0, 'fall'); return; } } s.vy = 0; } }
    if (s.hurt) { s.st = 'hurt'; s.rounds = 0; s.v = 0; if ((s.mend = (s.mend || 0) + dt) > 26) { s.hurt = false; s.hp = 60; s.st = 'hold'; G.radio.say('man_up', { m: s.name }); } return; }
    if ((s.burst -= dt) <= 0) { s.burst = rand(1.6, 4.5); let best = null, bd = 60; for (const o of this.list) if (o.side === 0 && !G.air.hidden(o.x, o.z)) { const d = Math.hypot(o.x - s.x, o.z - s.z) + rand(14); if (d < bd) { bd = d; best = o; } } s.target = best; if (best) { s.rounds = 3; s.gap = 0; if (Math.random() < (s.skill || 0.05) && bd < 44 && !G.structures.blocked(s.x, s.y + 1.5, s.z, best.x, best.y + 1, best.z, H)) this.kill(best, rsym(1), 1, rsym(1), 'squad'); } }
    const t = s.target; if (t && !t.dead) { const dy = ((Math.atan2(t.x - s.x, t.z - s.z) - s.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; s.yaw += dy * Math.min(1, dt * 5); this.shoot(s, dt, t.x, t.y + 1, t.z); } else s.rounds = 0;
  }
  shoot(s, dt, tx, ty, tz) {
    if (!(s.rounds > 0) || (s.gap -= dt) > 0) return; s.gap = 0.09; s.rounds--; const G = this.G; if (s.side !== 1 && G.helo.hot && ((s.slot || 0) & 1)) { tx = G.helo.x + rsym(3); ty = G.helo.y + rand(1, 4); tz = G.helo.z + rsym(4); } const h = s.y + 1.45 - s.pose * 0.4, mx = s.x + Math.sin(s.yaw) * 1.1, mz = s.z + Math.cos(s.yaw) * 1.1, x = tx - mx, y = ty - h, z = tz - mz, l = Math.hypot(x, y, z), sp = 190;
    G.fx.sprite(mx, h, mz, 0.5, 5, 3.4, 1.5, 1); if (s.rounds & 1) { const p = G.fx.emit(mx, h, mz, x / l * sp, y / l * sp, z / l * sp, { life: l / sp, size: 0.07, r: s.side ? 5 : 3, g: s.side ? 1.6 : 4, b: 1, add: 1, drag: 0, stretch: 0.014, heat: 1.3, glow: 1, wind: 0 }); p.life = p.max = l / sp; }
  }
}
