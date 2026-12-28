import { SIDE } from './soldiers.js';
import { Escort } from './escort.js';
import { rand, rsym, pick } from '../engine/util.js';

// In: walk to the building and get them out. Then run everybody to the helicopter.
export class Rescue extends Escort {
  start() { super.start(); this.b = this.G.structures.list[this.plan.house]; this.b.sacred = true; this.saved = 0; this.free = []; this.G.radio.say('host_brief', { delay: 9 }); }
  get status() { return this.board ? 'BOARDING' : this.waiting ? 'WAITING FOR THE HELICOPTER' : null; }
  pins(out) { if (!this.free.length && this.b.count) out.push({ x: this.b.x, y: this.b.h + 1.5, z: this.b.z, text: 'HOSTAGES INSIDE', cls: 'safe' }); if (this.waiting || this.last) out.push({ x: this.G.map.lz[0], y: 0.5, z: this.G.map.lz[1], text: 'LANDING ZONE', cls: 'safe' }); }
  arrive() {
    const G = this.G, M = this.M, s = this.stop; if (s.hostages && !this.free.length) { const p = this.spots(s); for (let i = 0; i < 3; i++) { const c = G.soldiers.spawn(SIDE.CIVILIAN, p[i].x + rsym(0.6), p[i].z + rsym(0.6), { hostage: true, id: true, hp: 80 }); if (c) this.free.push(c); } this.b.sacred = false; G.radio.say('host_got'); this.st = 'hold'; this.t = 0; this.trigger(this.i); return; }
    if (this.last) { this.st = 'hold'; this.t = 0; this.waiting = true; this.trigger(this.i); if (G.helo.st === 'off') G.helo.call(); return; } super.arrive(); if (M.live && this.i === this.plan.stops.length - 2) { G.helo.call(); G.radio.say('final'); }
  }
  update(dt) {
    const G = this.G, M = this.M; if (this.free.length && this.free.every((c) => c.dead)) return M.finish(false, 'lose_host');
    if (this.waiting && !this.board && G.helo.st === 'landed') { this.board = true; const [x, z] = G.map.lz; let i = 0; G.radio.say('landed'); for (const s of G.soldiers.list) if (s.side === SIDE.FRIEND || s.hostage) { s.hurt = false; s.follow = null; s.go = [{ wait: 0.3 + i++ * 0.7 }, { x: x + rsym(1.5), z: z + rsym(1.5) }]; } }
    if (this.board) { this.t += dt; if (!G.soldiers.list.some((s) => s.go) && !this.gone) { this.gone = true; if (!this.saved) return M.finish(false, 'lose_host'); G.helo.leave(); } if (this.gone && G.helo.t > 3) M.finish(true, 'win_host'); return; } super.update(dt);
    if (this.waiting) { this.st = 'hold'; this.t = Math.min(this.t, 1); }
  }
  boarded(s) { if (s.hostage) this.saved++; }
}

// Three trucks on a road. They stop short of anything parked across it and wait for you to clear it.
export class Convoy extends Escort {
  start() {
    const G = this.G, P = this.plan; this.i = 1; this.st = 'move'; this.t = 0; this.due = []; this.pin = this.pinned = 0; this.trucks = [0, -12, -24].map((d, k) => { const v = G.vehicles.spawn('truck', P.road, { friend: true, d: d + 26, load: 0, hp: 620, max: 620, cruise: 0, off: 0 }); v.crew2 = [[0], [1, 2], [3]][k]; return v; });
    this.blocks = P.blocks.map((d) => G.vehicles.spawn('truck', P.road, { d, st: 'parked', load: 0, off: 0, block: true, hp: 620 })); const at = (d) => { const o = { path: P.road, d, off: 0 }; G.vehicles.along(o); return o; }; this.ds = P.blocks; P.stops = [{ x: P.road[0][0], z: P.road[0][1], name: 'START' }, ...P.blocks.map((d) => ({ ...at(d), name: 'ROADBLOCK' })), { x: P.road.at(-1)[0], z: P.road.at(-1)[1], name: 'WAY OUT' }]; P.waves = P.gen(P.stops);
    this.anchor.R = 5; this.place(); G.nav.rebuild(); G.nav.dirty = false; this.flooded = { x: this.anchor.x, z: this.anchor.z }; this.trigger(0);
  }
  get live() { return this.trucks.filter((v) => !v.dead); }
  get crew() { return this.trucks.reduce((n, v) => n + (v.dead ? 0 : v.crew2.length), 0); }
  men() { return this.live; }
  names(k) { return this.trucks.some((v) => v.crew2.includes(k) && !v.dead) ? 0 : 2; }
  get status() { return this.st === 'hold' ? (this.blocks[this.i - 1]?.dead ? 'STOPPED, CHECKING FOR MINES' : 'STOPPED, CLEAR THE ROADBLOCK') : this.pin > 0 ? 'STOPPED, UNDER FIRE' : 'MOVING'; }
  pins(out) { const b = this.blocks[this.i - 1]; if (b && !b.dead) out.push({ x: b.x, y: 4, z: b.z, text: 'ROADBLOCK', cls: 'hot' }); }
  place() { const A = this.anchor, L = this.live; if (!L.length) return; A.x = L.reduce((n, v) => n + v.x, 0) / L.length; A.z = L.reduce((n, v) => n + v.z, 0) / L.length; A.y = this.G.terrain.height(A.x, A.z); }
  update(dt) {
    const G = this.G, M = this.M, L = this.live; this.t += dt; if (L.length < 2) return M.finish(false, 'lose_convoy'); this.place(); const A = this.anchor; if (Math.hypot(A.x - this.flooded.x, A.z - this.flooded.z) > 8) { this.flooded = { x: A.x, z: A.z }; G.nav.moved = true; }
    M.integrity = this.trucks.reduce((n, v) => n + (v.dead ? 0 : v.hp / v.max), 0) / 3 * 100; for (let i = this.due.length - 1; i >= 0; i--) if ((this.due[i].t -= dt) <= 0) this.release(this.due.splice(i, 1)[0]);
    const lead = L[0], d = this.ds[this.i - 1], b = this.blocks[this.i - 1]; if (d !== undefined) { if (this.st === 'move' && lead.d > d - 27) { this.st = 'hold'; this.t = 0; if (!b.dead) G.radio.say('road_block'); this.trigger(this.i); } else if (this.st === 'hold' && b.dead && this.t > 20 && (this.t > 44 || (this.threat() <= 1 && !this.due.length))) { this.st = 'move'; this.i++; G.radio.say('road_clear'); this.trigger(this.i - 0.5); } }
    this.pin = Math.max(0, this.pin - dt); if (this.st === 'move' && this.pin <= 0 && this.threat(24) > 3 && (this.pinned = (this.pinned || 0) - dt) <= 0) { this.pin = 6; this.pinned = 22; G.radio.say('pinned'); }
    for (const v of L) { v.cruise = this.st === 'move' && this.pin <= 0 ? this.plan.speed : 0; v.hp = Math.min(v.max, v.hp + dt * 1.2); for (const o of G.vehicles.list) if (o.dead && o.body && v.sp > 0.5 && Math.hypot(o.x - v.x, o.z - v.z) < 6) { const m = o.body.mass(), s = Math.sign((o.x - v.x) * Math.cos(v.yaw) - (o.z - v.z) * Math.sin(v.yaw)) || 1; o.body.applyImpulse({ x: Math.cos(v.yaw) * s * m * dt * 26, y: m * dt * 5, z: -Math.sin(v.yaw) * s * m * dt * 26 }, true); } }
    if (lead.end) M.finish(true, 'win_convoy');
  }
  hit(src, power) {
    const G = this.G, L = this.live; if (!L.length) return; const v = L.reduce((a, b) => (Math.hypot(a.x - src.x, a.z - src.z) < Math.hypot(b.x - src.x, b.z - src.z) ? a : b)); this.hurt(v, rand(3, 9) * power * 2.4 * this.M.tier.hurt); G.fx.emit(v.x + rsym(1), v.y + rand(1, 2.4), v.z + rsym(2), rsym(3), rand(1, 4), rsym(3), { life: 0.3, size: 0.12, grow: 0, r: 6, g: 4, b: 1.6, add: 1, up: -9, heat: 1.4, stretch: 0.04 });
  }
  hurt(v, d) { if (v.dead) return; v.hp -= d; if (v.hp <= 0) this.G.vehicles.destroy(v, v.x + rsym(1), v.y, v.z + rsym(1), { id: 'g40', push: 8 }, 0.4); }
  target() { return pick(this.live.length ? this.live : [this.anchor]); }
  man() {}
}
