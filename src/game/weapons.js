import * as THREE from 'three';
import { CFG } from '../config.js';
import { rand, rsym, clamp } from '../engine/util.js';

const p = new THREE.Vector3(), t = new THREE.Vector3();

export class Weapons {
  constructor(G) {
    this.G = G; this.ids = ['g25', 'g40', 'g105']; this.cur = 'g40'; this.shells = []; this.held = false; this.reset();
  }
  reset() { this.mods = { reload: 1, blast: 1, mags: 0, burn: 0, air: 0 }; this.strikes = 0; this.runs = []; this.burns = []; this.held = false; this.state = {}; for (const id of this.ids) this.state[id] = { ammo: this.rounds(id), cool: 0, reload: 0 }; this.shells.length = 0; this.stats = { shots: 0 }; }
  select(id) { if (this.cur === id) return; this.cur = id; this.fresh = false; this.G.plane.zoom = this.G.plane.gunZoom[id]; this.G.bus.emit('gun', id); }
  press() { this.held = true; this.fresh = true; }
  release() { this.held = false; }
  reloadTime(id) { return CFG.guns[id].reload * this.mods.reload; }
  rounds(id) { const n = this.mods.mags; return id === 'g105' ? 1 + n : Math.round(CFG.guns[id].rounds * (1 + n * 0.5)); }
  tof(id = this.cur) { return this.G.plane.pos.distanceTo(this.G.plane.aim) / CFG.guns[id].speed; }

  fire(id) {
    const g = CFG.guns[id], s = this.state[id], pl = this.G.plane; s.ammo--; s.cool = g.rate; if (s.ammo <= 0) s.reload = this.reloadTime(id);
    pl.muzzle(p, id === 'g25' ? 3.5 : id === 'g40' ? -3 : 0.5); const a = rand(6.28), r = g.spread * Math.sqrt(Math.random()); t.set(pl.aim.x + Math.cos(a) * r, 0, pl.aim.z + Math.sin(a) * r); t.y = this.G.terrain.height(t.x, t.z);
    const L = p.distanceTo(t); this.shells.push({ id, g, x: p.x, y: p.y, z: p.z, dx: (t.x - p.x) / L, dy: (t.y - p.y) / L, dz: (t.z - p.z) / L, age: 0, want: { x: t.x, z: t.z } });
    pl.kick = Math.min(2.6, pl.kick + (id === 'g105' ? 2.4 : id === 'g40' ? 0.8 : 0.2)); pl.shake(id === 'g105' ? 0.75 : id === 'g40' ? 0.3 : 0.1); if (id === 'g105') this.G.view.flash = 1.2; else if (id === 'g40') this.G.view.flash = Math.max(this.G.view.flash, 0.35);
    this.G.view.muzzle = Math.max(this.G.view.muzzle, id === 'g105' ? 1 : id === 'g40' ? 0.6 : 0.3);
    this.stats.shots++; this.G.bus.emit('fire', { id, tof: L / g.speed, x: pl.aim.x, z: pl.aim.z });
  }

  strike() { // six heavy bombs walked across the aim point, side-on to the gunner
    if (!this.strikes || !this.G.mission.live) return; this.strikes--; const a = this.G.plane.aim, ang = this.G.plane.angle + Math.PI / 2 + rsym(0.2), c = Math.cos(ang), s = Math.sin(ang); this.runs.push({ t: 0, n: 0, x: a.x, z: a.z, c, s }); this.G.bus.emit('strike', { x: a.x, z: a.z });
  }
  support(dt) {
    const G = this.G; for (let i = this.runs.length - 1; i >= 0; i--) { const r = this.runs[i]; r.t += dt; while (r.n < 6 && r.t > 4.2 + r.n * 0.16) { const o = (r.n - 2.5) * 11, x = r.x + r.c * o + rsym(1.5), z = r.z + r.s * o + rsym(1.5); r.n++; const y = Math.max(0, ...G.structures.list.map((b) => b.floorAt(x, 40, z))), g = G.terrain.height(x, z); G.combat.detonate(x, Math.max(y, g), z, 'g105', { kind: y > g + 0.5 ? 'building' : 'ground' }); } if (r.n >= 6) this.runs.splice(i, 1); }
    for (let i = this.burns.length - 1; i >= 0; i--) { const b = this.burns[i]; b.t -= dt; if (b.t <= 0) { this.burns.splice(i, 1); continue; } if ((b.k -= dt) > 0) continue; b.k = 0.4; for (const s of [...G.soldiers.list]) if (Math.hypot(s.x - b.x, s.z - b.z) < b.r && Math.abs(s.y - b.y) < 3) { s.hp -= s.side ? 4 : 26; if (s.hp <= 0) G.soldiers.kill(s, rsym(1), 1, rsym(1)); } }
  }
  ignite(x, y, z) { const lv = this.mods.burn; if (!lv) return; if (this.burns.length > 9) this.burns.shift(); const r = 3.6 + lv; this.burns.push({ x, y, z, r, t: 4 + lv * 2, k: 0 }); for (let i = 0; i < 2; i++) this.G.fx.fire(x + rsym(r * 0.5), y, z + rsym(r * 0.5), 1.5, 4 + lv * 2); }

  update(dt) {
    this.support(dt);
    for (const id of this.ids) { const s = this.state[id]; s.cool -= dt; if (s.reload > 0 && (s.reload -= dt) <= 0) { s.reload = 0; s.ammo = this.rounds(id); this.G.bus.emit('reloaded', id); } }
    const g = CFG.guns[this.cur], s = this.state[this.cur];
    if (this.held && (g.auto || this.fresh)) { let n = 0; while (s.cool <= 0 && s.ammo > 0 && !s.reload && n++ < 2) { const late = Math.max(-dt, s.cool); this.fire(this.cur); s.cool += late; } if (this.fresh && s.reload && !n) this.G.bus.emit('dry', this.cur); this.fresh = false; }
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const b = this.shells[i], step = b.g.speed * dt, nx = b.x + b.dx * step, ny = b.y + b.dy * step, nz = b.z + b.dz * step; b.age += dt; let hit = null;
      if (ny < 45) hit = this.trace(b, nx, ny, nz);
      if (hit || b.age > 6) { this.shells.splice(i, 1); if (hit) hit.want = b.want; if (hit) this.G.combat.detonate(hit.x, hit.y, hit.z, b.id, hit); continue; }
      b.x = nx; b.y = ny; b.z = nz; const k = b.id === 'g25' ? [0.32, 0.03, 7, 4.2, 1.8] : b.id === 'g40' ? [0.52, 0.032, 8, 4.4, 1.7] : [0.85, 0.034, 9, 5.4, 2.6];
      this.G.fx.sprite(nx, ny, nz, k[0], k[2], k[3], k[4], 1, b.dx * b.g.speed, b.dy * b.g.speed, b.dz * b.g.speed, k[1], 1.6);
      if (b.id === 'g105' && b.age > 0.12) this.G.fx.emit(nx, ny, nz, rsym(0.5), rsym(0.5), rsym(0.5), { life: 0.9, size: 0.5, grow: 1.6, r: 0.5, g: 0.5, b: 0.5, a: 0.22, heat: 0.4 });
    }
  }
  trace(b, nx, ny, nz) {
    const G = this.G; let best = G.structures.raycast(b.x, b.y, b.z, nx, ny, nz); if (best) best.kind = 'building';
    const L = Math.hypot(nx - b.x, ny - b.y, nz - b.z), v = G.vehicles?.raycast(b.x, b.y, b.z, b.dx, b.dy, b.dz, best ? best.t : L); if (v) best = v; const c = G.choppers?.raycast(b.x, b.y, b.z, b.dx, b.dy, b.dz, best ? best.t : L); if (c) best = c;
    if (best) return best; const steps = Math.ceil(L / 1.5);
    for (let i = 1; i <= steps; i++) { const k = (i / steps) * L, x = b.x + b.dx * k, y = b.y + b.dy * k, z = b.z + b.dz * k, h = G.terrain.height(x, z); if (y <= h) return { x, y: h, z, t: k, kind: 'ground' }; }
    return null;
  }
}
