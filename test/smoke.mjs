// Rules and menus, driven through the real UI. Exits non-zero on any failure.
import { open } from './lib.mjs';
const { page, errors, run, close } = await open(); let bad = 0; const ev = (f, a) => page.evaluate(f, a), shots = process.env.SHOTS;
const ok = (name, v, info = '') => { console.log(v ? 'ok  ' : 'FAIL', name, info); if (!v) bad++; }, snap = (n) => shots && page.screenshot({ path: `${shots}/${n}.png` });
const cdp = await page.context().newCDPSession(page), touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
const sheet = () => ev(() => document.body.classList.contains('sheet') && document.getElementById('shead').textContent);
ok('home screen help', await ev(() => !document.getElementById('install').hidden)); await page.tap('#install'); ok('help opens', (await sheet()) === 'PLAY IT AS AN APP'); await page.tap('#sbtn button'); await page.waitForTimeout(400);
ok('endless starts locked', await ev(() => document.getElementById('endless').disabled));
await page.tap('#start'); await page.waitForTimeout(150); ok('audio running after tap', await ev(() => G.audio.ctx?.state === 'running')); ok('voice pack loaded', await ev(() => G.radio.bin?.byteLength > 1e5));

// two thumbs, then lift only the firing one
const f = await page.locator('#fire').boundingBox(), fx = f.x + 50, fy = f.y + 50; const a0 = await ev(() => G.plane.aim.x + G.plane.aim.z);
await touch('touchStart', [[200, 250, 1]]); await touch('touchStart', [[200, 250, 1], [fx, fy, 2]]); await touch('touchMove', [[250, 230, 1], [fx, fy, 2]]); await run(0.3, false);
ok('aims while firing', await ev((a) => G.weapons.held && G.weapons.stats.shots > 0 && Math.abs(G.plane.aim.x + G.plane.aim.z - a) > 1, a0)); await touch('touchEnd', []); ok('release stops fire', await ev(() => !G.weapons.held));
for (const [sel, want] of [['#guns .gun:nth-child(1)', 'g105'], ['#guns .gun:nth-child(3)', 'g25'], ['#guns .gun:nth-child(2)', 'g40']]) { await page.tap(sel); ok('select ' + want, await ev((w) => G.weapons.cur === w, want)); }
ok('smaller gun zooms in', JSON.stringify(await ev(() => ['g105', 'g40', 'g25'].map((g) => { G.weapons.select(g); return G.plane.zoom; }))) === '[0,1,2]');
await page.tap('#zoom'); ok('manual zoom sticks to its gun', JSON.stringify(await ev(() => ['g40', 'g25'].map((g) => { G.weapons.select(g); return G.plane.zoom; }))) === '[1,0]'); await ev(() => { G.weapons.select('g40'); });
const boxes = await ev(() => ['fire', 'view', 'zoom', 'pause', 'fps'].concat([...document.querySelectorAll('.gun')].map((e, i) => (e.id = 'gun' + i))).map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [id, r.left, r.top, r.right, r.bottom]; }));
ok('buttons on screen, no overlap', boxes.every((a, i) => a[1] >= 0 && a[2] >= 0 && a[3] <= 852 && a[4] <= 393 && boxes.every((b, j) => i === j || a[1] >= b[3] || b[1] >= a[3] || a[2] >= b[4] || b[2] >= a[4])));

// shells take time, buildings block them until the plane comes round
const tof = await ev(() => { const W = G.weapons, r = {}; for (const id of W.ids) { let hit = 0, t = 0; const h = (b) => { if (b.id === id) hit = t; }; G.bus.on('blast', h); G.plane.aim.set(0, 0, -95); G.step(1 / 60); W.shells.length = 0; W.fire(id); while (!hit && t < 4) { t += 1 / 60; G.step(1 / 60); } r[id] = +hit.toFixed(2); } return r; }); ok('flight times', tof.g25 < tof.g40 && tof.g40 < tof.g105 && tof.g105 > 1, JSON.stringify(tof));
const occ = await ev(() => { const b = G.structures.list[2], p = G.plane, res = []; for (const a of [0, Math.PI]) { const dx = 7.5 * Math.cos(a), px = b.x + Math.cos(0) * 250, pz = b.z; const tx = b.x - 9, tz = b.z; res.push(!!G.structures.raycast(a ? b.x - 250 : px, 185, pz, tx, 0.5, tz)); } return res; }); ok('building blocks from one side only', occ[0] && !occ[1], JSON.stringify(occ));

// danger close and friendly fire
await ev(() => { G.radio.reset(); G.radio.log = []; G.plane.aim.set(9, 0, 9); G.weapons.state.g40 = { ammo: 5, cool: 0, reload: 0 }; G.weapons.fire('g40'); }); await run(2, false); ok('danger close warning', await ev(() => G.radio.log.some((l) => /danger close|careful/i.test(l))));
await ev(() => { const s = G.soldiers.list.find((s) => s.side === 1); G.combat.detonate(s.x, s.y + 0.5, s.z, 'g25', { kind: 'building' }); }); await run(1.5, false); const ff = await ev(() => [G.mission.stats.ff, G.mission.men, G.radio.log.some((l) => /Check fire|Cease fire/.test(l))]); ok('friendly fire kills and is called out', ff[0] > 0 && ff[1] < 6 && ff[2], JSON.stringify(ff));

// pause
await page.tap('#pause'); ok('pause sheet', (await sheet()) === 'PAUSED'); await snap('pause'); await page.tap('#sbtn button:nth-child(1)'); ok('resumes', await ev(() => !G.frozen));

// win → endless unlock → upgrade
await ev(() => { G.mission.t = 269.9; }); await run(8, false); ok('win screen', (await sheet()) === 'EXTRACTION COMPLETE', await page.textContent('#stext')); await snap('win'); await page.tap('#sbtn button:nth-child(1)'); await page.waitForTimeout(80); ok('endless starts', await ev(() => G.mission.live && G.mission.mode === 'endless' && G.mission.men === 6)); ok('unlock is saved', await ev(() => JSON.parse(localStorage.gunship).endless));
ok('unlock carried in address', await ev(() => location.search === '?endless'));
ok('world rebuilt', await ev(() => G.structures.list.every((b) => b.count === b.total) && G.debris.chunks.length === 0));
await run(20, false); await ev(() => { G.mission.queue.length = 0; for (const s of [...G.soldiers.list]) if (!s.side) G.soldiers.kill(s, 0, 2, 0); for (const v of G.vehicles.list) if (!v.dead) G.vehicles.destroy(v, v.x + 1, 0, v.z, { push: 9, id: 'g40' }, 1); }); await run(1); ok('upgrade offered', /CLEARED/.test(await sheet())); await snap('upgrade'); const before = await ev(() => G.weapons.reloadTime('g105')); await page.tap('#sbtn button:nth-child(1)'); ok('reload upgrade works', await ev((b) => G.weapons.reloadTime('g105') < b, before)); await run(10, false); ok('next wave comes', await ev(() => G.mission.wave === 2));

// three friendly kills end the run
await ev(() => { for (const s of G.soldiers.list.filter((s) => s.side === 1).slice(0, 3)) G.soldiers.kill(s, 0, 1, 0, 'player'); }); await run(6.5, false); ok('fratricide fails mission', (await sheet()) === 'RELIEVED OF DUTY'); await page.tap('#sbtn button:nth-child(1)');
const bodies = []; for (let i = 0; i < 3; i++) { await ev(() => { G.mission.start('story'); }); bodies.push(await ev(() => G.physics.world.bodies.len() + ':' + G.physics.world.colliders.len())); } ok('no physics leak on restart', new Set(bodies).size === 1, bodies.join(' '));
// installed app: separate storage, no browser bar
const app = await page.context().browser().newContext({ viewport: { width: 852, height: 393 }, hasTouch: true, isMobile: true }), p2 = await app.newPage(); await p2.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true })); await p2.goto(page.url()); await p2.waitForSelector('body.ready');
ok('app keeps endless, hides install help', await p2.evaluate(() => !document.getElementById('endless').disabled && document.getElementById('install').hidden)); const man = await p2.evaluate(async () => (await fetch(document.querySelector('[rel=manifest]').href)).json()); ok('manifest opens standalone at this address', man.display === 'standalone' && !man.start_url);
ok('no console errors', !errors.length, errors.slice(0, 4).join(' | ')); await close(); console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
