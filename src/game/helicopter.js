import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lambert } from '../engine/sensor.js';
import { rand, rsym, clamp, lerp, smooth } from '../engine/util.js';
import { tinted, box } from '../world/props.js';

const DARK = [44, 48, 40], GLASS = [30, 38, 44];
// Faces +z, wheels at y = 0.
export const hull = (OLIVE = [74, 80, 62]) => mergeGeometries([tinted(box(2.3, 1.9, 6.4, 0, 1.75, 0.4), ...OLIVE, 0.42), tinted(box(2.0, 1.2, 1.7, 0, 1.45, 4.3), ...OLIVE, 0.4), tinted(box(1.9, 0.75, 1.2, 0, 2.2, 3.9), ...GLASS, 0.34), tinted(box(1.7, 0.75, 3.4, 0, 3.0, -0.2), ...DARK, 0.95), tinted(box(0.4, 0.34, 0.7, 0.75, 3.0, -2.1), ...DARK, 1.5), tinted(box(0.4, 0.34, 0.7, -0.75, 3.0, -2.1), ...DARK, 1.5), tinted(box(0.85, 0.95, 6.2, 0, 2.2, -5.4), ...OLIVE, 0.4), tinted(box(0.22, 2.4, 1.1, 0, 3.2, -8.6), ...OLIVE, 0.36), tinted(box(3.2, 0.12, 0.9, 0, 2.5, -8.2), ...OLIVE, 0.34), tinted(box(2.34, 1.35, 1.5, 0, 1.7, 0.7), ...GLASS, 0.6), tinted(box(0.24, 0.8, 0.24, 0, 3.7, 0), ...DARK, 0.8),
  ...[[-1.25, 2], [1.25, 2], [0, -6.2]].map(([x, z]) => tinted(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 8).rotateZ(Math.PI / 2).translate(x, 0.36, z), 26, 26, 26, 0.4))]);
export const rotor = () => mergeGeometries([0, 1, 2, 3].map((i) => tinted(new THREE.BoxGeometry(0.46, 0.05, 7.4).translate(0, 0, 3.8).rotateY(i * Math.PI / 2 + 0.3), 40, 42, 40, 0.34)));

// The ride home: flies in, sits down, waits for the squad, leaves.
export class Helicopter {
  constructor(G) { this.G = G; const m = lambert({ vertexColors: true }, { attr: true }); this.root = new THREE.Group(); this.hull = new THREE.Mesh(hull(), m); this.blades = new THREE.Mesh(rotor(), m); this.blades.position.y = 4.1; this.tail = new THREE.Mesh(rotor(), m); this.tail.scale.setScalar(0.2); this.tail.rotation.z = Math.PI / 2; this.tail.position.set(0.3, 3.6, -8.7); this.root.add(this.hull, this.blades, this.tail); this.hull.castShadow = this.blades.castShadow = true; this.root.rotation.order = 'YXZ'; G.scene.add(this.root); this.reset(); }
  reset() { this.st = 'off'; this.hp = 100; this.t = 0; this.x = this.z = 0; this.y = 0; this.root.visible = false; this.G.audio?.rotor?.(0); if (this.fire) this.fire.dead = true; this.fire = null; }
  get hot() { return this.st === 'landed' || (this.st === 'in' && this.t > 9) || (this.st === 'out' && this.t < 3); }
  call() { const G = this.G, [x, z] = G.map.lz, a = Math.atan2(z, x) + rsym(0.5); this.st = 'in'; this.t = 0; this.hp = 100; this.lz = { x, z, y: G.terrain.height(x, z) }; this.from = { x: x + Math.cos(a) * 330, z: z + Math.sin(a) * 330 }; this.yaw = Math.atan2(x - this.from.x, z - this.from.z); this.root.visible = true; }
  leave() { this.st = 'out'; this.t = 0; }
  hit(d) { if (this.st === 'off' || this.st === 'down') return; this.hp -= d; if (this.hp <= 0) { this.hp = 0; this.st = 'down'; this.vy = 0; this.spin = rand(2, 4); const G = this.G; G.fx.explosion(this.x, this.y + 2, this.z, 'g40'); G.audio.world('e105', this, G, { gain: 1 }); this.fire = G.fx.fire(this.x, this.y + 1, this.z, 2.6, 45, () => this); G.mission.heloDown(); } }
  update(dt) {
    if (this.st === 'off') return; const G = this.G, L = this.lz, IN = 13; this.t += dt; let tilt = 0;
    if (this.st === 'in') { const k = clamp(this.t / IN, 0, 1), e = 1 - (1 - k) ** 2.2; this.x = lerp(this.from.x, L.x, e); this.z = lerp(this.from.z, L.z, e); this.y = L.y + 34 * (1 - smooth(0.45, 1, k)) ** 1.2; tilt = -0.28 * smooth(0.35, 0.7, k) * (1 - smooth(0.85, 1, k)) + 0.12 * (1 - smooth(0, 0.4, k)); if (k >= 1) { this.st = 'landed'; this.t = 0; G.bus.emit('landed', this); } }
    else if (this.st === 'out') { const k = Math.min(1, this.t / 11); this.y = L.y + 46 * smooth(0, 0.75, k); const f = 300 * k ** 2.2; this.x = L.x + Math.sin(this.yaw) * f; this.z = L.z + Math.cos(this.yaw) * f; tilt = 0.26 * smooth(0.12, 0.5, k); if (k >= 1) { this.st = 'off'; this.root.visible = false; G.audio.rotor(0); return; } }
    else if (this.st === 'down') { const g = G.terrain.height(this.x, this.z); if (this.y > g + 0.1) { this.vy -= 9 * dt; this.y = Math.max(g, this.y + this.vy * dt); this.yaw += this.spin * dt; if (this.y <= g + 0.1) { G.fx.explosion(this.x, g + 1, this.z, 'g105'); G.terrain.scorch(this.x, this.z, 8, 0.8, 1); } } tilt = 0.18; }
    const rpm = this.st === 'down' ? Math.max(0, 22 - this.t * 5) : 22; this.blades.rotation.y += rpm * dt; this.tail.rotation.x += rpm * 3 * dt; this.root.position.set(this.x, this.y, this.z); this.root.rotation.set(tilt, this.yaw, this.st === 'down' ? 0.22 : Math.sin(this.t * 1.7) * 0.02);
    if (this.st !== 'down' && this.y - L.y < 16 && (this.d = (this.d || 0) - dt) <= 0) { this.d = 0.05 / G.fx.mul; const a = rand(6.28), k = 1 - (this.y - L.y) / 16, s = rand(9, 17) * k; G.fx.emit(this.x + Math.cos(a) * 4, G.terrain.height(this.x, this.z) + 0.4, this.z + Math.sin(a) * 4, Math.cos(a) * s, rand(0.3, 1.6), Math.sin(a) * s, { life: rand(1, 2.2), size: 0.9, grow: rand(3, 5), r: 0.44, g: 0.38, b: 0.3, a: 0.24 * k, drag: 1.4, heat: 0.26 }); }
    if (G.view.mode === 2 && this.t % 1 < 0.12) G.fx.sprite(this.x, this.y + 4.5, this.z, 1.6, 7, 7, 7, 1);
    G.audio.rotor(this.st === 'down' ? 0 : clamp(1.15 - Math.hypot(this.x - G.plane.aim.x, this.z - G.plane.aim.z) / 330, 0.1, 1));
  }
}
