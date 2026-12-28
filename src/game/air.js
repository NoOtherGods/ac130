import { CFG } from '../config.js';
import { SIDE } from './soldiers.js';
import { rand, rsym, clamp } from '../engine/util.js';

// Things the enemy does about the aircraft: missiles, and smoke to hide under. And the flares you answer with.
const FLARES = 3, REFILL = 16, BURN = 3.2;
export class Air {
  constructor(G) { this.G = G; this.reset(); }
  reset() { this.missiles = []; this.smokes = []; this.burning = []; this.flares = FLARES; this.fill = 0; this.t = 14; this.hull = 100; this.hot = 0; this.beep = 0; this.pop = 0; }
  get warning() { return this.missiles.some((m) => !m.fooled); }
  get aiming() { return this.G.soldiers.list.some((s) => s.sam && s.st === 'aim'); }

  flare() { if (this.flares <= 0 || this.hot > BURN - 0.6) return; this.flares--; this.hot = BURN; const p = this.G.plane, k = this.G.view.camera; for (let i = 0; i < 10; i++) { const s = i & 1 ? 1 : -1; this.burning.push({ x: p.pos.x, y: p.pos.y - 9, z: p.pos.z, s, t: -i * 0.09, vx: 0, vy: 0, vz: 0, k }); } this.G.audio.play('e25', { gain: 0.5, rate: 1.6 }); this.G.audio.play('servo', { gain: 0.8, rate: 0.7 }); this.G.bus.emit('flare'); }
  // Somewhere with a clear view of the sky, not on top of the squad.
  team() {
    const G = this.G, H = G.house; for (let i = 0; i < 30; i++) { const a = rand(6.28), r = rand(42, 85), x = H.x + Math.cos(a) * r, z = H.z + Math.sin(a) * r; if (Math.hypot(x, z) > 100 || G.nav.blocked(x, z) || G.structures.list.some((b) => Math.hypot(x - b.x, z - b.z) < b.R + 2)) continue; const s = G.soldiers.spawn(SIDE.ENEMY, x, z, { rocket: true, sam: true, st: 'aim', t: 6.5, id: true }); if (s) { G.radio.say('sam_seen', { delay: 0.3 }); return s; } } return null;
  }
  launch(s) { const G = this.G; this.missiles.push({ x: s.x, y: s.y + 1.9, z: s.z, v: 26, t: 0, vx: rsym(6), vy: 26, vz: rsym(6) }); G.audio.world('e40', s, G, { gain: 0.8, rate: 1.5 }); G.fx.dust(s.x, s.y + 0.6, s.z, 2, 7, 0.6); G.radio.say('sam_up'); s.sam = false; s.st = 'run'; s.t = 1; }
  smoke(x, z) { if (this.smokes.length > 2) return false; this.smokes.push({ x, z, r: 7.5, t: 13, e: 0 }); this.pop = 9; this.G.radio.say('smoke_up', { delay: 1 }); return true; }
  hidden(x, z) { for (const s of this.smokes) if (s.t < 12 && Math.hypot(s.x - x, s.z - z) < s.r) return true; return false; }
  blast(x, z, r) { for (const s of this.smokes) if (Math.hypot(s.x - x, s.z - z) < r * 0.7) s.t = Math.min(s.t, 0.5); } // a big one blows it away

  hit() {
    const G = this.G, W = G.weapons, M = G.mission; this.hull = Math.max(0, this.hull - 34); G.plane.jolt(2.6); G.plane.shake(1); G.view.flash = 1.6; G.audio.play('e105', { gain: 1, rate: 1.3 }); G.audio.play('clunk', { gain: 1, delay: 0.4 }); for (const id of W.ids) { const s = W.state[id]; s.reload = Math.max(s.reload, id === W.cur ? 5 : 2.5); } G.radio.say('plane_hit'); if (this.hull <= 0) M.finish(false, 'lose_plane');
  }
  update(dt) {
    const G = this.G, M = G.mission, P = G.plane.pos, T = M.tier; this.hot -= dt; this.pop -= dt; if (this.flares < FLARES && (this.fill += dt) > REFILL) { this.fill = 0; this.flares++; }
    if (M.live && T?.sam && !G.replay?.on && (this.t -= dt) <= 0) { this.t = this.team() ? T.sam * rand(0.75, 1.25) : 4; }
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i]; m.t += dt; const far = Math.hypot(P.x - m.x, P.y - m.y, P.z - m.z); if (!m.fooled && this.hot > 0 && far < 250) { m.fooled = { x: P.x + rsym(60), y: P.y - 70, z: P.z + rsym(60) }; if (M.live) G.radio.say('sam_miss', { delay: 0.7 }); }
      const o = m.fooled || P, dx = o.x - m.x, dy = o.y - m.y, dz = o.z - m.z, d = Math.hypot(dx, dy, dz) || 1; m.v = Math.min(88, m.v + 40 * dt); const k = Math.min(1, dt * (m.t < 0.6 ? 0.8 : 3.2)); m.vx += (dx / d * m.v - m.vx) * k; m.vy += (dy / d * m.v - m.vy) * k; m.vz += (dz / d * m.v - m.vz) * k; m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
      G.fx.sprite(m.x, m.y, m.z, 1.1, 9, 6, 3, 1, 0, 0, 0, 0, 1.9); if ((m.e = (m.e || 0) - dt) <= 0 && far > 30) { m.e = 0.035 / G.fx.mul; G.fx.emit(m.x, m.y, m.z, rsym(0.5), rsym(0.5), rsym(0.5), { life: 2.6, size: 0.6, grow: 1.5, r: 0.62, g: 0.61, b: 0.58, a: 0.5, heat: 0.62 }); }
      if (d < 7 || m.t > 9) { this.missiles.splice(i, 1); if (!m.fooled && d < 7) { if (M.live) this.hit(); } else G.audio.play('e40', { gain: 0.5, cut: 900 }); }
    }
    if (this.warning && (this.beep -= dt) <= 0) { this.beep = 0.34; G.audio.play('beep', { gain: 0.9, rate: 1.35, dur: 0.12 }); } else if (!this.warning && M.live && this.aiming && (this.beep -= dt) <= 0) { this.beep = 0.8; G.audio.play('beep', { gain: 0.5, dur: 0.1 }); }
    if (this.burning.length) { const e = G.view.camera.matrixWorld.elements; for (let i = this.burning.length - 1; i >= 0; i--) { const f = this.burning[i]; f.t += dt; if (f.t < 0) continue; if (!f.on) { f.on = 1; f.x = P.x - e[8] * 26 + e[0] * f.s * 2 - e[4] * 7; f.y = P.y - e[9] * 26 + e[1] * f.s * 2 - e[5] * 7; f.z = P.z - e[10] * 26 + e[2] * f.s * 2 - e[6] * 7; const v = rand(7, 11); f.vx = e[0] * f.s * v; f.vy = 4 + e[1] * f.s * v; f.vz = e[2] * f.s * v; } f.vy -= 7 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; if (f.t > BURN) { this.burning.splice(i, 1); continue; } G.fx.sprite(f.x, f.y, f.z, 0.5 * (1 - f.t / BURN * 0.5), 9, 7.5, 5, 1, 0, 0, 0, 0, 2); if (Math.random() < 0.25) G.fx.emit(f.x, f.y, f.z, 0, 0, 0, { life: 0.8, size: 0.16, grow: 0.4, r: 0.6, g: 0.6, b: 0.6, a: 0.25, heat: 0.7 }); } }
    for (let i = this.smokes.length - 1; i >= 0; i--) { const s = this.smokes[i]; if ((s.t -= dt) <= 0) { this.smokes.splice(i, 1); continue; } if (s.t > 2.5 && (s.e -= dt) <= 0) { s.e = 0.09 / G.fx.mul; const a = rand(6.28), r = s.r * Math.sqrt(Math.random()) * clamp((13 - s.t) / 1.6, 0.15, 1); const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r; G.fx.emit(x, G.terrain.height(x, z) + 0.6, z, rsym(0.6), rand(0.2, 0.7), rsym(0.6), { life: rand(3, 4.6), size: 1.6, grow: rand(0.9, 1.4), r: 0.62, g: 0.63, b: 0.62, a: 0.62, drag: 1, heat: 0.42, wind: 0.35 }); } }
  }
}

// "Danger close, do it anyway." A group rushes the squad, the squad gets its head down, and the mark is where they want it.
export class Calls {
  constructor(G) { this.G = G; this.reset(); }
  reset() { this.t = 26; this.on = null; }
  update(dt) {
    const G = this.G, M = G.mission, T = M.tier; if (!M.live || !T?.close) { this.on = null; return; } const c = this.on, H = G.house;
    if (!c) { if ((this.t -= dt) > 0 || M.phase !== 'hold') return; this.t = 5; for (let i = 0; i < 30; i++) { const a = rand(6.28), r = 38, x = H.x + Math.cos(a) * r, z = H.z + Math.sin(a) * r; if (Math.hypot(x, z) > 104 || G.nav.blocked(x, z)) continue; const men = []; for (let k = 0; k < 5; k++) { const s = G.soldiers.spawn(SIDE.ENEMY, x + rsym(4), z + rsym(4), { hold: 13, sp: rand(3.4, 4), id: true, rush: true }); if (s) men.push(s); } if (men.length < 3) { men.forEach((s) => G.soldiers.remove(s)); return; } this.on = { men, t: 17, x, z }; G.radio.say('call'); G.bus.emit('call'); return; } return; }
    c.t -= dt; const L = c.men.filter((s) => !s.dead && !s.unarmed && s.st !== 'crawl'); if (L.length) { c.x += (L.reduce((n, s) => n + s.x, 0) / L.length - c.x) * Math.min(1, dt * 4); c.z += (L.reduce((n, s) => n + s.z, 0) / L.length - c.z) * Math.min(1, dt * 4); }
    for (const s of G.soldiers.list) if (s.side === SIDE.FRIEND && !s.go) s.duck = Math.max(s.duck || 0, 0.3);
    if (L.length <= 1) { G.radio.say('call_good', { delay: 0.8 }); M.stats.calls++; if (!M.escort) M.integrity = Math.min(100, M.integrity + 8); this.end(T); } else if (c.t <= 0) { G.radio.say('call_bad'); this.end(T); }
  }
  end(T) { this.on = null; this.t = T.close * rand(0.8, 1.25); }
  get brace() { return this.on ? 0.3 : 1; } // heads down, they come through your own shells far better
}
