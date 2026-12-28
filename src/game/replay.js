import { SIDE } from './soldiers.js';
import { clamp } from '../engine/util.js';

const $ = (id) => document.getElementById(id), NEAR = 46;
// The best shot of the mission, acted out again from a note taken the instant before it landed: who stood where, which way
// they were running, what was still standing. The physics runs fresh, so bodies and rubble land a little differently.
export class Replay {
  constructor(G) { this.G = G; this.on = false; this.reset(); }
  reset() { this.best = null; this.cx = this.cz = this.cw = 0; }
  note(x, y, z, id, hit) {
    const G = this.G; return { x, y, z, id, kind: hit.kind, angle: G.plane.angle, score: 0, kills: 0, vehicles: 0,
      men: G.soldiers.list.filter((s) => Math.hypot(s.x - x, s.z - z) < NEAR).map((s) => ({ side: s.side, x: s.x, z: s.z, o: { y: s.perch || s.side === SIDE.FRIEND ? s.y : undefined, yaw: s.yaw, v: s.v, st: s.st === 'rope' || s.st === 'help' || s.st === 'aim' ? 'run' : s.st, t: Math.max(0.6, s.t), ph: s.ph, sp: s.sp, build: s.build, hold: s.hold, prone: s.prone, rocket: s.rocket, unarmed: s.unarmed, pose: s.pose, fear: s.fear, from: s.from, wob: s.wob, perch: s.perch || undefined, id: true } })),
      cars: G.vehicles.list.filter((v) => !v.dead && Math.hypot(v.x - x, v.z - z) < NEAR).map((v) => ({ kind: v.kind, path: v.path, o: { d: v.d, sp: v.sp, hp: v.hp, st: v.st, off: v.off, load: v.load, friend: v.friend, cruise: v.cruise, block: v.block } })),
      walls: G.structures.list.filter((b) => b.count && Math.hypot(b.x - x, b.z - z) < NEAR + b.R).map((b) => ({ b, grid: b.grid.slice(), soot: b.soot.slice() })) };
  }
  judge(n, res) { n.kills = res.kills; n.vehicles = res.vehicles; n.voxels = res.voxels; n.score = res.kills + res.vehicles * 2.5 + Math.min(4, res.voxels / 260) - (res.friendly + (res.civ || 0)) * 9; this.cx += res.x * (res.voxels + 20); this.cz += res.z * (res.voxels + 20); this.cw += res.voxels + 20; if (n.score >= 2 && n.score > (this.best?.score || 0)) this.best = n; }

  clear() { const G = this.G; for (const k of ['combat', 'soldiers', 'vehicles', 'debris', 'fx', 'helo', 'choppers', 'air', 'close']) G[k].reset(); G.weapons.shells.length = 0; }
  play(done) {
    const G = this.G, b = this.best; if (!b) return done(); this.done = done; this.on = true; this.t = 0; this.hit = false; this.mode = G.view.mode; G.playing = false; G.mission.escort = null; this.clear(); G.terrain.reset();
    for (const w of b.walls) { const B = w.b; B.grid.set(w.grid); B.soot.set(w.soot); B.count = 0; for (const v of B.grid) if (v) B.count++; B.addCollider(); B.dirty = true; B.pending = 0; B.fuse = 0; B.blown = false; } G.nav.rebuild(); G.nav.dirty = false;
    for (const m of b.men) { const s = G.soldiers.spawn(m.side, m.x, m.z, m.o); if (s) { s.st = m.side === SIDE.FRIEND ? 'hold' : m.o.st; s.t = m.o.t; } } for (const c of b.cars) G.vehicles.spawn(c.kind, c.path, c.o);
    G.view.setMode(1); G.plane.angle = b.angle - 0.03; G.plane.aim.set(b.x, 0, b.z); G.plane.force = b.id === 'g105' ? 10.5 : 8; G.plane.fov = G.plane.force; document.body.classList.add('film'); $('filmtext').textContent = `BEST SHOT   ${b.id === 'g105' ? '105MM' : '40MM'}   ${[b.kills && `${b.kills} KILLED`, b.vehicles && `${b.vehicles} VEHICLE${b.vehicles > 1 ? 'S' : ''}`].filter(Boolean).join('   ') || 'BUILDING DOWN'}`;
  }
  stop() { if (!this.on) return; const G = this.G; this.on = false; G.plane.force = 0; G.view.setMode(this.mode); this.clear(); document.body.classList.remove('film'); const d = this.done; this.done = null; d?.(); }
  tempo() { return !this.hit ? 0.6 : this.t < 1.35 ? 0.13 : 0.3; }
  update(dt) {
    if (!this.on) return; const G = this.G, b = this.best; this.t += dt; if (!this.hit) { const k = 1 - this.t; if (k > 0 && k < 0.45) { const P = G.plane.pos, q = k * 0.9; G.fx.sprite(b.x + (P.x - b.x) * q, b.y + (P.y - b.y) * q, b.z + (P.z - b.z) * q, 0.9, 9, 5.4, 2.6, 1, 0, 0, 0, 0, 1.6); } if (k <= 0) { this.hit = true; G.combat.detonate(b.x, b.y, b.z, b.id, { kind: b.kind }); } } else if (this.t > 3.6) this.stop();
  }

  // A picture of the map from well back, drawn straight into a small canvas for the result sheet.
  photo(cv) {
    const G = this.G, c = G.view.camera, w = this.cw || 1, x = clamp(this.cx / w, -70, 70), z = clamp(this.cz / w, -70, 70), m = G.view.mode; G.view.setMode(G.map.env?.night ? 2 : 0); c.position.set(x + 95, 118, z + 95); c.fov = 27; c.up.set(0, 1, 0); c.lookAt(x, 0, z); c.updateProjectionMatrix(); c.updateMatrixWorld(); G.view.flash = G.view.glitch = G.view.dim = 0; G.view.fitShadow(x, z, 30); G.view.frame = 0; const F = [G.fx.mesh, G.fx.rmesh], was = F.map((f) => f.visible); for (const f of F) f.visible = false; G.view.render(); F.forEach((f, i) => { f.visible = was[i]; });
    const s = G.view.renderer.domElement, W = cv.width, H = cv.height, k = Math.max(W / s.width, H / s.height), sw = W / k, sh = H / k; cv.getContext('2d').drawImage(s, (s.width - sw) / 2, (s.height - sh) / 2, sw, sh, 0, 0, W, H); G.view.setMode(m);
  }
  wreckage() { let a = 0, n = 0; for (const b of this.G.structures.list) { a += b.total; n += b.count; } return Math.round(100 * (1 - n / a)); }
  rebuild() { const G = this.G; this.clear(); for (const k of ['structures', 'terrain', 'props']) G[k].reset(); G.nav.dirty = true; }
}
