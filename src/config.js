// Every number worth tuning lives here.
export const CFG = {
  mapSize: 240,          // deformable terrain, metres
  aimRadius: 112,        // how far from map centre the gunner may look
  plane: { radius: 250, altitude: 185, period: 105 },
  zooms: [22, 11, 5.5],  // vertical FOV in degrees
  gunZoom: { g105: 0, g40: 1, g25: 2 }, // smaller gun, tighter view
  zoomNames: ['1x', '2x', '4x'],
  physics: { step: 1 / 60, maxSub: 2, gravity: -9.81 },
  caps: { chunks: 110, rubble: 420, bits: 420, particles: 1200, ragdolls: 9, corpses: 48 },
  soundDelay: 0.42,      // fraction of true speed-of-sound delay
  guns: {
    g25:  { id: 'g25',  name: '25MM',  rounds: 75, rate: 0.075, reload: 2.7, speed: 760, spread: 0.85,
            blast: 3.2, kill: 2.1, damage: 85, carve: 0.8, push: 6, crater: 0, shake: 0.14, auto: true },
    g40:  { id: 'g40',  name: '40MM',  rounds: 6,  rate: 0.3,   reload: 3.0, speed: 340, spread: 0.55,
            blast: 9, kill: 4.6, damage: 240, carve: 1.95, push: 12, crater: 0.8, shake: 0.5, auto: true },
    g105: { id: 'g105', name: '105MM', rounds: 1,  rate: 0.5,   reload: 5.2, speed: 245, spread: 0,
            blast: 21, kill: 11, damage: 900, carve: 4.7, push: 22, crater: 2.2, shake: 1.6, auto: false },
    // enemy weapon: same blast code, not selectable
    rocket: { id: 'rocket', name: 'ROCKET', blast: 4, kill: 1.6, damage: 60, carve: 1.25, push: 7, crater: 0.3, shake: 0 },
  },
  dangerClose: { g25: 9, g40: 19, g105: 34 },
  // Quality tiers; the governor walks down this list when frames are late.
  tiers: [
    { name: 'HIGH', scale: 1.6, msaa: 4, shadow: 2048, shadowEvery: 1, bloom: true,  fx: 1.0 },
    { name: 'MED',  scale: 1.3, msaa: 4, shadow: 1024, shadowEvery: 2, bloom: true,  fx: 0.75 },
    { name: 'LOW',  scale: 1.1, msaa: 2, shadow: 1024, shadowEvery: 3, bloom: true,  fx: 0.55 },
    { name: 'MIN',  scale: 0.85, msaa: 0, shadow: 512, shadowEvery: 4, bloom: false, fx: 0.4 },
  ],
};
