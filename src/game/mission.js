import { CFG } from '../config.js';
import { SIDE } from './soldiers.js';
import { rand, rsym, clamp, pick } from '../engine/util.js';
import { beaten } from './panic.js';
import { Escort } from './escort.js';
import { Convoy, Rescue } from './escort2.js';
import { planFor } from './plans.js';
import { NAMES, TIERS } from './levels.js';

// time (s) → what arrives. n men on foot from `from` sides, plus vehicles.
const STORY = [ // few men, each group worth a shell
  { t: 6, foot: 4, from: 1, say: 'wave_foot' }, { t: 36, foot: 5, from: 1, say: 'wave_foot' }, { t: 64, foot: 3, from: 1, truck: 1, say: 'wave_truck' }, { t: 94, foot: 5, from: 1, tech: 1, say: 'wave_tech' },
  { t: 122, foot: 7, from: 2, rocket: 1, garr: 2, say: 'wave_foot' }, { t: 150, foot: 4, from: 1, truck: 1, chop: 1, say: 'wave_truck' }, { t: 180, foot: 7, from: 2, tech: 1, rocket: 1, garr: 2, say: 'wave_tech' }, { t: 208, foot: 5, from: 1, truck: 1, apc: 1, say: null }, { t: 236, foot: 8, from: 3, truck: 1, tech: 1, rocket: 2, garr: 3, say: 'wave_big' },
];
const FINAL = { foot: 6, from: 2, truck: 1, tech: 1, rocket: 1, garr: 2, say: null }; // everything they have left, while the helicopter is in
const BITE = 7; // few men, so each one hurts
const LENGTH = 270;
const W = (k, v) => (G) => { G.weapons.mods[k] += v; };
export const UPGRADES = {
  reload: { name: 'FASTER RELOAD', text: 'All guns reload 20% quicker', apply: (G) => { G.weapons.mods.reload *= 0.8; } },
  blast: { name: 'BIGGER BLAST', text: 'All shells hit 15% wider', apply: (G) => { G.weapons.mods.blast *= 1.15; } },
  house: { name: 'TOUGHER HOUSE', text: 'Sandbags: 30% less damage, full repair', apply: (G) => { G.mission.armor *= 0.7; G.house.tough += 0.35; G.mission.repair(1); } },
  mags: { name: 'BIGGER MAGAZINES', text: 'Half again as many rounds, one more 105mm', apply: (G) => { W('mags', 1)(G); for (const id of G.weapons.ids) if (!G.weapons.state[id].reload) G.weapons.state[id].ammo = G.weapons.rounds(id); } },
  men: { name: 'REINFORCEMENTS', text: 'Lost men are replaced, wounds patched', ok: (M) => M.men < 6, apply: (G) => G.mission.reinforce() },
  strike: { name: 'AIR STRIKE', text: 'Six bombs on your crosshair, once', apply: (G) => { G.weapons.strikes++; } },
  burn: { name: 'FIRE SHELLS', text: '40mm hits leave burning ground', max: 3, apply: W('burn', 1) },
  air: { name: 'AIRBURST SHELLS', text: '40mm kills behind walls and cover', max: 1, apply: W('air', 1) },
};

export class Mission {
  constructor(G) { this.G = G; this.live = false; this.state = 'idle'; G.bus.on('blast', (b) => this.onBlast(b)).on('fire', (f) => this.onFire(f)).on('death', (d) => this.onDeath(d)).on('collapse', (c) => this.onCollapse(c)).on('landed', () => this.board()).on('ran', () => { if (this.live) this.stats.ran++; }).on('tank', (b) => { const y = b.y + 2; if (this.live) G.radio.say('tank'); G.combat.detonate(b.x, y, b.z, 'g105', { kind: 'building' }, this.live ? 'player' : 'enemy'); for (let i = 0; i < 3; i++) G.fx.fire(b.x + rsym(b.hx), b.y + 0.5, b.z + rsym(b.hz), 3, rand(35, 60)); }); }

  // One of the five levels, a little harder again on each new tour.
  setTier(i, tour = 0) { this.level = clamp(i, 0, TIERS.length - 1); const t = TIERS[this.level]; this.tier = { ...t, n: t.n * (1 + 0.12 * tour), hurt: this.def?.kind === 'endless' ? 1 : t.hurt * (1 + 0.12 * tour), speed: t.speed * (1 + 0.03 * tour) }; }
  crewOf(k) { return this.crew[k]; }
  // For the screen: 0 fine, 1 down, 2 dead.
  roster() { return this.crew.slice(0, this.size).map((c, k) => ({ name: c.name, st: this.fallen.includes(c.name) ? 2 : this.escort?.names ? this.escort.names(k) : this.G.soldiers.list.some((s) => s.name === c.name && s.hurt) ? 1 : 0 })); }
  pins() { const out = [], c = this.G.close.on; if (!this.live) return out; this.escort?.pins?.(out); for (const b of this.bridges) if (!b.down) out.push({ x: b.x, y: 3, z: b.z, text: `${b.name} ${Math.max(0, Math.ceil(b.hp))}%`, cls: b.keep ? 'safe' : 'plain' }); if (c) out.push({ x: c.x, y: 1, z: c.z, text: `DANGER CLOSE, HIT HERE ${Math.ceil(c.t)}`, cls: 'hot' }); return out; }
  cutAhead(v) { return this.bridges.some((b) => b.down && Math.hypot(v.x + Math.sin(v.yaw) * 7 - b.x, v.z + Math.cos(v.yaw) * 7 - b.z) < 9); }
  truckLost(v) { const c = v.crew2 || []; for (const k of c) this.fallen.push(this.crew[k].name); this.G.radio.say('truck_lost'); }
  hitBridge(b, r) { // r: what landed. Enough of it and the road is in the river.
    if (b.down || r.id === 'g25') return; const d = Math.hypot(r.x - b.x, (r.z - b.z) * 0.7); b.hp -= r.id === 'g105' ? (d < 9 ? 55 : d < 16 ? 12 : 0) : d < 6 ? 13 : 0; if (b.hp > 0) { if (b.keep && d < 16 && b.hp < 60) this.G.radio.say('bridge_careful'); return; }
    const G = this.G; b.down = true; for (let n = 0; n < 2; n++) for (const o of [-6, -2, 2, 6]) G.terrain.crater(b.x, b.z + o, 5.2, 3); G.fx.splash(b.x, b.z, 'g105'); G.fx.dust(b.x, 1, b.z, 6, 10, 0.6); G.nav.cuts.push({ x: b.x, z: b.z, r: 7.5 }); G.nav.dirty = true; if (b.keep) this.finish(false, 'lose_bridge'); else G.radio.say('bridge_down', { delay: 1 });
  }

  start(arg) {
    const G = this.G, def = this.def = typeof arg === 'string' ? { id: 'free', kind: arg === 'endless' ? 'endless' : G.map.push ? 'walk' : 'hold', tier: arg === 'endless' ? 0 : G.settings.tier ?? 1 } : arg, mode = def.kind === 'endless' ? 'endless' : 'story', camp = !!def.chapter, tour = camp ? G.progress.tour : 0;
    this.setTier(def.tier + (tour ? 1 : 0), tour); this.len = def.len || LENGTH; this.crew = camp ? G.progress.c.squad : NAMES.slice(0, 6).map((name) => ({ name, m: 0 })); this.fallen = []; this.stage = -1; this.relief = null; G.nav.cuts.length = 0; for (const b of G.structures.list) b.sacred = false;
    this.bridges = def.kind === 'bridge' ? [{ x: -24.8, z: -36, name: 'WEST BRIDGE', hp: 100 }, { x: 49.2, z: -35, name: 'EAST BRIDGE', hp: 100, keep: true }] : []; this.foots = def.kind === 'bridge' ? G.map.foot.slice(5) : G.map.foot; this.roads = def.kind === 'bridge' ? G.map.drive.slice(0, 2) : G.map.drive; this.mode = mode; this.t = 0; this.next = 0; this.wave = 0; this.queue = []; this.rockets = []; this.integrity = 100; this.armor = 1; this.speed = 1; this.stats = { kills: 0, ran: 0, vehicles: 0, ff: 0, waves: 0, civ: 0, strikes: 0, calls: 0 }; this.said = {}; this.resting = 0; this.trickle = 14; this.endT = 0; this.levels = {}; this.sacred = 0; this.phase = 'hold'; this.aboard = 0;
    for (const k of ['combat', 'soldiers', 'vehicles', 'structures', 'debris', 'terrain', 'props', 'fx', 'weapons', 'radio', 'plane', 'helo', 'choppers', 'air', 'close', 'civs', 'replay']) G[k].reset(); G.house = G.structures.list.find((b) => b.isHouse); const plan = planFor(def, G, this.tier); this.escort = plan ? new (def.kind === 'convoy' ? Convoy : def.kind === 'hostage' ? Rescue : Escort)(this, plan) : null; if (def.kind === 'taste') { G.air.t = 12; G.close.t = 16; } G.house = this.escort ? this.escort.anchor : G.structures.list.find((b) => b.isHouse); G.nav.goal = G.house; G.nav.route.goal = null; this.size = this.escort ? 4 : 6; G.house.tough = 1.35; G.nav.dirty = true; G.nav.wait = 0; this.nav0 = true;
    if (!this.escort) G.map.squad.forEach((_, i) => this.post(i)); if (G.map.env?.view !== undefined && G.view.mode !== G.map.env.view) G.view.setMode(G.map.env.view);
    this.live = true; this.state = 'play'; if (this.escort) { this.escort.start(); const a = this.escort.anchor; G.plane.aim.set(a.x, 0, a.z); G.radio.say({ walk: 'start_farm', convoy: 'start_convoy', hostage: 'start_host', back: 'start_back' }[def.kind] || 'start_farm', { all: true, delay: 0.4 }); if (def.kind === 'walk' || def.kind === 'taste') G.radio.say(this.tier.id ? 'brief_id' : 'brief_farm', { delay: 9 }); } else if (mode === 'story') { G.radio.say(def.kind === 'bridge' ? 'start_bridge' : G.map.start || 'start', { all: true, delay: 0.4 }); G.radio.say(this.tier.id ? 'brief_id' : 'brief', { delay: 11 }); } else { G.radio.say('endless', { all: true }); this.resting = 5; }
  }
  post(i) { const G = this.G, [x, y, z] = G.map.squad[i], p = G.house.toWorld(x, y + 0.05, z); return G.soldiers.spawn(SIDE.FRIEND, p.x, p.z, { y: p.y, yaw: Math.atan2(p.x - G.house.x, p.z - G.house.z), stance: i < 4 ? 1 : 0, blink: i * 0.21, build: 1, post: i, name: this.crew[i].name, vet: this.crew[i].m }); }
  reinforce() { const have = this.G.soldiers.list.filter((s) => s.side === SIDE.FRIEND); for (const s of have) { s.hp = 100; s.hurt = false; s.falls = 0; } this.fallen = []; for (let i = 0; i < 6; i++) if (!have.some((s) => s.post === i)) this.post(i); this.G.radio.say('reinforce'); }
  get left() { return Math.max(0, (this.escort ? this.escort.plan.limit : this.len) - this.t); }
  get men() { return this.escort?.crew ?? this.G.soldiers.count(SIDE.FRIEND) + (this.aboard || 0); }
  get hostiles() { return this.G.soldiers.list.reduce((n, s) => n + (s.side === SIDE.ENEMY && !beaten(s) ? 1 : 0), 0) + this.G.vehicles.alive() + this.G.choppers.alive() + (this.queue?.reduce((n, q) => n + q.n, 0) || 0); }

  launch(w) {
    const G = this.G, T = this.tier; if (this.mode === 'story') { w = { ...w }; w.foot = Math.max(3, Math.round(w.foot * T.n)); if (T.veh < 3) { if (w.apc) w.tech = (w.tech || 0) + 1; w.apc = 0; } if (T.veh < 2) { if (w.tech || w.chop) w.truck = Math.max(1, w.truck || 0); w.tech = w.chop = 0; } if (!T.rocket) w.rocket = 0; if (!T.garr) w.garr = 0; } if (T.split) w.from = Math.max(2, w.from);
    const sides = [...this.foots].sort(() => Math.random() - 0.5); if (T.split && sides.length > 1) sides.splice(1, 0, sides.splice(sides.reduce((a, p, i) => (i && Math.hypot(p[0] - sides[0][0], p[1] - sides[0][1]) > Math.hypot(sides[a][0] - sides[0][0], sides[a][1] - sides[0][1]) ? i : a), 1), 1)[0]); this.wave++; this.stats.waves = this.wave; for (let i = 0; i < w.from; i++) this.queue.push({ kind: 'foot', p: sides[i], n: Math.round(w.foot / w.from), t: i * 2.5, rocket: i < (w.rocket || 0) ? 1 : 0, j: 13 + T.spread * 8 });
    if ((w.rocket || 0) > w.from) this.queue[this.queue.length - 1].rocket++; const roads = [...this.roads].sort(() => Math.random() - 0.5); let r = 0; for (const k of ['truck', 'tech', 'apc']) for (let i = 0; i < (w[k] || 0); i++) this.queue.push({ kind: k, p: roads[r++ % roads.length], n: 1, t: 1 + r * 3 });
    if (w.chop) for (let i = 0; i < w.chop; i++) { const p = this.dropZone(); if (p) this.queue.push({ kind: 'chop', p, n: 1, t: 5 + i * 9, say: 'chop_in' }); } if (w.apc) G.radio.say('armor', { delay: 6 });
    if (w.garr) this.queue.push({ kind: 'garr', n: 1, men: w.garr, t: 7 });
    if (w.say) G.radio.say(w.say); G.bus.emit('wave', this.wave);
  }
  endlessWave() { const n = this.wave + 1; this.stats.strikes = Math.max(0, this.stats.strikes - 1); const lv = Math.min(4, (n - 1) / 3 | 0); if (lv !== this.level) { this.setTier(lv); if (lv) this.G.bus.emit('level', lv); } this.speed = Math.min(1.5, 1 + n * 0.035); return { foot: Math.min(30, Math.round(3 + n * 1.5)), from: Math.min(5, 1 + (n >> 1)), truck: Math.min(3, n >> 1), tech: Math.min(3, ((n + 1) / 3) | 0), rocket: Math.min(4, n >> 1), chop: n > 3 && n % 3 === 1 ? 1 + (n > 9) : 0, apc: n > 5 && n % 3 === 0 ? Math.min(2, n / 6 | 0) : 0, garr: n > 2 ? Math.min(5, 1 + (n >> 2)) : 0, say: n % 5 === 0 ? 'wave_big' : n % 3 === 2 ? 'wave_tech' : n % 2 === 0 ? 'wave_truck' : 'wave_foot' }; }

  dropZone() { const G = this.G, H = G.house; for (let i = 0; i < 60; i++) { const a = rand(6.28), r = rand(30, 58), x = H.x + Math.cos(a) * r, z = H.z + Math.sin(a) * r; if (Math.hypot(x, z) < 95 && !G.nav.blocked(x, z) && !G.structures.list.some((b) => Math.hypot(x - b.x, z - b.z) < b.R + 7)) return [x, z]; } return null; }
  update(dt) {
    const G = this.G; this.moveRockets(dt); if (!this.live) { if (this.endT > 0 && (this.endT -= dt) <= 0) G.bus.emit('result', this.result); return; } this.t += dt;
    if (this.escort) { this.escort.update(dt); if (!this.live) return; const lim = this.escort.plan.limit; if (this.t > lim / 2) this.once('time_half'); if (this.left < 60) this.once(this.def.kind === 'walk' ? 'time_min' : 'time_min2'); if (this.left <= 0) return this.finish(false, 'lose_time'); }
    else if (this.mode === 'story') { if (this.def.stage) this.ladder(); else while (this.next < STORY.length && this.t >= STORY[this.next].t && STORY[this.next].t < this.len - 22) this.launch(STORY[this.next++]); if (this.t > this.len / 2) this.once('half'); if (this.left < 60) this.once('minute'); if (this.left <= 0) this.extraction(); }
    else if (this.resting > 0) { if ((this.resting -= dt) <= 0) this.launch(this.endlessWave()); }
    else if (this.hostiles === 0) { this.stats.cleared = this.wave; G.radio.say('clear'); this.resting = 1e9; this.repair(0.25); G.bus.emit('upgrade'); }
    // stragglers keep the gunner busy between waves
    if ((this.trickle -= dt) <= 0 && this.wave > 0 && !(this.resting > 0)) { this.trickle = rand(28, 42); if (this.mode === 'story' && !this.escort) this.queue.push({ kind: 'foot', p: pick(this.foots), n: 2, t: 0 }); }
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const q = this.queue[i]; if ((q.t -= dt) > 0) continue; if (q.kind === 'garr') { this.garrison(q.men); this.queue.splice(i, 1); continue; } if (q.kind === 'chop') { if (!G.choppers.call(q.p[0], q.p[1])) { q.t = 3; continue; } if (q.say) G.radio.say(q.say); this.queue.splice(i, 1); continue; } if (q.kind === 'foot') { q.t = rand(0.25, 0.8); const s = G.soldiers.spawn(SIDE.ENEMY, q.p[0] + rsym(q.j ?? 13), q.p[1] + rsym(q.j ?? 13), { rocket: q.rocket > 0, speed: this.speed }); if (!s) { q.t = 1; continue; } if (q.rocket) q.rocket--; } else if (!G.vehicles.spawn(q.kind, q.p)) { q.t = 2; continue; } if (--q.n <= 0) this.queue.splice(i, 1);
    }
    if (this.stats.strikes >= 3) return this.finish(false, 'lose_civ'); if (this.stats.ff >= (this.escort ? 2 : 3)) return this.finish(false, 'lose_ff'); if (this.men === 0) return this.finish(false, 'lose_house'); if (this.escort) return;
    let near = 0; for (const s of G.soldiers.list) if (s.side === 0 && s.dist < 7) near++; if (near > 1) G.radio.say('near_house'); if (this.integrity < 60) this.once('house_60'); if (this.integrity < 30) this.once('house_30');
    if (this.integrity <= 0) return this.finish(false, 'lose_house');
  }
  // The demo that climbs: a new level every stretch, with something to show it off.
  ladder() {
    const G = this.G, k = Math.min(TIERS.length - 1, this.t / this.def.stage | 0); if (k > this.stage) { this.stage = k; this.setTier(k); this.half = false; this.integrity = Math.min(100, this.integrity + 45); if (k === 2) G.air.t = 5; if (k === 3) G.close.t = 7; if (k === 4) { G.air.t = 9; G.close.t = 15; } G.bus.emit('level', k); this.launch({ foot: 4 + k, from: 1 + (k > 2), truck: k === 0 || k === 4 ? 1 : 0, tech: k === 1 || k > 2 ? 1 : 0, rocket: k > 1 ? 1 : 0, say: 'wave_foot' }); }
    else if (!this.half && this.t % this.def.stage > this.def.stage * 0.48) { this.half = true; this.launch({ foot: 4 + k, from: 1 + (k > 1), truck: k === 1 || k === 2 ? 1 : 0, chop: k === 1 || k === 4 ? 1 : 0, apc: k === 3 ? 1 : 0, garr: k > 1 ? 2 : 0, say: null }); }
  }
  // Fighters slip into a building within range of the house.
  garrison(n) {
    const G = this.G, H = G.house, held = new Set(G.soldiers.list.map((s) => s.perch)), L = G.structures.list.filter((b) => b.spec.roof && b !== H && !held.has(b) && b.count > b.total * 0.72 && Math.hypot(b.x - H.x, b.z - H.z) < 74).sort((a, b) => Math.hypot(a.x, a.z) * rand(0.6, 1.4) - Math.hypot(b.x, b.z) * rand(0.6, 1.4));
    for (const b of L) if (G.soldiers.garrison(b, n, Math.hypot(b.x - G.plane.aim.x, b.z - G.plane.aim.z) > 30)) { G.radio.say('garrison', { delay: 2.5 }); return b; } return null;
  }
  onCollapse(c) { if (c.voxels < 110) return; const G = this.G; let n = 0; for (const s of [...G.soldiers.list]) if (s.perch === c.building && Math.random() < 0.9) { G.soldiers.kill(s, rsym(2), 1, rsym(2)); n++; } if (n && this.live) G.radio.say('garrison_down', { delay: 1 }); }

  // The clock runs out: the helicopter comes in under fire, the squad runs for it.
  extraction() {
    const G = this.G; if (this.bridges.length) { if (!this.relief) { this.phase = 'relief'; G.radio.say('relief'); this.launch(FINAL); this.relief = [0, -13].map((d) => G.vehicles.spawn('truck', G.map.drive[1], { friend: true, d, load: 0, off: 0, cruise: 8.5, hp: 700 })).filter(Boolean); } const L = this.relief.filter((v) => !v.dead); if (!L.length) return this.finish(false, 'lose_convoy'); if (Math.hypot(L[0].x - G.house.x, L[0].z - G.house.z) < 36 || L[0].end) this.finish(true, 'win_bridge'); return; }
    if (this.phase === 'hold') { this.phase = 'inbound'; G.radio.say('final'); this.launch(FINAL); G.helo.call(); }
    else if (this.phase === 'boarding' && G.soldiers.count(SIDE.FRIEND) === 0 && this.aboard) { this.phase = 'leaving'; G.helo.leave(); }
    else if (this.phase === 'leaving' && G.helo.t > 4) this.finish(true, 'win');
  }
  board() {
    if (!this.live || this.escort) return; const G = this.G, H = G.house, [x, z] = G.map.lz, door = H.toWorld(0, 0, H.hz + 1.2), side = x >= 0 ? 8.6 : -7.6; this.phase = 'boarding'; G.radio.say('landed'); let i = 0;
    for (const s of G.soldiers.list) if (s.side === SIDE.FRIEND) s.hurt = false, s.go = [{ wait: 0.6 + i++ * 1.3 }, { x: H.x, z: H.z, roof: true }, { door }, { x: side, z: 13.5 }, { x: side, z: 17 }, { x: x + (x < side ? 1.8 : -1.8), z: z - 1 }];
  }
  boarded(s) { if (!s.hostage) this.aboard++; this.escort?.boarded?.(s); }
  heloDown() { if (this.live) this.finish(false, 'lose_helo'); }
  once(k) { if (!this.said[k]) { this.said[k] = 1; this.G.radio.say(k); } }
  repair(f) { this.integrity = Math.min(100, this.integrity + (100 - this.integrity) * f + (f < 1 ? 10 : 0)); if (this.integrity > 60) this.said.house_60 = this.said.house_30 = 0; }
  offers() { return Object.keys(UPGRADES).filter((k) => (UPGRADES[k].ok?.(this) ?? true) && (this.levels[k] || 0) < (UPGRADES[k].max || 9)).sort(() => Math.random() - 0.5).slice(0, 3); }
  pickUpgrade(k) { UPGRADES[k].apply(this.G); this.levels[k] = (this.levels[k] || 0) + 1; this.resting = 3.5; }

  // Small-arms fire on the house. The weaker the walls, the more rounds find someone.
  incoming(src, power) {
    if (!this.live) return; if (this.escort) { this.escort.hit(src, power); for (let i = 0; i < 4; i++) this.G.audio.world('gun', src, this.G, { gain: 0.2, rate: power > 2 ? 0.7 : 1.1, delay: i * 0.09 }); return; } if (this.G.helo.hot && Math.random() < 0.5) { this.G.helo.hit(0.5 * power); power *= 0.5; } power *= BITE * this.tier.hurt * (this.def.stage ? 0.7 : 1); power *= this.mode === 'story' ? 0.4 + 0.36 * clamp((this.t - 60) / 90, 0, 1) : 1 + this.wave * 0.09; this.integrity -= 0.21 * power * this.armor; if (Math.random() < 0.016 * power * (1.5 - this.integrity / 100) * this.armor) this.wound(26); const G = this.G; G.audio.world('gun', src, G, { gain: 0.22, rate: power > 2 ? 0.7 : 1.1 }); for (let i = 1; i < 4; i++) G.audio.world('gun', src, G, { gain: 0.18, rate: power > 2 ? 0.7 : 1.1, delay: i * 0.09 });
    if (Math.random() < 0.4) { const H = G.house, a = Math.atan2(src.x - H.x, src.z - H.z), r = 6; G.fx.emit(H.x + Math.sin(a) * r, rand(1, 6), H.z + Math.cos(a) * r, Math.sin(a) * 2, 1, Math.cos(a) * 2, { life: 0.9, size: 0.3, grow: 1.4, r: 0.5, g: 0.45, b: 0.37, a: 0.5, drag: 2, heat: 0.3 }); }
  }
  wound(d) { const f = this.G.soldiers.list.filter((s) => s.side === SIDE.FRIEND); if (!f.length) return; const s = pick(f); s.hp -= d; if (s.hp <= 0) this.G.soldiers.fell(s, rsym(1.5), 0.5, rsym(1.5), 'enemy'); }
  rocket(s) { if (!this.live) return; const G = this.G, H = G.house, y = s.y + 1.7, m = this.escort?.target(), t = m ? { x: m.x + rsym(3), y: (m.y || 0) + 0.4, z: m.z + rsym(3) } : H.toWorld(rsym(H.hx * 0.8), rand(1.5, H.h - 5), rsym(H.hz * 0.8)), l = Math.hypot(t.x - s.x, t.y - y, t.z - s.z); G.radio.say('rocket'); this.rockets.push({ x: s.x, y, z: s.z, dx: (t.x - s.x) / l, dy: (t.y - y) / l, dz: (t.z - s.z) / l, t: 0 }); G.audio.world('e25', s, G, { gain: 0.8, rate: 0.6 }); G.fx.dust(s.x, s.y + 1, s.z, 1.6, 3, 0.5); }
  moveRockets(dt) {
    if (!this.rockets) return; const G = this.G; for (let i = this.rockets.length - 1; i >= 0; i--) { const r = this.rockets[i], v = 42 * dt, nx = r.x + r.dx * v, ny = r.y + r.dy * v, nz = r.z + r.dz * v; r.t += dt; const h = r.t > 0.12 ? G.structures.raycast(r.x, r.y, r.z, nx, ny, nz) : null; if (h || ny < G.terrain.height(nx, nz) || r.t > 5) { this.rockets.splice(i, 1); if (r.t <= 5) { G.combat.detonate(h ? h.x : nx, h ? h.y : ny, h ? h.z : nz, 'rocket', { kind: h ? 'building' : 'ground' }, 'enemy'); if (h?.building === G.house && this.live) { this.integrity -= 5 * this.armor; if (Math.random() < 0.3) this.wound(40); } } continue; }
      r.x = nx; r.y = ny; r.z = nz; G.fx.sprite(nx, ny, nz, 0.7, 6, 3.6, 1.6, 1); G.fx.emit(nx, ny, nz, rsym(0.4), rsym(0.4), rsym(0.4), { life: 1.3, size: 0.3, grow: 1.3, r: 0.5, g: 0.48, b: 0.45, a: 0.45, heat: 0.6 }); }
  }

  friendGap(x, z) { const H = this.G.house; let m = this.escort ? 1e9 : Math.hypot(Math.max(0, Math.abs(H.lx(x, z)) - H.hx), Math.max(0, Math.abs(H.lz(x, z)) - H.hz)); for (const s of this.G.soldiers.list) if (s.side === SIDE.FRIEND) m = Math.min(m, Math.hypot(s.x - x, s.z - z)); return m; }
  onFire(f) { if (this.live && this.friendGap(f.x, f.z) < CFG.dangerClose[f.id] * this.G.weapons.mods.blast) this.G.bus.emit('danger', f); }
  onBlast(b) {
    if (!this.live || b.owner !== 'player') return; this.stats.vehicles += b.vehicles; if (b.civ) this.stats.strikes++; for (const r of this.bridges) this.hitBridge(r, b); if (!this.live) return; if ((this.sacred = (b.sacred || 0) + (this.sacred || 0)) > 60) return this.finish(false, 'lose_host'); else if (b.sacred > 4) this.G.radio.say('host_careful'); const h = this.G.helo; if (h.st !== 'off' && h.st !== 'down') { const d = Math.hypot(b.x - h.x, b.y - h.y - 2, b.z - h.z); if (d < b.blast * 0.6 + 2) { h.hit(b.id === 'g105' ? 70 : b.id === 'g40' ? 22 : 5); this.G.hud.hit('bad'); this.G.radio.say('danger'); } } if (b.house) this.integrity -= Math.min(b.id === 'g105' ? 24 : b.id === 'g40' ? 7 : 1, b.house * 0.09); if (b.kills || b.vehicles) this.G.hud.hit(''); if (b.friendly || b.civ) this.G.hud.hit('bad');
  }
  onDeath(d) { if (!this.live) return; if (d.side === SIDE.ENEMY) { this.stats.kills++; } else if (d.side === SIDE.CIVILIAN) { if (d.cause === 'player') { this.stats.civ++; this.G.radio.say('civ_kill'); } } else if (d.side === SIDE.FRIEND) { if (d.name) this.fallen.push(d.name); if (d.cause === 'player') this.stats.ff++; else this.G.radio.say('friendly_down', { m: d.name }); } }
  finish(win, key) {
    const G = this.G; if (!this.live) return; this.live = false; const men = Math.min(this.size, this.men); this.state = 'over'; this.queue.length = 0; G.radio.q.length = 0; G.radio.say(key, { all: true }); this.endT = win ? 6.5 : 5;
    for (const v of G.vehicles.list) v.rounds = 0; if (win) for (const s of [...G.soldiers.list]) if (s.side === 0) { s.st = 'dive'; s.t = 99; } if (!win && key === 'lose_house' && !this.escort && G.house.count) { const H = G.house; H.tough = 0.8; for (const o of [-4, 4]) { const p = H.toWorld(o, 1.5, 0); G.combat.detonate(p.x, p.y, p.z, 'g105', { kind: 'building' }, 'enemy'); } }
    this.result = { win, key, mode: this.mode, push: !!this.escort, size: this.size, ...this.stats, men, def: this.def, fallen: [...this.fallen], stars: win ? 1 + (this.stats.civ + this.stats.ff === 0) + (men === this.size) : 0, saved: this.escort?.saved, cleared: this.stats.cleared || 0 };
  }
}
