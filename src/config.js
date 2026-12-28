// Every number worth tuning lives here.
export const CFG = {
  mapSize: 240,          // deformable terrain, metres
  aimRadius: 112,        // how far from map centre the gunner may look
  plane: { radius: 250, altitude: 185, period: 105 },
  zooms: [22, 11, 5.5],  // vertical FOV in degrees
  gunZoom: { g105: 0, g40: 1, g25: 2 }, // smaller gun, tighter view
  zoomNames: ['1x', '2x', '4x'],
  physics: { step: 1 / 60, maxSub: 2, gravity: -9.81 },
  caps: { chunks: 110, rubble: 420, bits: 420, particles: 1400, ragdolls: 9, corpses: 48 },
  soundDelay: 0.42,      // fraction of true speed-of-sound delay
  guns: {
    g25:  { id: 'g25',  name: '25MM',  rounds: 90, rate: 0.04, reload: 4.5, speed: 760, spread: 1.05,
            blast: 2.6, kill: 0.75, damage: 44, carve: 0.62, push: 6, crater: 0, shake: 0.09, auto: true },
    g40:  { id: 'g40',  name: '40MM',  rounds: 4,  rate: 0.5,   reload: 4.2, speed: 340, spread: 0.55,
            blast: 12, kill: 3.4, damage: 260, carve: 2.6, push: 15, crater: 1.1, shake: 0.8, auto: true },
    g105: { id: 'g105', name: '105MM', rounds: 1,  rate: 0.5,   reload: 8.5, speed: 245, spread: 0,
            blast: 30, kill: 9.5, damage: 1100, carve: 6.6, push: 30, crater: 3.0, shake: 1.2, auto: false },
    // enemy weapon: same blast code, not selectable
    rocket: { id: 'rocket', name: 'ROCKET', blast: 4, kill: 1.6, damage: 60, carve: 1.25, push: 7, crater: 0.3, shake: 0 },
  },
  dangerClose: { g25: 9, g40: 20, g105: 38 },
  // Quality tiers; the governor walks down this list when frames are late. Sharpness goes first: the picture is soft anyway.
  // out: canvas size (grain, text); scale: how finely the world itself is drawn; fill: how many screens' worth of smoke may overlap.
  tiers: [
    { name: 'HIGH', out: 1.6, scale: 1.25, msaa: 4, shadow: 2048, shadowEvery: 2, bloom: true,  fx: 1.0, fill: 16 },
    { name: 'MED',  out: 1.6, scale: 1.0,  msaa: 4, shadow: 1024, shadowEvery: 2, bloom: true,  fx: 0.9, fill: 12 },
    { name: 'LOW',  out: 1.3, scale: 0.85, msaa: 2, shadow: 1024, shadowEvery: 3, bloom: true,  fx: 0.7, fill: 8 },
    { name: 'MIN',  out: 1.0, scale: 0.7,  msaa: 0, shadow: 512,  shadowEvery: 4, bloom: false, fx: 0.45, fill: 5 },
  ],
};
