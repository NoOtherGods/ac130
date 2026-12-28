import * as THREE from 'three';
import { CFG } from '../config.js';
import { clamp, rand, rsym, vnoise } from '../engine/util.js';

const up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), r = new THREE.Vector3(), f = new THREE.Vector3(), e = new THREE.Vector3();

// The aircraft orbits; the gunner's camera is stabilised on a point on the ground.
export class Plane {
  constructor(G) { this.G = G; this.angle = 0.6; this.pos = new THREE.Vector3(); this.aim = new THREE.Vector3(); this.vel = { x: 0, y: 0 }; this.gunZoom = { ...CFG.gunZoom }; this.zoom = 0; this.fov = CFG.zooms[0]; this.trauma = 0; this.t = 0; this.locked = 0; this.kick = 0; }
  reset() { this.angle = rand(6.28); this.aim.set(0, 0, 0); this.vel.x = this.vel.y = 0; this.gunZoom = { ...CFG.gunZoom }; this.zoom = this.gunZoom[this.G.weapons.cur]; }
  // Each gun has its own zoom; changing it by hand sticks to that gun until the next mission.
  setZoom(i) { this.zoom = this.gunZoom[this.G.weapons.cur] = i; }
  // dx, dy in CSS pixels of thumb travel
  drag(dx, dy) { const sp = Math.hypot(dx, dy), g = this.sens * (1 + Math.min(1.5, sp * 0.04)); this.vel.x += dx * g; this.vel.y += dy * g; }
  get sens() { return this.G.settings?.sens ?? 2; }
  shake(k) { this.trauma = Math.min(1, this.trauma + k); }
  jolt(k) { this.sw = k; this.swt = 0; this.swd = rsym(1); } // the pressure wave rolls through the airframe
  update(dt) {
    this.t += dt; this.angle += dt * Math.PI * 2 / CFG.plane.period; const { radius, altitude } = CFG.plane;
    this.pos.set(Math.cos(this.angle) * radius, altitude + Math.sin(this.t * 0.31) * 3, Math.sin(this.angle) * radius);
    this.fov += ((this.force || CFG.zooms[this.zoom]) - this.fov) * Math.min(1, dt * 9);
    // spend queued thumb travel over a few frames: smooth without feeling laggy
    const k = Math.min(1, dt * 26), px = this.vel.x * k, py = this.vel.y * k; this.vel.x -= px; this.vel.y -= py;
    if (px || py) {
      const ang = this.fov * Math.PI / 180 / window.innerHeight; d.copy(this.aim).sub(this.pos).normalize(); r.crossVectors(d, up).normalize();
      d.applyAxisAngle(up, -px * ang / Math.max(0.5, Math.hypot(d.x, d.z))).applyAxisAngle(r, -py * ang); if (d.y > -0.2) d.y = -0.2;
      const s = this.pos.y / -d.y; this.aim.set(this.pos.x + d.x * s, 0, this.pos.z + d.z * s); const m = Math.hypot(this.aim.x, this.aim.z); if (m > CFG.aimRadius) this.aim.multiplyScalar(CFG.aimRadius / m);
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.7); this.kick = Math.max(0, this.kick - dt * 6);
    const c = this.G.view.camera; c.position.copy(this.pos); c.fov = this.fov; c.updateProjectionMatrix(); c.up.copy(up); c.lookAt(this.aim);
    const a = this.fov * Math.PI / 180, idle = a * 0.0035, s = a * 0.035 * this.trauma * this.trauma, n = (o, sp) => vnoise(this.t * sp, o) * 2 - 1;
    this.swt = (this.swt || 0) + dt; const j = (this.sw || 0) * Math.exp(-this.swt * 2.6) * Math.sin(this.swt * 10) * a; c.rotateX(j * 0.05); c.rotateZ(j * 0.07 * (this.swd || 0)); c.rotateX(n(1, 5) * idle + n(2, 34) * s + this.kick * a * 0.012); c.rotateY(n(3, 4) * idle + n(4, 31) * s); c.rotateZ(n(5, 1.1) * 0.004 + n(6, 26) * s * 0.4); c.updateMatrixWorld();
  }
  muzzle(out, side) { d.copy(this.aim).sub(this.pos).normalize(); r.crossVectors(d, up).normalize(); f.crossVectors(r, d); return out.copy(this.pos).addScaledVector(r, side).addScaledVector(f, -5).addScaledVector(d, 6); }
}
