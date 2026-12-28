import { SIDE } from './soldiers.js';
import { rand, rsym, pick } from '../engine/util.js';

// People who live here, and the sensor operator's job of telling them from the men with guns.
export class Civs {
  constructor(G) { this.G = G; this.reset(); }
  reset() { this.t = 5; this.idt = 0; }
  spawnGroup() {
    const G = this.G, H = G.house, L = G.structures.list.filter((b) => b.spec.roof && !b.isHouse && !b.sacred && b.count > b.total * 0.6 && Math.hypot(b.x - H.x, b.z - H.z) > 18 && Math.hypot(b.x - H.x, b.z - H.z) < 85); if (!L.length) return; const b = pick(L), n = 1 + (Math.random() * 3 | 0), hide = Math.random() < 0.3;
    for (let i = 0; i < 24; i++) { const a = rand(6.28), x = b.x + Math.cos(a) * (b.R + 1.5), z = b.z + Math.sin(a) * (b.R + 1.5); if (G.nav.blocked(x, z)) continue; const yaw = rand(6.28); for (let k = 0; k < n; k++) G.soldiers.spawn(SIDE.CIVILIAN, x + rsym(1.4), z + rsym(1.4), { st: hide ? 'cower' : 'flee', yaw, sp: rand(2.6, 3.4), from: { x: b.x, z: b.z }, wob: rand(6), t: hide ? rand(12, 24) : rand(20, 30) }); return; }
  }
  update(dt) {
    const G = this.G, M = G.mission, T = M.tier; if (!M.live || !T) return; if (T.civ && (this.t -= dt) <= 0) { this.t = rand(11, 19); if (G.soldiers.list.filter((s) => s.side === SIDE.CIVILIAN && !s.hostage).length < T.civ) this.spawnGroup(); }
    if (T.id && (this.idt -= dt) <= 0) { this.idt = 0.12; this.identify(0.12); }
  }
  // Tighter zoom reads people faster. Anyone who opens fire, or gets close to the squad, names himself.
  identify(dt) {
    const G = this.G, A = G.plane.aim, f = G.plane.fov, r = 4 + f * 0.62, need = 0.3 + f * 0.05, P = G.plane.pos, H = G.house;
    for (const s of G.soldiers.list) { if (s.id || s.side === SIDE.FRIEND) continue; if (s.side === SIDE.ENEMY && (s.st === 'fire' || s.perch || s.rope || Math.hypot(s.x - H.x, s.z - H.z) < 26)) { s.id = true; continue; } if (Math.hypot(s.x - A.x, s.z - A.z) > r || G.air.hidden(s.x, s.z) || G.structures.blocked(P.x, P.y, P.z, s.x, s.y + 1.2, s.z)) continue; if ((s.seen = (s.seen || 0) + dt) >= need) { s.id = true; if (s.side === SIDE.CIVILIAN) G.radio.say('civ_seen'); else G.bus.emit('named', s); } }
  }
  // One civilian's legs.
  man(s, dt) {
    const G = this.G, P = G.soldiers.panic, E = G.mission.escort; s.unarmed = true;
    if (s.hostage) { const A = G.house, d = Math.hypot(A.x - s.x, A.z - s.z), slow = E?.L0?.v ?? 0; s.arms = 1; if (d > 3.2) { let yaw = Math.atan2(A.x - s.x, A.z - s.z); if (d > 6 && G.nav.cost) { G.nav.dir(s.x, s.z, tmp); yaw = Math.atan2(tmp.x, tmp.z); } s.st = 'run'; P.move(s, dt, yaw, Math.min(5, 0.8 + d * 0.7)); } else { s.st = slow > 1 ? 'run' : 'cower'; s.v = Math.max(0, s.v - dt * 8); s.y = G.terrain.height(s.x, s.z); } return; }
    s.arms = s.st === 'cower' ? 1 : s.st === 'flee' && s.scared ? 3 : 0; if (s.st === 'cower') { s.v = Math.max(0, s.v - dt * 9); s.y = G.terrain.height(s.x, s.z); if (s.t <= 0) { s.st = 'flee'; s.t = 25; } return; }
    P.move(s, dt, P.away(s) + Math.sin(s.t * 0.9 + s.wob) * 0.35, s.sp * (s.scared ? 1.5 : 1)); if (Math.hypot(s.x, s.z) > 111 || s.t < -40) { G.soldiers.remove(s); s.dead = true; }
  }
  scare(s, x, z, d, r) { if (s.hostage) return; s.scared = true; s.from = { x, z }; if (Math.random() < 0.3) { s.st = 'cower'; s.t = rand(4, 9); } else { s.st = 'flee'; s.t = Math.max(s.t, 12); } }
}
const tmp = { x: 0, z: 0 };
