// Every number worth tuning lives here.
export const CFG = {
  mapSize: 240,          // deformable terrain, metres
  aimRadius: 112,        // how far from map centre the gunner may look
  plane: { radius: 250, altitude: 185, period: 105 },
  zooms: [22, 11, 5.5],  // vertical FOV in degrees
  zoomNames: ['1x', '2x', '4x'],
  physics: { step: 1 / 60, maxSub: 2, gravity: -9.81 },
  caps: { chunks: 110, rubble: 420, bits: 420, particles: 900, ragdolls: 9, corpses: 48 },
  soundDelay: 0.42,      // fraction of true speed-of-sound delay
  guns: {
    g25:  { id: 'g25',  name: '25MM',  rounds: 60, rate: 0.082, reload: 3.2, speed: 720, spread: 1.0,
            blast: 2.4, kill: 1.5, damage: 70, carve: 0.62, push: 4, crater: 0, shake: 0.10, auto: true },
    g40:  { id: 'g40',  name: '40MM',  rounds: 5,  rate: 0.34,  reload: 3.4, speed: 330, spread: 0.7,
            blast: 7.5, kill: 3.6, damage: 190, carve: 1.55, push: 9, crater: 0.55, shake: 0.35, auto: true },
    g105: { id: 'g105', name: '105MM', rounds: 1,  rate: 0.5,   reload: 6.0, speed: 235, spread: 0,
            blast: 17, kill: 9, damage: 900, carve: 3.9, push: 17, crater: 1.7, shake: 1.0, auto: false },
    // enemy weapon: same blast code, not selectable
    rocket: { id: 'rocket', name: 'ROCKET', blast: 4, kill: 1.6, damage: 60, carve: 1.25, push: 7, crater: 0.3, shake: 0 },
  },
  dangerClose: { g25: 9, g40: 17, g105: 30 },
  // Quality tiers; the governor walks down this list when frames are late.
  tiers: [
    { name: 'HIGH', scale: 1.6, msaa: 4, shadow: 2048, shadowEvery: 1, bloom: true,  fx: 1.0 },
    { name: 'MED',  scale: 1.3, msaa: 4, shadow: 1024, shadowEvery: 2, bloom: true,  fx: 0.75 },
    { name: 'LOW',  scale: 1.1, msaa: 2, shadow: 1024, shadowEvery: 3, bloom: true,  fx: 0.55 },
    { name: 'MIN',  scale: 0.85, msaa: 0, shadow: 512, shadowEvery: 4, bloom: false, fx: 0.4 },
  ],
};
