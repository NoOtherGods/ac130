# Nightjar

A 3D gunship game for iPhone Safari. Three.js + Rapier, no server.

**Play:** https://nightjar-gunship.trt67pk4s4.workers.dev (open in landscape; Share → Add to Home Screen hides Safari's bars)

- `npm run dev` runs locally, `npm run build` writes `docs/`, and `tools/deploy.mjs` publishes it, `npm test` plays it headlessly.
- Tuning numbers live in `src/config.js`.

## Tests

- `npm test` drives menus, touch, friendly fire, win/lose and upgrades in headless Chromium.
- `node test/bot.mjs story 0.45` plays a full mission with a bot of that skill (0 to 1; add minutes and a map id to choose the map) and reports balance and CPU cost.

## Code map

- `src/engine` rendering, sensors, particles, audio, input, physics, quality governor
- `src/world` terrain, voxel buildings, debris, props, navigation, the map
- `src/game` plane, guns, blasts, soldiers, vehicles, mission, radio, HUD
- `src/game/panic.js` what a blast does to the men it does not kill: thrown, stunned, cowering, running, crawling, rescuing

Maps are plain data in `src/world/maps.js` (buildings, roads, spawn points, landing zone, weather); `G.loadMap(id)` swaps them. Upgrades live in `UPGRADES` in `src/game/mission.js`, the rescue helicopter in `src/game/helicopter.js`, enemy ones in `src/game/choppers.js`.

The Cold Farm is an escort mission: its `push` block in `maps.js` lists the stops, the time limit and every ambush, and `src/game/escort.js` runs it.

Room left for later builds: everything that happens is announced on `G.bus` (replays, objectives and scoring can listen); `Combat.detonate` takes an owner, so any side can shoot; `SIDE.CIVILIAN` is reserved in `soldiers.js`; `Mission` holds all the rules, so new mission types replace that one file; `G.timeScale` slows the world for replays.

## Credits

The radio is synthesised static with short, unintelligible scraps of speech in it; captions carry the words. The scraps are cut by `tools/scraps.py` from takes made with Chatterbox Turbo (MIT) from synthetic Kokoro (Apache 2.0) reference samples (`tools/record.py`); no real person's voice is copied. Script in `src/game/lines.js`. All other sound is synthesised in `src/engine/audio.js`.
