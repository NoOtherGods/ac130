import { rand } from '../engine/util.js';

// Ambushes for a route nobody wrote by hand: a budget per stop that grows with the level.
export function ambushes(stops, tier) {
  const W = [], V = tier.veh, n = stops.length; for (let i = 0; i < n - 1; i++) {
    const deck = [{ truck: 1, say: 'wave_truck' }]; if (V > 1) deck.push({ tech: 1, say: 'wave_tech' }, { chop: 1, say: 'chop_in' }); if (V > 2 && i > 1) deck.push({ apc: 1, say: 'armor' }); deck.sort(() => Math.random() - 0.5);
    W.push({ when: i, t: rand(1, 4), foot: 3 + (i > 0 ? 1 : 0) + (i > 2 ? 1 : 0), say: 'amb_trees' }); if (i) W.push({ when: i, t: rand(8, 13), ...deck[0] }, { when: i, t: rand(15, 21), foot: 4, b: 'near', say: 'amb_barn', rocket: tier.rocket && i > 1 ? 1 : 0 }); if (i > 1 && deck[1]) W.push({ when: i, t: rand(20, 26), ...deck[1] }); if (i && tier.garr && i % 2 === 0) W.push({ when: i, t: 10, garr: 2 }); W.push({ when: i + 0.5, t: 2, foot: 3, say: i === n - 2 ? 'last_dash' : undefined });
  } return W;
}
// Cover beside a building: a wall to stand along, on whichever side is open. null when there is none.
export function beside(G, b, from) {
  const o = 1.7, L = [[0, b.hz + o, -b.yaw], [0, -b.hz - o, -b.yaw], [b.hx + o, 0, Math.PI / 2 - b.yaw], [-b.hx - o, 0, Math.PI / 2 - b.yaw]].map(([x, z, a]) => ({ ...b.toWorld(x, 0, z), a })).filter((p) => Math.hypot(p.x, p.z) < 104 && !G.nav.blocked(p.x, p.z) && ![-3, 3].some((d) => G.nav.blocked(p.x + Math.cos(p.a) * d, p.z + Math.sin(p.a) * d)));
  if (!L.length) return null; return from ? L.sort((p, q) => Math.hypot(p.x - from.x, p.z - from.z) - Math.hypot(q.x - from.x, q.z - from.z))[0] : L[(Math.random() * L.length) | 0];
}
const stand = (G, i, name, more) => { const b = G.structures.list[i]; return { ...(beside(G, b) || { x: b.x + b.R + 2, z: b.z, a: 0 }), name, min: 22, ...more }; };

// Turns a mission's kind into stops, a time limit and what is waiting on the way.
export function planFor(def, G, tier) {
  G.nav.rebuild(); const push = G.map.push && { ...G.map.push, stops: G.map.push.stops.map((s) => ({ ...s })) };
  if (def.kind === 'walk') return { ...push, vary: true };
  if (def.kind === 'back') { const s = push.stops.reverse().map(({ say, ...o }, i) => ({ ...o, min: i ? 26 : 16 })); s.at(-1).name = 'THE ROAD'; return { limit: 390, ease: 0.62, stops: s, vary: true, waves: ambushes(s, tier) }; }
  if (def.kind === 'taste') { const s = push.stops.slice(0, 3); s[0].min = 8; s[1].min = 40; return { limit: 170, stops: s, vary: true, waves: ambushes(s, tier) }; }
  if (def.kind === 'hostage') { const [x, z] = G.map.lz, s = [{ x: -92, z: -16, a: 1.57, name: 'ROAD', min: 12 }, stand(G, 8, 'FIRST HOUSE'), stand(G, 3, 'SECOND HOUSE'), stand(G, 2, 'THE HOSTAGES', { hostages: true, min: 12 }), { x: x - 9, z: z + 1, a: 1.2, name: 'LANDING ZONE' }]; return { limit: 330, stops: s, house: 2, waves: ambushes(s, tier) }; }
  if (def.kind === 'convoy') return { limit: 330, speed: 2.6, road: [[-112, 0], [-70, -2], [-30, -4], [-18, 22], [0, 23], [20, 22], [52, 20], [84, 18], [108, 16]], blocks: [78, 146, 202], stops: [], gen: (s) => ambushes(s, tier) };
  return null;
}
