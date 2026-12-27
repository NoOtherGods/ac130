import { house, shed, wall } from './blueprints.js';

// Practice range: one building worth knocking down.
export function range() {
  return {
    flats: [{ x: 0, z: 0, r: 17 }],
    roads: [{ w: 6, paved: true, pts: [[-700, 60], [-120, 26], [0, 20], [90, 30], [700, -40]] }, { w: 4, pts: [[14, 20], [26, -30], [10, -120], [40, -700]] }],
    fields: [{ x: -62, z: -46, w: 50, d: 36, a: 0.2, c: [98, 98, 58] }, { x: 70, z: -44, w: 40, d: 46, a: -0.1, c: [118, 106, 66] }, { x: 60, z: 78, w: 56, d: 34, a: 0.12, c: [92, 94, 56] }],
    buildings: [house({ name: 'TARGET', x: 0, z: 0, w: 17, d: 12, floors: 3, seed: 5, yaw: 0.35 })],
  };
}
