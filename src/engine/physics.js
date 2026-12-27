import RAPIER from '@dimforge/rapier3d-compat';
import { CFG } from '../config.js';

export { RAPIER };
// Collision groups: world | debris | ragdoll | vehicle  (membership << 16 | filter)
export const GRP = {
  world:   (0x0001 << 16) | 0xffff,
  debris:  (0x0002 << 16) | 0x000b, // world, debris, vehicle
  ragdoll: (0x0004 << 16) | 0x0009, // world, vehicle
  vehicle: (0x0008 << 16) | 0xffff,
};

export class Physics {
  static async create() { await RAPIER.init(); return new Physics(); }
  constructor() {
    this.world = new RAPIER.World({ x: 0, y: CFG.physics.gravity, z: 0 });
    this.world.timestep = CFG.physics.step; this.acc = 0; this.ground = null;
  }
  step(dt) {
    const h = CFG.physics.step; this.acc = Math.min(this.acc + dt, h * CFG.physics.maxSub);
    let n = 0; while (this.acc >= h - 1e-6) { this.world.step(); this.acc -= h; n++; }
    return n;
  }
  // Heightfields are infinitely thin, so fast debris can slip under. Lift it back out.
  keepAbove(body, terrain, margin) {
    const t = body.translation(), y = terrain.height(t.x, t.z);
    if (t.y < y - 0.15) {
      body.setTranslation({ x: t.x, y: y + margin, z: t.z }, true);
      const v = body.linvel(); body.setLinvel({ x: v.x * 0.4, y: Math.abs(v.y) * 0.1, z: v.z * 0.4 }, true);
    }
    return t;
  }
}
