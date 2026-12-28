# Nightjar

A 3D gunship game for iPhone Safari. Three.js + Rapier, no server.

**Play:** https://nightjar-gunship.trt67pk4s4.workers.dev (open in landscape; Share → Add to Home Screen hides Safari's bars)

- `npm run dev` runs locally, `npm run build` writes `docs/`, and `tools/deploy.mjs` publishes it, `npm test` plays it headlessly.
- Tuning numbers live in `src/config.js`.

## Tests

- `npm test` drives menus, touch, friendly fire, win/lose and upgrades in headless Chromium.
- `node test/campaign.mjs` checks the campaign rules: levels, civilians, missiles, wounded men, danger close, bridges, hostages, convoy, replay.
- `node test/bot.mjs bridge 0.45` plays one campaign mission or demo by its id. `node test/bot.mjs story 0.45` plays a full mission with a bot of that skill (0 to 1; add minutes and a map id to choose the map) and reports balance and CPU cost.

## Code map

- `src/engine` rendering, sensors, particles, audio, input, physics, quality governor
- `src/world` terrain, voxel buildings, debris, props, navigation, the map
- `src/game` plane, guns, blasts, soldiers, vehicles, mission, radio, HUD
- `src/game/panic.js` what a blast does to the men it does not kill: thrown, stunned, cowering, running, crawling, rescuing

Maps are plain data in `src/world/maps.js` (buildings, roads, spawn points, landing zone, weather); `G.loadMap(id)` swaps them. Upgrades live in `UPGRADES` in `src/game/mission.js`, the rescue helicopter in `src/game/helicopter.js`, enemy ones in `src/game/choppers.js`.

## Campaign

`src/game/levels.js` holds everything you would want to tune: the five difficulty levels (`TIERS`), the eight missions (`CAMPAIGN`), the two demos (`DEMOS`) and saved progress. Each level adds one problem.

- `plans.js` turns a mission's kind into stops, a time limit and ambushes. `escort.js` walks the squad through them, `escort2.js` adds the hostage rescue and the convoy.
- `civs.js` civilians and telling them apart, `air.js` missiles, flares, smoke and danger close calls.
- `replay.js` stages the best shot again from a note of who stood where, and takes the before and after pictures.
- `menu.js` menus, briefings and the result screen.

Everything that happens is announced on `G.bus`.

## Credits

The radio is synthesised static with short, unintelligible scraps of speech in it; captions carry the words. The scraps are cut by `tools/scraps.py` from takes made with Chatterbox Turbo (MIT) from synthetic Kokoro (Apache 2.0) reference samples (`tools/record.py`); no real person's voice is copied. Script in `src/game/lines.js`. All other sound is synthesised in `src/engine/audio.js`.
