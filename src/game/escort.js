import { SIDE } from './soldiers.js';
import { beaten } from './panic.js';
import { rand, rsym, clamp, pick } from '../engine/util.js';

// Stands in for the house while the squad is on the move: everything that aims at, drives to or measures from
// "the house" follows this point instead.
class Anchor {
  constructor() { this.x = this.z = this.y = 0; this.R = 3; this.h = 1.9; this.hx = this.hz = 0; this.cos = 1; this.sin = 0; this.count = this.total = 1; this.tough = 1; this.squad = true; }
  lx(x) { return x - this.x; }
  lz(x, z) { return z - this.z; }
  toWorld(x, y, z) { return { x: this.x + x, y: this.y + y, z: this.z + z }; }
  floorAt() { return -1; }
}
const out = { x: 0, z: 0 };

// The squad runs from stop to stop by itself, waits for the way to clear, and gets ambushed as it goes.
export class Escort {
  constructor(M, plan) { this.M = M; this.G = M.G; this.plan = plan; this.anchor = new Anchor(); }
  get stop() { return this.plan.stops[this.i]; }
  get last() { return this.i === this.plan.stops.length - 1; }
  men() { return this.G.soldiers.list.filter((s) => s.side === SIDE.FRIEND); }

  start() {
    const G = this.G, A = this.anchor, s = this.plan.stops[0]; this.i = 0; this.st = 'hold'; this.t = 0; this.due = []; this.pin = 0; this.pinned = 0; A.x = s.x; A.z = s.z; G.nav.rebuild(); G.nav.dirty = false; this.flooded = { x: A.x, z: A.z };
    this.spots(s).forEach((p, i) => G.soldiers.spawn(SIDE.FRIEND, p.x, p.z, { yaw: rand(6.28), stance: i & 1, blink: i * 0.21, build: 1, post: i, speed: 1, spot: p, skill: 0.16, calm: 9 })); this.trigger(0);
  }
  // Four places in a row along the wall at a stop, nudged off anything solid.
  spots(s) { const G = this.G, L = []; for (let k = 0; k < 4; k++) { const d = (k - 1.5) * 2.4; let x = s.x + Math.cos(s.a) * d, z = s.z + Math.sin(s.a) * d; for (let n = 0; n < 40 && G.nav.blocked(x, z); n++) { const r = 1 + n * 0.12, a = n * 2.4; x = s.x + Math.cos(s.a) * d + Math.cos(a) * r; z = s.z + Math.sin(s.a) * d + Math.sin(a) * r; } L.push({ x, z }); } return L; }
  trigger(when) { for (const w of this.plan.waves) if (w.when === when) this.due.push({ ...w }); }
  release(w) {
    const G = this.G, Q = this.M.queue, b = w.b !== undefined && G.structures.list[w.b]; this.M.wave++;
    if (w.foot) Q.push({ kind: 'foot', p: b ? [b.x, b.z] : w.from, j: b ? 3 : 12, n: w.foot, t: 0, rocket: w.rocket || 0 }); for (const k of ['truck', 'tech', 'apc']) if (w[k]) Q.push({ kind: k, p: G.map.drive[w.road], n: w[k], t: 0 });
    if (w.chop) Q.push({ kind: 'chop', p: w.at, n: 1, t: 0 }); if (w.garr) Q.push({ kind: 'garr', men: w.garr, n: 1, t: 0 }); if (w.say) G.radio.say(w.say, { delay: w.b !== undefined ? 0.6 : 1.5 });
  }
  threat(r = 52) { const A = this.anchor, G = this.G; let n = 0; for (const s of G.soldiers.list) if (s.side === 0 && !beaten(s) && Math.hypot(s.x - A.x, s.z - A.z) < r) n++; for (const v of G.vehicles.list) if (!v.dead && v.kind !== 'truck' && Math.hypot(v.x - A.x, v.z - A.z) < r + 14) n += 3; return n + G.choppers.alive() * 2; }

  update(dt) {
    const G = this.G, M = this.M, A = this.anchor, L = this.men(); this.t += dt; if (!L.length) return;
    let x = 0, z = 0; for (const s of L) { x += s.x; z += s.z; s.calm = (s.calm || 0) + dt; if (s.calm > 5) s.hp = Math.min(100, s.hp + dt * (s.moving ? 0.6 : 2.4)); } x /= L.length; z /= L.length; const e = Math.min(1, dt * 3); A.x += (x - A.x) * e; A.z += (z - A.z) * e; A.y = G.terrain.height(A.x, A.z);
    if (Math.hypot(A.x - this.flooded.x, A.z - this.flooded.z) > 6) { this.flooded = { x: A.x, z: A.z }; G.nav.moved = true; }
    M.integrity = L.reduce((n, s) => n + Math.max(0, s.hp), 0) / 4;
    for (let i = this.due.length - 1; i >= 0; i--) if ((this.due[i].t -= dt) <= 0) this.release(this.due.splice(i, 1)[0]);
    if (this.st === 'hold') { const w = this.stop.min, n = this.threat(); if (this.t > w && ((n <= 1 && !this.due.length) || this.t > w + 24)) this.go(L); }
    else {
      // caught in the open: stop and shoot back, but never for long
      const close = this.threat(20); this.pin = Math.max(0, this.pin - dt); if (close > 2 && this.pin <= 0 && this.pinned < 2 && !this.last) { this.pin = 5; this.pinned++; G.radio.say('pinned'); } if (this.pin > 0 && close === 0) this.pin = 0;
      if (L.every((s) => !s.moving)) this.arrive();
    }
  }
  go(L) {
    this.i++; this.st = 'move'; this.t = 0; this.pin = this.pinned = 0; const s = this.stop, G = this.G; G.nav.setRoute({ x: s.x, z: s.z, R: 0 }); const P = this.spots(s); L.sort((a, b) => a.post - b.post).forEach((m, k) => { m.spot = P[k]; m.moving = true; m.delay = (k >> 1) * 1.5 + (k & 1) * 0.35; m.stuckT = 0; }); G.radio.say('move'); this.trigger(this.i - 0.5);
  }
  arrive() { const M = this.M, G = this.G; this.st = 'hold'; this.t = 0; if (this.last) return M.finish(true, 'win_farm'); if (this.stop.say) G.radio.say(this.stop.say); this.trigger(this.i); }

  // One man's legs and eyes. Called from Soldiers.update.
  man(s, dt, H) {
    const G = this.G, S = G.soldiers; if (!s.moving) { s.st = 'hold'; s.stance = s.post & 1 || s.calm < 3 ? 1 : 0; s.v += clamp(-s.v, -dt * 9, 0); this.walk(s, dt); return S.holdFast(s, dt, H); }
    if (s.delay > 0) { s.delay -= dt; return S.holdFast(s, dt, H); }
    if (this.pin > 0) { s.st = 'hold'; s.stance = 1; s.v += clamp(-s.v, -dt * 9, 0); this.walk(s, dt); return S.holdFast(s, dt, H); }
    const dx = s.spot.x - s.x, dz = s.spot.z - s.z, d = Math.hypot(dx, dz); s.st = 'run'; s.stance = 0; s.rounds = 0; let ax, az;
    if (d < 9 && !G.structures.blocked(s.x, s.y + 0.7, s.z, s.spot.x, s.y + 0.7, s.spot.z)) { ax = dx / d; az = dz / d; } else { G.nav.dir(s.x, s.z, out, G.nav.route.cost, G.nav.route.goal); ax = out.x; az = out.z; }
    for (const o of S.list) if (o !== s && o.side === 1) { const ex = s.x - o.x, ez = s.z - o.z, q = ex * ex + ez * ez; if (q < 4.5 && q > 0.001) { ax += ex * 0.5 / q; az += ez * 0.5 / q; } }
    const dy = ((Math.atan2(ax, az) - s.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; s.yaw += dy * Math.min(1, dt * 7); const want = Math.min(this.last ? 4.9 : 4.3, 1.1 + d * 1.4) * (1 - Math.min(0.6, Math.abs(dy) * 0.4)); s.v += clamp((s.duck > 0 ? 0.6 : want) - s.v, -dt * 7, dt * 5); s.dist = 99; this.walk(s, dt);
    s.stuckT += dt; if (d < 0.7 || (s.stuckT > 45 && d < 14)) s.moving = false;
  }
  walk(s, dt) {
    const N = this.G.nav; if (s.v > 0.05) { const f = s.v * dt, nx = s.x + Math.sin(s.yaw) * f, nz = s.z + Math.cos(s.yaw) * f; if (!N.blocked(nx, nz) || N.blocked(s.x, s.z)) { s.x = nx; s.z = nz; } else if (!N.blocked(nx, s.z)) s.x = nx; else if (!N.blocked(s.x, nz)) s.z = nz; else s.yaw += dt * 6; } s.y = this.G.terrain.height(s.x, s.z);
  }
  // Rounds aimed at the squad find the nearest man, unless there is a wall in the way.
  hit(src, power) {
    const G = this.G, L = this.men(); if (!L.length) return; let f = L[0], b = 1e9; for (const s of L) { const d = Math.hypot(s.x - src.x, s.z - src.z) * rand(0.6, 1.5); if (d < b) { b = d; f = s; } } const wall = G.structures.blocked(src.x, (src.y || 0) + 1.5, src.z, f.x, f.y + 1.1, f.z);
    f.hp -= rand(3, 9) * power * (2.6 + 0.3 * this.i) * (wall ? 0.2 : 1) * (f.moving ? 1.1 : 0.8); f.calm = 0; if (Math.random() < 0.5) G.fx.emit(f.x + rsym(1.6), f.y + 0.2, f.z + rsym(1.6), rsym(0.6), rand(1.5, 3), rsym(0.6), { life: 0.6, size: 0.18, grow: 0.8, r: 0.45, g: 0.4, b: 0.33, a: 0.5, drag: 2, heat: 0.4 });
    if (f.hp <= 0) G.soldiers.kill(f, rsym(1.5), 0.5, rsym(1.5), 'enemy');
  }
  target() { const L = this.men(); return L.length ? pick(L) : this.anchor; }
}
