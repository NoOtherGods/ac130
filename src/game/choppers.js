import * as THREE from 'three';
import { lambert } from '../engine/sensor.js';
import { rand, rsym, clamp, lerp, smooth } from '../engine/util.js';
import { hull, rotor } from './helicopter.js';
import { SIDE } from './soldiers.js';

const CAP = 2, HOVER = 13;

// Enemy troop helicopters: in low, men down the ropes, out again. Two at a time at most.
export class Choppers {
  constructor(G) {
    this.G = G; const m = lambert({ vertexColors: true }, { attr: true }), h = hull([58, 62, 66]), r = rotor(), line = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([1.3, 1.6, 0.6, 1.3, -HOVER, 0.6, -1.3, 1.6, 0.6, -1.3, -HOVER, 0.6], 3));
    this.list = Array.from({ length: CAP }, () => { const root = new THREE.Group(), body = new THREE.Mesh(h, m), blades = new THREE.Mesh(r, m), tail = new THREE.Mesh(r, m), ropes = new THREE.LineSegments(line, new THREE.LineBasicMaterial({ color: 0x30302c })); blades.position.y = 4.1; tail.scale.setScalar(0.2); tail.rotation.z = Math.PI / 2; tail.position.set(0.3, 3.6, -8.7); body.castShadow = blades.castShadow = true; root.add(body, blades, tail, ropes); root.rotation.order = 'YXZ'; root.visible = false; G.scene.add(root); return { root, blades, tail, ropes, st: 'off' }; });
  }
  reset() { for (const c of this.list) { c.st = 'off'; c.root.visible = false; if (c.fire) c.fire.dead = true; c.fire = null; } this.loud = 0; }
  alive() { let n = 0; for (const c of this.list) if (c.st !== 'off' && c.st !== 'down') n++; return n; }
  call(x, z, men = 4) {
    const c = this.list.find((o) => o.st === 'off'); if (!c) return null; const G = this.G, a = Math.atan2(z, x) + rsym(0.6), y = G.terrain.height(x, z);
    Object.assign(c, { st: 'in', t: 0, hp: 100, dead: false, tx: x, tz: z, ty: y, fx: x + Math.cos(a) * 280, fz: z + Math.sin(a) * 280, load: men, gap: 0.6, spin: 0, vy: 0, d: 0, kind: 'chop' }); c.yaw = Math.atan2(x - c.fx, z - c.fz); c.x = c.fx; c.z = c.fz; c.y = y + 40; c.root.visible = true; c.ropes.visible = false; return c;
  }
  update(dt) {
    const G = this.G; let loud = 0;
    for (const c of this.list) {
      if (c.st === 'off') continue; c.t += dt; let tilt = 0, bank = Math.sin(c.t * 1.9) * 0.025;
      if (c.st === 'in') { const k = clamp(c.t / 9, 0, 1), e = 1 - (1 - k) ** 2.3; c.x = lerp(c.fx, c.tx, e); c.z = lerp(c.fz, c.tz, e); c.y = c.ty + HOVER + 26 * (1 - smooth(0.4, 1, k)); tilt = 0.14 * (1 - smooth(0, 0.45, k)) - 0.3 * smooth(0.4, 0.75, k) * (1 - smooth(0.86, 1, k)); if (k >= 1) { c.st = 'drop'; c.t = 0; c.ropes.visible = true; if (G.mission.live) G.radio.say('chop_drop'); } }
      else if (c.st === 'drop') { c.y = c.ty + HOVER + Math.sin(c.t * 1.3) * 0.25; if (c.load > 0 && (c.gap -= dt) <= 0) { const r = c.load & 1 ? 1.3 : -1.3, co = Math.cos(c.yaw), si = Math.sin(c.yaw), x = c.x + co * r + si * 0.6, z = c.z - si * r + co * 0.6, s = G.soldiers.spawn(SIDE.ENEMY, x, z, { st: 'rope', yaw: c.yaw + rsym(1), speed: G.mission.speed || 1, rope: c }); if (s) { s.y = c.y - 1.5; c.load--; } c.gap = 0.62; } if (c.load <= 0 && c.t > 6.5 && !G.soldiers.list.some((s) => s.rope === c)) { c.st = 'out'; c.t = 0; c.ropes.visible = false; } }
      else if (c.st === 'out') { const k = Math.min(1, c.t / 9), f = 300 * k ** 2.1; c.x = c.tx + Math.sin(c.yaw) * f; c.z = c.tz + Math.cos(c.yaw) * f; c.y = c.ty + HOVER + 34 * smooth(0, 0.7, k); tilt = 0.26 * smooth(0.05, 0.4, k); if (k >= 1) { c.st = 'off'; c.root.visible = false; continue; } }
      else { // going down
        const g = G.terrain.height(c.x, c.z); if (c.y > g + 0.2) { c.vy -= 8 * dt; c.y = Math.max(g, c.y + c.vy * dt); c.x += c.dx * dt; c.z += c.dz * dt; c.yaw += c.spin * dt; c.spin += dt * 2; bank = 0.4; tilt = 0.2; if (c.y <= g + 0.2) { G.combat.detonate(c.x, g + 0.6, c.z, 'g40', { kind: 'ground' }, 'crash'); G.fx.explosion(c.x, g + 1, c.z, 'g105'); G.terrain.scorch(c.x, c.z, 8, 0.8, 1); G.audio.world('e105', c, G, { gain: 1 }); G.plane.shake(0.25); c.t = 0; } } else { bank = 0.32; tilt = 0.1; if (c.t > 45) { c.st = 'off'; c.root.visible = false; if (c.fire) c.fire.dead = true; continue; } }
      }
      const rpm = c.st === 'down' ? Math.max(0, 22 - c.t * 7) : 22; c.blades.rotation.y += rpm * dt; c.tail.rotation.x += rpm * 3 * dt; c.root.position.set(c.x, c.y, c.z); c.root.rotation.set(tilt, c.yaw, bank);
      if (c.st === 'drop' && (c.d -= dt) <= 0) { c.d = 0.07 / G.fx.mul; const a = rand(6.28), s = rand(6, 11); G.fx.emit(c.x + Math.cos(a) * 5, c.ty + 0.4, c.z + Math.sin(a) * 5, Math.cos(a) * s, 0.6, Math.sin(a) * s, { life: rand(0.9, 1.7), size: 0.8, grow: 3, r: 0.4, g: 0.38, b: 0.34, a: 0.18, drag: 1.5, heat: 0.22 }); }
      if (c.st !== 'down') { loud = Math.max(loud, clamp(1.1 - Math.hypot(c.x - G.plane.aim.x, c.z - G.plane.aim.z) / 300, 0.1, 0.9)); if (G.view.mode !== 1 && c.t % 1.1 < 0.09) G.fx.sprite(c.x, c.y + 0.9, c.z, 0.9, 7, 1.4, 1, 1, 0, 0, 0, 0, 0.4); }
    }
    if (loud || this.loud) { this.loud = loud; if (G.helo.st === 'off') G.audio.rotor(loud); }
  }
  // Shell path against the cabin and tail.
  raycast(x, y, z, dx, dy, dz, max) {
    let best = null; for (const c of this.list) { if (c.st === 'off' || c.st === 'down') continue; for (const [o, r] of [[0.5, 2.5], [-5, 1.3]]) { const px = c.x + Math.sin(c.yaw) * o - x, py = c.y + 2.1 - y, pz = c.z + Math.cos(c.yaw) * o - z, b = px * dx + py * dy + pz * dz, q = px * px + py * py + pz * pz - b * b; if (q > r * r) continue; const t = b - Math.sqrt(r * r - q); if (t >= 0 && t <= max && (!best || t < best.t)) best = { t, x: x + dx * t, y: y + dy * t, z: z + dz * t, kind: 'air', chopper: c }; } } return best;
  }
  blast(x, y, z, g, blast, res, hit) {
    if (res.owner !== 'player') return; for (const c of this.list) { if (c.st === 'off' || c.st === 'down') continue; const d = Math.hypot(c.x - x, c.y + 2 - y, c.z - z); if (hit.chopper !== c && d > blast * 0.7) continue; c.hp -= hit.chopper === c ? (g.id === 'g25' ? 4.5 : g.id === 'g40' ? 48 : 300) : g.damage * 0.12 * (1 - d / blast); if (c.hp <= 0) { this.down(c); res.vehicles++; res.chopper = true; } }
  }
  down(c) { const G = this.G; c.st = 'down'; c.dead = true; c.t = 0; c.vy = 0; c.spin = rand(2.5, 4) * (Math.random() < 0.5 ? -1 : 1); c.dx = rsym(5); c.dz = rsym(5); c.ropes.visible = false; G.fx.explosion(c.x, c.y + 2, c.z, 'g40'); c.fire = G.fx.fire(c.x, c.y + 1, c.z, 2.6, 45, () => c); for (const s of [...G.soldiers.list]) if (s.rope === c) G.soldiers.kill(s, rsym(3), 1, rsym(3)); for (let i = 0; i < c.load && i < 3; i++) { const s = G.soldiers.spawn(SIDE.ENEMY, c.x + rsym(1.5), c.z + rsym(1.5)); if (s) { s.y = c.y; G.soldiers.kill(s, rsym(7), 3, rsym(7)); } } c.load = 0; if (G.mission.live) G.radio.say('chop_down', { delay: 0.8 }); }
}
