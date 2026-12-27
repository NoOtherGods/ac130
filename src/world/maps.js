import { house, shed, wall } from './blueprints.js';

const T = { sand: [1, 1, 1], pale: [1.12, 1.1, 1.06], clay: [1.02, 0.86, 0.72], grey: [0.86, 0.9, 0.94], ochre: [1.1, 0.96, 0.74] };
const at = (r, deg) => [Math.cos(deg * Math.PI / 180) * r, Math.sin(deg * Math.PI / 180) * r];

// A small valley village. The squad's house sits in the middle of it.
export function village() {
  const homes = [
    house({ name: 'HOUSE', house: true, x: 0, z: 0, w: 14, d: 11, floors: 2, seed: 11, yaw: 0.12, tint: T.pale, hut: false, clutter: false }),
    house({ x: 31, z: -13, w: 12, d: 10, floors: 2, seed: 2, yaw: 0.2, tint: T.clay }), house({ x: 35, z: 27, w: 11, d: 11, floors: 3, seed: 3, yaw: -0.15, tint: T.sand }), house({ x: -31, z: 24, w: 13, d: 10, floors: 2, seed: 4, yaw: 0.5, tint: T.ochre }),
    house({ x: -36, z: -15, w: 12, d: 9, floors: 1, seed: 5, yaw: -0.25, tint: T.grey }), house({ x: -9, z: -43, w: 13, d: 10, floors: 2, seed: 6, yaw: 0.08, tint: T.sand }), house({ x: 12, z: 55, w: 12, d: 10, floors: 1, seed: 7, yaw: 0.3, tint: T.clay }),
    house({ x: 63, z: -38, w: 11, d: 9, floors: 1, seed: 8, yaw: 0.7, tint: T.pale }), house({ x: -64, z: 2, w: 12, d: 10, floors: 2, seed: 9, yaw: -0.5, tint: T.clay }), house({ x: 68, z: 40, w: 10, d: 9, floors: 1, seed: 10, yaw: -0.4, tint: T.ochre }), house({ x: -44, z: 62, w: 11, d: 9, floors: 1, seed: 12, yaw: 0.2, tint: T.sand }), house({ x: 24, z: -72, w: 12, d: 10, floors: 2, seed: 13, yaw: -0.3, tint: T.grey }),
    shed({ x: -46, z: -56, w: 19, d: 11, h: 5, seed: 1, yaw: 0.45, tint: T.grey }), shed({ x: 63, z: 3, w: 16, d: 10, h: 4.5, seed: 2, yaw: 1.35, tint: T.clay }),
    // the yard: broken cover on three sides
    wall({ x: 0, z: 14.5, len: 11, yaw: 0.12, tint: T.pale }), wall({ x: -13.5, z: -2, len: 13, yaw: 1.69, tint: T.pale }), wall({ x: 13.6, z: 4, len: 9, h: 2, yaw: 1.69, tint: T.pale }), wall({ x: -21, z: 41, len: 14, yaw: 0.5, tint: T.ochre }), wall({ x: 46, z: -24, len: 12, yaw: 0.2, tint: T.clay }), wall({ x: -52, z: 14, len: 12, yaw: 1.2, tint: T.clay }), wall({ x: 24, z: 41, len: 11, yaw: -0.15, tint: T.sand }),
  ];
  const main = [[-700, -60], [-200, -34], [-112, -30], [-60, -29], [-20, -24], [18, -28], [46, -44], [86, -58], [150, -66], [700, -120]], cross = [[-300, 330], [-86, 92], [-54, 44], [-20, 25], [18, 24], [48, 14], [84, 20], [130, 34], [700, 90]], south = [[10, 25], [24, 60], [40, 100], [90, 240], [260, 700]], north = [[-22, -25], [-26, -70], [-12, -112], [20, -300], [40, -700]];
  return {
    flats: homes.filter((h) => !h.wall).map((h) => ({ x: h.x, z: h.z, r: Math.hypot(h.nx, h.nz) * 0.25 + 1.5 })),
    roads: [{ w: 6.5, paved: true, pts: main }, { w: 4.8, pts: cross }, { w: 4.2, pts: south }, { w: 4.2, pts: north }],
    fields: [{ x: -84, z: -76, w: 46, d: 40, a: 0.2, c: [98, 98, 58] }, { x: 92, z: -20, w: 34, d: 44, a: -0.1, c: [118, 106, 66] }, { x: 78, z: 84, w: 56, d: 40, a: 0.12, c: [92, 94, 56] }, { x: -92, z: 44, w: 36, d: 44, a: -0.2, c: [112, 100, 60] }, { x: -10, z: 92, w: 40, d: 32, a: 0.05, c: [100, 98, 58] }, { x: 62, z: -92, w: 44, d: 34, a: 0.3, c: [106, 98, 62] }],
    buildings: homes,
    // where attackers come from
    foot: [18, 52, 100, 141, 172, 214, 262, 305, 338].map((a) => at(104, a)),
    drive: [[[-112, -30], [-60, -29], [-20, -24], [0, -26]], [[150, -66], [86, -58], [46, -44], [18, -28], [2, -26]], [[-86, 92], [-54, 44], [-20, 25], [0, 24.5]], [[130, 34], [84, 20], [48, 14], [18, 24], [2, 24.5]], [[40, 100], [24, 60], [10, 25]], [[-12, -112], [-26, -70], [-22, -25]]],
    // squad positions in the house's own frame: x, storey height, z, stance 0 standing 1 kneeling
    squad: [[-5.6, 7, 4], [5.4, 7, 4], [5.6, 7, -3.8], [-5.4, 7, -3.8], [0.6, 7, 4], [-0.4, 7, -3.8]],
  };
}
