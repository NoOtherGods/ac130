import { house, shed, wall, ell, tower, tank, container } from './blueprints.js';

const T = { sand: [1, 1, 1], pale: [1.12, 1.1, 1.06], clay: [1.02, 0.86, 0.72], grey: [0.86, 0.9, 0.94], ochre: [1.1, 0.96, 0.74], blue: [0.42, 0.58, 0.7], rust: [0.86, 0.48, 0.34], green: [0.5, 0.62, 0.46], white: [1.25, 1.24, 1.2] };
const at = (r, deg) => [Math.cos(deg * Math.PI / 180) * r, Math.sin(deg * Math.PI / 180) * r];
const ring = (r, ...deg) => deg.map((a) => at(r, a));
const flatsFor = (b) => b.filter((h) => !h.wall).map((h) => ({ x: h.x, z: h.z, r: Math.hypot(h.nx, h.nz) * 0.25 + 1.5 }));
// squad positions in the house's own frame: x, storey height, z
const SQUAD = [[-5.6, 7, 4], [5.4, 7, 4], [5.6, 7, -3.8], [-5.4, 7, -3.8], [0.6, 7, 4], [-0.4, 7, -3.8]];
const row = (x0, z0, x1, z1, n) => Array.from({ length: n }, (_, i) => [x0 + (x1 - x0) * i / (n - 1), z0 + (z1 - z0) * i / (n - 1)]);

/* A map is plain data:
   buildings, roads, fields, flats: the ground and what stands on it
   foot, drive: where attackers come from      lz: where the helicopter lands
   cars, stalls, poles, trees: props           env: light and weather, see View.setEnv */

// A small valley village in late sun. The squad's house sits in the middle of it.
function village() {
  const homes = [
    house({ name: 'HOUSE', house: true, x: 0, z: 0, w: 14, d: 11, floors: 2, seed: 11, yaw: 0.12, tint: T.pale, hut: false, clutter: false }),
    house({ x: 31, z: -13, w: 12, d: 10, floors: 2, seed: 2, yaw: 0.2, tint: T.clay }), house({ x: 35, z: 27, w: 11, d: 11, floors: 3, seed: 3, yaw: -0.15, tint: T.sand }), house({ x: -31, z: 24, w: 13, d: 10, floors: 2, seed: 4, yaw: 0.5, tint: T.ochre }),
    house({ x: -36, z: -15, w: 12, d: 9, floors: 1, seed: 5, yaw: -0.25, tint: T.grey, shop: true }), ell({ x: -9, z: -45, w: 15, d: 13, seed: 6, yaw: 0.08, tint: T.sand }), house({ x: 12, z: 55, w: 12, d: 10, floors: 1, seed: 7, yaw: 0.3, tint: T.clay }),
    house({ x: 63, z: -38, w: 11, d: 9, floors: 1, seed: 8, yaw: 0.7, tint: T.pale }), house({ x: -64, z: 2, w: 12, d: 10, floors: 2, seed: 9, yaw: -0.5, tint: T.clay }), house({ x: 68, z: 40, w: 10, d: 9, floors: 1, seed: 10, yaw: -0.4, tint: T.ochre }), ell({ x: -44, z: 64, w: 14, d: 12, seed: 12, yaw: 0.2, tint: T.pale }), house({ x: 24, z: -72, w: 12, d: 10, floors: 2, seed: 13, yaw: -0.3, tint: T.grey }),
    shed({ x: -46, z: -56, w: 19, d: 11, h: 5, seed: 1, yaw: 0.45, tint: T.grey }), shed({ x: 63, z: 3, w: 16, d: 10, h: 4.5, seed: 2, yaw: 1.35, tint: T.clay }),
    house({ x: -60, z: -36, w: 9, d: 7, floors: 1, seed: 14, yaw: 0.1, tint: T.ochre, shop: true, hut: false }), tower({ x: 49, z: -62, h: 9, yaw: 0.3, tint: T.blue }), tower({ x: -74, z: 34, h: 7, yaw: 0.1, tint: T.white }),
    // the yard: broken cover on three sides
    wall({ x: 0, z: 14.5, len: 11, yaw: 0.12, tint: T.pale }), wall({ x: -13.5, z: -2, len: 13, yaw: 1.69, tint: T.pale }), wall({ x: 13.6, z: 4, len: 9, h: 2, yaw: 1.69, tint: T.pale }), wall({ x: -21, z: 41, len: 14, yaw: 0.5, tint: T.ochre }), wall({ x: 46, z: -24, len: 12, yaw: 0.2, tint: T.clay }), wall({ x: -52, z: 14, len: 12, yaw: 1.2, tint: T.clay }), wall({ x: 24, z: 41, len: 11, yaw: -0.15, tint: T.sand }),
  ];
  const main = [[-700, -60], [-200, -34], [-112, -30], [-60, -29], [-20, -24], [18, -28], [46, -44], [86, -58], [150, -66], [700, -120]], cross = [[-300, 330], [-86, 92], [-54, 44], [-20, 25], [18, 24], [48, 14], [84, 20], [130, 34], [700, 90]], south = [[10, 25], [24, 60], [40, 100], [90, 240], [260, 700]], north = [[-22, -25], [-26, -70], [-12, -112], [20, -300], [40, -700]];
  return {
    flats: flatsFor(homes), roads: [{ w: 6.5, paved: true, pts: main }, { w: 4.8, pts: cross }, { w: 4.2, pts: south }, { w: 4.2, pts: north }],
    fields: [{ x: -84, z: -76, w: 46, d: 40, a: 0.2, c: [98, 98, 58] }, { x: 92, z: -20, w: 34, d: 44, a: -0.1, c: [118, 106, 66] }, { x: 78, z: 84, w: 56, d: 40, a: 0.12, c: [92, 94, 56] }, { x: -92, z: 44, w: 36, d: 44, a: -0.2, c: [112, 100, 60] }, { x: -10, z: 92, w: 40, d: 32, a: 0.05, c: [100, 98, 58] }, { x: 62, z: -92, w: 44, d: 34, a: 0.3, c: [106, 98, 62] }],
    buildings: homes, foot: ring(104, 18, 52, 100, 141, 172, 214, 262, 305, 338),
    drive: [[[-112, -30], [-60, -29], [-20, -24], [0, -26]], [[150, -66], [86, -58], [46, -44], [18, -28], [2, -26]], [[-86, 92], [-54, 44], [-20, 25], [0, 24.5]], [[130, 34], [84, 20], [48, 14], [18, 24], [2, 24.5]], [[40, 100], [24, 60], [10, 25]], [[-12, -112], [-26, -70], [-22, -25]]],
    squad: SQUAD, lz: [-2, 42], cars: [[-29, -20, 1.4], [-49, -24, 1.7], [23, -21, 1.2], [42, 38, 0.2], [-20, 33, 2.4], [55, 22, 1.5], [-64, -21, 1.6], [17, -61, 2.8], [72, 31, 0.6]],
    stalls: [[-42, -23, 0], [-46, -36, 0.1], [-38, -36, -0.1], [-30, -35, 0], [-52, -36, 0.2], [-68, -23.5, 0.1], [27, -35, 0.3], [21, -34, 0.2]],
    poles: [row(-110, -37, -62, -36, 3).concat(row(-22, -31, 18, -35.5, 3), [[44, -52]], row(86, -66, 116, -71, 2)), [[-84, 84], [-59, 47], [-24, 31], [18, 30], [46, 20], [84, 26], [114, 34]]],
    trees: { n: 95, palm: 0.35 },
  };
}

// Farmland by a river, at night in the rain. Everything from the north has to cross two causeways.
function river() {
  const homes = [
    house({ name: 'HOUSE', house: true, x: 0, z: 0, w: 14, d: 11, floors: 2, seed: 21, yaw: -0.08, tint: T.pale, hut: false, clutter: false }),
    shed({ x: 30, z: 6, w: 18, d: 11, h: 5, seed: 3, yaw: 0.1, tint: T.rust }), house({ x: -33, z: 12, w: 12, d: 9, floors: 2, seed: 22, yaw: 0.3, tint: T.white }), ell({ x: 40, z: 44, w: 14, d: 12, seed: 23, yaw: -0.3, tint: T.sand }), house({ x: -20, z: 48, w: 11, d: 9, floors: 1, seed: 24, yaw: 0.1, tint: T.clay }),
    house({ x: -62, z: 38, w: 12, d: 10, floors: 2, seed: 25, yaw: -0.4, tint: T.grey }), house({ x: -44, z: -64, w: 12, d: 10, floors: 2, seed: 26, yaw: 0.2, tint: T.ochre }), house({ x: 26, z: -66, w: 12, d: 9, floors: 2, seed: 27, yaw: -0.15, tint: T.pale }), house({ x: 64, z: -74, w: 11, d: 9, floors: 1, seed: 28, yaw: 0.4, tint: T.clay }), shed({ x: -8, z: -84, w: 16, d: 10, h: 4.5, seed: 4, yaw: 0.05, tint: T.grey }),
    shed({ x: 76, z: 18, w: 14, d: 9, h: 4, seed: 5, yaw: 1.2, tint: T.rust }), tower({ x: -52, z: 6, h: 8, yaw: 0.2, tint: T.white }), house({ x: 6, z: 78, w: 11, d: 9, floors: 1, seed: 29, yaw: -0.2, tint: T.sand }),
    wall({ x: 2, z: 14.5, len: 12, yaw: -0.08, tint: T.pale }), wall({ x: -13.6, z: 1, len: 12, yaw: 1.5, tint: T.pale }), wall({ x: 0, z: -14, len: 14, yaw: -0.08, h: 2, tint: T.pale }), wall({ x: 50, z: 30, len: 14, yaw: 0.8, tint: T.clay }), wall({ x: -46, z: 26, len: 12, yaw: 0.2, tint: T.grey }),
  ];
  const west = [[-60, -700], [-30, -300], [-24, -112], [-24, -60], [-25, -34], [-22, -6], [-16, 26], [10, 32], [52, 30], [84, 34], [130, 46], [700, 180]], east = [[260, -700], [90, -200], [58, -112], [50, -60], [49, -34], [48, -4], [50, 30]], south = [[10, 32], [22, 66], [26, 110], [40, 300], [60, 700]], far = [[-700, 90], [-200, 72], [-112, 62], [-62, 52], [-40, 36], [-16, 26]];
  return {
    flats: flatsFor(homes), roads: [{ w: 5.4, pts: west }, { w: 5, pts: east }, { w: 4.4, pts: south }, { w: 4.4, pts: far }], tone: [0.78, 0.92, 0.74],
    river: { w: 15, pts: [[-700, 60], [-320, -10], [-200, -30], [-130, -27], [-92, -31], [-60, -37], [-25, -36], [10, -33], [49, -35], [82, -40], [130, -34], [220, -20], [420, -60], [700, -40]] },
    fields: [{ x: -86, z: 2, w: 36, d: 40, a: -0.08, c: [70, 96, 46] }, { x: 92, z: 72, w: 52, d: 40, a: 0.25, c: [84, 104, 50] }, { x: -76, z: 88, w: 60, d: 44, a: -0.1, c: [92, 100, 52] }, { x: 94, z: -78, w: 40, d: 50, a: 0.1, c: [80, 98, 48] }, { x: -84, z: -80, w: 48, d: 46, a: 0.1, c: [96, 104, 54] }, { x: 66, z: 100, w: 30, d: 24, a: 0.25, c: [70, 90, 46] }],
    buildings: homes, foot: [...ring(104, 14, 60, 104, 128, 160), [-46, -104], [4, -106], [82, -92], [-88, -66]],
    drive: [[[-24, -112], [-24, -60], [-25, -34], [-22, -6]], [[58, -112], [50, -60], [49, -34], [48, -4], [50, 30], [20, 32]], [[130, 46], [84, 34], [52, 30], [10, 32]], [[26, 110], [22, 66], [10, 32]], [[-112, 62], [-62, 52], [-40, 36], [-16, 26]]],
    squad: SQUAD, lz: [-3, 36], cars: [[-28, 21, 0.4], [34, 17, 1.6], [47, 53, 2], [-34, -56, 1], [18, -58, 0.3], [69, 24, 0.9]], stalls: [], poles: [[[-17, -108], [-17, -76], [-17, -46], [-15, -16], [-9, 21], [16, 26], [44, 24], [84, 28], [114, 36]]],
    trees: { n: 70, palm: 0, orchard: [[60, 58, 4, 6], [-56, -92, 5, 4], [-104, 30, 3, 6], [18, 92, 4, 4]] },
    start: 'start_river', env: { night: true, rain: 1, view: 1 },
  };
}

// A fuel depot in a dust storm. Holed tanks take everything near them along.
function depot() {
  const homes = [
    house({ name: 'HOUSE', house: true, x: 0, z: 0, w: 14, d: 11, floors: 2, seed: 31, yaw: 0, tint: T.white, hut: false, clutter: false }),
    tank({ x: -42, z: -30, r: 6, h: 7, tint: T.white }), tank({ x: -58, z: -24, r: 5, h: 6, tint: T.white }), tank({ x: -47, z: -48, r: 6, h: 8, tint: T.pale }), tank({ x: 44, z: 40, r: 5, h: 7, tint: T.white }), tank({ x: 58, z: 46, r: 5, h: 6, tint: T.pale }),
    shed({ x: 38, z: -26, w: 24, d: 14, h: 6, seed: 6, yaw: 0, tint: T.grey }), shed({ x: -40, z: 32, w: 22, d: 13, h: 6, seed: 7, yaw: 0, tint: T.rust }), shed({ x: 68, z: 4, w: 18, d: 12, h: 5, seed: 8, yaw: 1.57, tint: T.grey }), house({ x: 6, z: -48, w: 13, d: 10, floors: 3, seed: 32, tint: T.grey }), house({ x: -74, z: 14, w: 12, d: 10, floors: 2, seed: 33, yaw: 0.05, tint: T.ochre }), ell({ x: 8, z: 64, w: 15, d: 12, seed: 34, tint: T.sand }), tower({ x: 28, z: 28, h: 10, tint: T.rust }), house({ x: 66, z: -62, w: 11, d: 9, floors: 1, seed: 35, yaw: 0.2, tint: T.clay }),
    container({ x: 22, z: -9, n: 1, yaw: 0.05, tint: T.rust }), container({ x: 26, z: 9, n: 2, yaw: 1.57, tint: T.blue }), container({ x: -23, z: 12, n: 1, yaw: 1.5, tint: T.green }), container({ x: -24, z: -14, n: 2, yaw: 0, tint: T.rust }), container({ x: -13, z: -24, n: 1, yaw: 0.3, tint: T.blue }), container({ x: -18, z: 52, n: 1, yaw: 0.1, tint: T.blue }), container({ x: 46, z: 12, n: 1, yaw: 0, tint: T.green }), container({ x: 24, z: 44, n: 1, yaw: 0.6, tint: T.rust }),
    wall({ x: -28, z: -72, len: 26, tint: T.grey }), wall({ x: 34, z: -72, len: 26, tint: T.grey }), wall({ x: -84, z: -20, len: 24, yaw: 1.57, tint: T.grey }), wall({ x: 86, z: 30, len: 24, yaw: 1.57, tint: T.grey }), wall({ x: 40, z: 78, len: 26, tint: T.grey }), wall({ x: -40, z: 74, len: 26, tint: T.grey }), wall({ x: 0, z: 14, len: 9, tint: T.white }), wall({ x: -13.5, z: 0, len: 9, yaw: 1.57, h: 2, tint: T.white }),
  ];
  const ew = [[-700, -10], [-200, -4], [-112, 0], [-70, -2], [-30, -4], [-18, 22], [0, 23], [20, 22], [52, 20], [84, 18], [130, 14], [700, 20]], ns = [[-30, -700], [16, -200], [18, -112], [19, -62], [20, -36], [14, -20], [-8, -19], [-30, -4]], sth = [[0, 23], [-6, 60], [-12, 110], [-30, 300], [-80, 700]], se = [[52, 20], [72, 60], [90, 98], [200, 260], [500, 700]];
  return {
    flats: flatsFor(homes).concat([{ x: 0, z: 0, r: 70 }]), roads: [{ w: 7, paved: true, pts: ew }, { w: 6, paved: true, pts: ns }, { w: 5, pts: sth }, { w: 4.6, pts: se }], tone: [1.08, 0.97, 0.84], fields: [],
    aprons: [{ x: -49, z: -34, w: 38, d: 46 }, { x: 50, z: 43, w: 32, d: 22 }, { x: 0, z: 0, w: 30, d: 30 }, { x: 38, z: -26, w: 32, d: 24 }, { x: -40, z: 32, w: 32, d: 24 }, { x: 9, z: 42, w: 24, d: 20 }],
    buildings: homes, foot: ring(104, 4, 40, 75, 118, 150, 186, 222, 276, 318),
    drive: [[[-112, 0], [-70, -2], [-30, -4]], [[18, -112], [19, -62], [20, -36], [14, -20]], [[130, 14], [84, 18], [52, 20], [20, 22]], [[-12, 110], [-6, 60], [0, 23]], [[90, 98], [72, 60], [52, 20], [20, 22]]],
    squad: SQUAD, lz: [9, 42], cars: [[14, -13, 0.1], [48, -13, 1.6], [30, -13, 1.5], [-28, 22, 1.5], [-52, 21, 1.6], [-66, 24, 0.2], [16, 56, 0.4], [60, 14, 1.2]], stalls: [], poles: [[[-108, 7], [-78, 5], [-50, 4], [-22, 28], [8, 28.5], [38, 27.5], [70, 25], [112, 21]], [[26, -108], [26, -80], [26, -52]]],
    trees: { n: 34, palm: 0.6 }, start: 'start_depot', env: { dust: 1, view: 1 },
  };
}

export const MAPS = {
  village: { name: 'VILLAGE', sub: 'Clear evening', text: 'Copper Two is trapped in a village house. Hold until the helicopter gets them out.', make: village },
  river: { name: 'RIVER FARM', sub: 'Night, rain', text: 'Copper Two is stuck in a farmhouse. Attackers from the north have to cross two causeways.', make: river },
  depot: { name: 'FUEL DEPOT', sub: 'Dust storm', text: 'Copper Two is holed up in the depot office. Fuel tanks blow when you hit them.', make: depot },
};
