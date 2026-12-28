import { rand, rsym, clamp } from '../engine/util.js';

// What a blast does to the men it doesn't kill. The shock reaches each man when the wave does, throws or drops him,
// and adds to his fear. Frightened men stop being attackers: they reel, cower, throw the gun down and run,
// crawl away hurt, or go back for someone who is.
export const PANIC = new Set(['down', 'reel', 'cower', 'flee', 'crawl', 'help', 'burn']);
export const beaten = (s) => s.st === 'flee' || s.st === 'crawl' || s.st === 'help' || s.st === 'burn';

const turn = (s, yaw, k) => { const d = ((yaw - s.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; s.yaw += d * k; };
const free = (s) => s.side === 0 && !s.dead && !s.perch && s.st !== 'rope';

export class Panic {
  constructor(G) { this.G = G; }
  // k: 0 at the edge of the shock .. 1 at the centre. hurt: took real damage.
  shock(s, x, z, d, k, id, hurt) { if (s.shock && s.shock.k > k) return; s.shock = { x, z, k, id, hurt, t: d / 115 }; }
  drop(s) { if (s.unarmed) return; s.unarmed = true; s.rocket = s.sam = s.rush = false; s.rounds = 0; this.G.debris.bit(s.x, s.y + 1.1, s.z, 0.32, [34, 34, 34], rsym(2), rand(1, 3), rsym(2), 0.3); }
  land(s, q) {
    const G = this.G, big = q.id === 'g105', dx = s.x - q.x, dz = s.z - q.z, l = Math.hypot(dx, dz) + 0.1; s.fear = (s.fear || 0) + (big ? 0.45 + q.k : 0.14 + q.k * 0.45); s.from = { x: q.x, z: q.z }; s.rounds = 0;
    if (q.hurt) G.fx.blood(s.x, s.y + 1, s.z, dx / l * 3, 1, dz / l * 3, 0.5);
    if (s.st === 'crawl' || s.st === 'burn') return; if (s.st === 'help') { s.mate = null; this.set(s, 'flee'); return; }
    if (q.k > (big ? 0.36 : 0.5)) { // off his feet
      const f = (big ? 11 : 6) * q.k; s.kx = dx / l * f; s.kz = dz / l * f; s.vy = (big ? 7.5 : 3.8) * q.k; s.hop = 0.01; s.lame = q.hurt && Math.random() < 0.75; this.set(s, 'down', rand(1.6, 3.6)); if (big && q.k > 0.5 && !s.lame && Math.random() < 0.3) s.lit = true; if (Math.random() < 0.6) this.drop(s);
    } else if (big || q.k > 0.25 || Math.random() < 0.6) this.decide(s);
  }
  set(s, st, t = 0) {
    s.st = st; s.t = t || (st === 'flee' ? rand(6, 11) : st === 'cower' ? rand(4, 9) : st === 'reel' ? rand(1.8, 3.6) : st === 'crawl' ? rand(11, 20) : st === 'burn' ? rand(2.2, 3.4) : 1); s.arms = st === 'cower' ? 1 : st === 'reel' ? 2 : st === 'flee' || st === 'burn' ? 3 : 0;
    if (st === 'flee') { if (s.fear > 0.9 || Math.random() < 0.4) this.drop(s); s.wob = rand(6); this.G.bus.emit('panic', { st, x: s.x, z: s.z }); } if (st === 'crawl') { this.drop(s); s.drip = 0; this.G.bus.emit('panic', { st, x: s.x, z: s.z }); }
  }
  decide(s) { // the pieces he is left with, once he can think again
    if (s.lit) { s.lit = false; this.drop(s); this.set(s, 'burn'); return; } if (s.lame) { s.lame = false; this.set(s, 'crawl'); return; }
    const f = s.fear || 0, r = Math.random(); if (f > 0.85) this.set(s, r < 0.6 ? 'flee' : r < 0.8 ? 'cower' : 'reel'); else if (f > 0.4) this.set(s, r < 0.28 ? 'flee' : r < 0.6 ? 'cower' : r < 0.85 ? 'reel' : 'cower'); else { s.st = 'dive'; s.t = rand(1.2, 3); s.arms = 0; }
  }
  // Seeing men next to you torn apart is its own shock.
  witness(x, z, n) { for (const s of this.G.soldiers.list) if (free(s) && !s.shock) { const d = Math.hypot(s.x - x, s.z - z); if (d < 34) { s.fear = (s.fear || 0) + 0.1 * n * (1 - d / 34); s.from ||= { x, z }; if (s.fear > 0.8 && !PANIC.has(s.st)) { s.from = { x, z }; this.decide(s); } } } }
  move(s, dt, yaw, want, k = 6) {
    const N = this.G.nav; turn(s, yaw, Math.min(1, dt * k)); s.v += clamp(want - s.v, -dt * 9, dt * 8); const f = s.v * dt, nx = s.x + Math.sin(s.yaw) * f, nz = s.z + Math.cos(s.yaw) * f;
    if (!N.blocked(nx, nz) || N.blocked(s.x, s.z)) { s.x = nx; s.z = nz; } else if (!N.blocked(nx, s.z)) s.x = nx; else if (!N.blocked(s.x, nz)) s.z = nz; else s.side1 = 1.4; s.y = this.G.terrain.height(s.x, s.z) + (s.hop || 0);
  }
  // Away from what hit him, and away from the men he came to kill.
  away(s) { const G = this.G, H = G.house, f = s.from || H; let ax = s.x - f.x, az = s.z - f.z; const l = Math.hypot(ax, az) || 1, hx = s.x - H.x, hz = s.z - H.z, m = Math.hypot(hx, hz) || 1; ax = ax / l + hx / m * 1.1 + s.x / 90; az = az / l + hz / m * 1.1 + s.z / 90; if (s.side1 > 0) { s.side1 -= 1 / 60; return Math.atan2(-az, ax); } return Math.atan2(ax, az); }
  gone(s) { this.G.soldiers.remove(s); s.dead = true; this.G.bus.emit('ran', s); }

  update(s, dt) { // true: this man is not fighting right now
    const G = this.G; if (s.shock && (s.shock.t -= dt) <= 0) { const q = s.shock; s.shock = null; if (free(s)) this.land(s, q); } s.fear = Math.max(0, (s.fear || 0) - dt * 0.035); if (!PANIC.has(s.st)) { s.arms = 0; return false; }
    const H = G.house, edge = Math.hypot(s.x, s.z) > 112;
    if (s.st === 'down') {
      if (s.hop > 0) { s.vy -= 16 * dt; s.hop = Math.max(0, s.hop + s.vy * dt); } const e = Math.exp(-dt * (s.hop > 0 ? 0.5 : 4)); s.kx *= e; s.kz *= e; const nx = s.x + s.kx * dt, nz = s.z + s.kz * dt; if (!G.nav.blocked(nx, nz)) { s.x = nx; s.z = nz; } s.v = 0; s.y = G.terrain.height(s.x, s.z) + s.hop; if (s.t <= 0 && !s.hop) this.decide(s); return true;
    }
    if (s.st === 'reel') { s.yaw += Math.sin(s.t * 5 + s.off * 9) * dt * 2.6; this.move(s, dt, s.yaw, 0.9 + Math.sin(s.t * 4) * 0.5, 0); if (s.t <= 0) { s.lame = false; if (s.fear > 0.5) this.set(s, Math.random() < 0.65 ? 'flee' : 'cower'); else this.rally(s); } return true; }
    if (s.st === 'cower') { s.v = Math.max(0, s.v - dt * 9); s.y = G.terrain.height(s.x, s.z); if (s.t <= 0) { if (s.fear > 0.6 || s.unarmed) this.set(s, 'flee'); else this.rally(s); } return true; }
    if (s.st === 'flee') { this.move(s, dt, this.away(s) + Math.sin(s.t * 1.7 + s.wob) * 0.4, s.sp * 1.4); if (edge) this.gone(s); else if (s.t <= 0) { if (s.unarmed) s.t = 5; else if (s.fear < 0.5) this.rally(s); else s.t = 3; } return true; }
    if (s.st === 'burn') { s.yaw += rsym(9) * dt; this.move(s, dt, s.yaw, 5, 0); if ((s.gap -= dt) <= 0 || !s.gap) { s.gap = 0.07; G.fx.emit(s.x + rsym(0.25), s.y + rand(0.5, 1.7), s.z + rsym(0.25), rsym(0.6), rand(1.5, 3), rsym(0.6), { life: 0.5, size: 0.55, grow: 0.3, r: 3.4, g: 1.3, b: 0.3, a: 0.85, add: 1, heat: 1.6, drag: 0.6 }); } if (s.t <= 0) G.soldiers.kill(s, 0, 0.3, 0, 'player'); return true; }
    if (s.st === 'crawl') {
      const h = s.helper; if (h && (h.dead || h.st !== 'help')) s.helper = null; const dragged = s.helper && Math.hypot(h.x - s.x, h.z - s.z) < 2.2; this.move(s, dt, this.away(s), dragged ? 1.25 : 0.42 * (0.6 + 0.4 * Math.sin(s.t * 3)), 2); if ((s.drip -= dt) <= 0) { s.drip = dragged ? 0.4 : 0.9; if (G.settings.gore) G.terrain.stain(s.x + rsym(0.15), s.z + rsym(0.15), rand(0.3, 0.45)); }
      if (!s.helper && (s.call = (s.call || 0.6) - dt) <= 0) { s.call = 1.2; for (const o of G.soldiers.list) if (o !== s && free(o) && !o.shock && (o.st === 'run' || o.st === 'dive' || o.st === 'cower' || o.st === 'reel') && Math.hypot(o.x - s.x, o.z - s.z) < 20 && Math.random() < 0.3) { s.helper = o; o.mate = s; this.set(o, 'help', 16); this.G.bus.emit('panic', { st: 'help', x: s.x, z: s.z }); break; } }
      if (edge) this.gone(s); else if (s.t <= 0 && !dragged) G.soldiers.kill(s, 0, 0.1, 0, 'player'); return true;
    }
    const m = s.mate; if (!m || m.dead || s.t <= 0) { s.v = Math.max(0, s.v - dt * 6); if (m && m.dead && !s.grief) { s.grief = 1; s.t = Math.min(s.t, rand(1, 2)); } if (s.t <= 0 || !m) { s.mate = null; s.fear = 1; this.set(s, 'flee'); } return true; } // too late
    const dx = m.x - s.x, dz = m.z - s.z, d = Math.hypot(dx, dz); if (d > 1.7) this.move(s, dt, Math.atan2(dx, dz), Math.min(s.sp * 1.2, 0.6 + d * 1.2)); else { this.move(s, dt, this.away(m), 1.2); if (edge) this.gone(s); } return true;
  }
  rally(s) { s.st = 'run'; s.t = rand(0.5, 1.5); s.hunch = 1; s.arms = 0; if (s.unarmed) this.set(s, 'flee'); }
}
