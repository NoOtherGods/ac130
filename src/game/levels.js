// The skill curve. Each level adds a new problem on top of the last one.
// n: how many men; hurt: how hard their fire bites; civ: bystanders about at once; id: contacts must be looked at before the
// sensor names them; veh: 1 trucks, 2 gun trucks and helicopters, 3 armour; smoke, smart, split, spread: how they fight;
// sam, close: seconds between missile teams and danger-close calls (0 never).
export const TIERS = [
  { name: 'GREEN', add: 'Open targets', text: 'Everyone in an orange box is an enemy. Learn the guns.', n: 0.75, hurt: 0.6, civ: 0, id: 0, veh: 1, rocket: 0, garr: 0, smoke: 0, smart: 0, split: 0, spread: 0, sam: 0, close: 0, speed: 1 },
  { name: 'STEADY', add: 'People live here', text: 'Some of them are farmers. A white box means unknown: hold your crosshair on it until the sensor names it. Hit civilians three times and you are done.', n: 0.9, hurt: 1.7, civ: 4, id: 1, veh: 2, rocket: 0, garr: 0, smoke: 0, smart: 0, split: 0, spread: 0.15, sam: 0, close: 0, speed: 1 },
  { name: 'HARD', add: 'They shoot back', text: 'They spread out, throw smoke, and carry missiles. When you hear the tone, hit FLARES. Kill the missile man first and he never fires.', n: 1, hurt: 1.8, civ: 4, id: 1, veh: 2, rocket: 1, garr: 1, smoke: 1, smart: 0, split: 0, spread: 0.5, sam: 46, close: 0, speed: 1.05 },
  { name: 'SEVERE', add: 'Danger close', text: 'They hide while your big gun is up and run while it loads. They come from two sides. When the squad calls danger close, they are braced: shoot right on the mark.', n: 1.1, hurt: 1.7, civ: 5, id: 1, veh: 3, rocket: 1, garr: 1, smoke: 1, smart: 1, split: 1, spread: 0.6, sam: 40, close: 48, speed: 1.1 },
  { name: 'NIGHTMARE', add: 'All of it at once', text: 'Everything they have, faster and closer together.', n: 1.18, hurt: 1.4, civ: 6, id: 1, veh: 3, rocket: 1, garr: 1, smoke: 1, smart: 1, split: 1, spread: 0.8, sam: 28, close: 36, speed: 1.2 },
];
const NIGHT = { night: true, view: 1 };

// kind: hold a house, walk the squad, drive a convoy, rescue hostages, or hold a bridge. tier is 0 to 4.
export const CAMPAIGN = [
  { id: 'first', name: 'FIRST LIGHT', map: 'village', kind: 'hold', tier: 0, len: 170, chapter: 'CHAPTER 1: OVERHEAD', text: 'Copper Two is trapped in a village house. Keep them alive until the helicopter comes.' },
  { id: 'farm', name: 'COLD FARM', map: 'farm', kind: 'walk', tier: 1, chapter: 'CHAPTER 1: OVERHEAD', text: 'Their truck is dead. Walk four men across a farm at night, and mind the people who live there.' },
  { id: 'river', name: 'HIGH WATER', map: 'river', kind: 'hold', tier: 1, len: 230, chapter: 'CHAPTER 2: THE VALLEY', text: 'A farmhouse by the river, in the rain. Farmers are getting out while attackers are getting in.' },
  { id: 'convoy', name: 'FUEL RUN', map: 'depot', kind: 'convoy', tier: 2, chapter: 'CHAPTER 2: THE VALLEY', text: 'Three trucks through a dust storm. Clear the roadblocks without hitting the trucks behind them.' },
  { id: 'hostage', name: 'THREE DOORS DOWN', map: 'village', kind: 'hostage', tier: 2, env: NIGHT, chapter: 'CHAPTER 3: NIGHT WORK', text: 'Three hostages in a village building. Walk the squad in, and do not put a shell in that building.' },
  { id: 'bridge', name: 'THE BRIDGE', map: 'river', kind: 'bridge', tier: 3, len: 240, chapter: 'CHAPTER 3: NIGHT WORK', text: 'Two bridges. Relief needs the east one. The west one you can drop with the big gun if you have to.' },
  { id: 'depot', name: 'LAST GALLON', map: 'depot', kind: 'hold', tier: 3, len: 270, chapter: 'CHAPTER 4: THE LONG WALK', text: 'The depot office, fuel tanks on every side, and they have worked out how long your gun takes to load.' },
  { id: 'walk', name: 'THE LONG WALK', map: 'farm', kind: 'back', tier: 4, env: { night: true, rain: 0, mist: 1.5, view: 1 }, chapter: 'CHAPTER 4: THE LONG WALK', text: 'Back across the farm, the whole way, through fog. Everybody left out there knows you are coming.' },
];
export const DEMOS = [
  { id: 'ladder', name: 'THE LADDER', map: 'village', kind: 'hold', tier: 0, stage: 42, len: 212, text: 'All five difficulty levels in one run, about three and a half minutes. Each one tells you what is new as it starts.' },
  { id: 'taste', name: 'PICK A LEVEL', map: 'farm', kind: 'taste', tier: 2, pick: true, text: 'A short walk at the difficulty you choose. About two minutes.' },
];
export const NAMES = ['REYES', 'OKORO', 'LINDQVIST', 'DOYLE', 'TAMURA', 'HALE', 'BRANDT', 'OSEI', 'KOVAC', 'MORROW', 'IBARRA', 'FENN', 'SATO', 'WREN', 'ADEYEMI', 'COLE', 'VARGA', 'NOLAN', 'PETRAKIS', 'STROUD', 'MBEKI', 'LARKIN', 'DUARTE', 'ROOK'];

// Campaign progress, kept in settings: missions done, best stars, who is still in the squad, who isn't.
export class Progress {
  constructor(G) { this.G = G; this.c = G.settings.camp ||= { done: 0, stars: {}, tour: 0, lost: [], used: 6, squad: NAMES.slice(0, 6).map((name) => ({ name, m: 0 })) }; }
  get tour() { return this.c.tour; }
  open(i) { return this.c.tour > 0 || i <= this.c.done; }
  // Win or lose, only a finished mission counts. The dead are replaced by men on their first job.
  finish(def, r) {
    const c = this.c, i = CAMPAIGN.findIndex((d) => d.id === def.id); if (i < 0 || !r.win) return; c.done = Math.max(c.done, i + 1); c.stars[def.id] = Math.max(c.stars[def.id] || 0, r.stars);
    c.squad = c.squad.map((s, k) => { if (r.fallen.includes(s.name)) { c.lost.push(s.name); if (c.lost.length > 40) c.lost.shift(); return { name: NAMES[c.used++ % NAMES.length], m: 0 }; } return k < r.size ? { ...s, m: s.m + 1 } : s; });
    if (def.id === CAMPAIGN.at(-1).id) c.tour++; this.G.save();
  }
}
