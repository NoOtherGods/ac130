import { CFG } from './config.js';
import { Bus } from './engine/util.js';
import { U, MODE_NAMES } from './engine/sensor.js';
import { View } from './engine/view.js';
import { Governor } from './engine/quality.js';
import { Physics } from './engine/physics.js';
import { FX } from './engine/fx.js';
import { Audio } from './engine/audio.js';
import { Input, tap } from './engine/input.js';
import { Terrain, noiseTexture } from './world/terrain.js';
import { Structures } from './world/buildings.js';
import { Debris } from './world/debris.js';
import { MAPS } from './world/maps.js';
import { Nav } from './world/nav.js';
import { Props } from './world/props.js';
import { Plane } from './game/plane.js';
import { Weapons } from './game/weapons.js';
import { Combat } from './game/combat.js';
import { HUD } from './game/hud.js';
import { Soldiers } from './game/soldiers.js';
import { Vehicles } from './game/vehicles.js';
import { Mission, UPGRADES } from './game/mission.js';
import { Radio } from './game/radio.js';
import { Helicopter } from './game/helicopter.js';
import { Choppers } from './game/choppers.js';

const SPEEDS = [1.25, 1.6, 2, 2.6, 3.3];
const $ = (id) => document.getElementById(id);
const load = () => { try { return JSON.parse(localStorage.getItem('gunship') || '{}'); } catch { return {}; } };

async function boot() {
  const G = window.G = { bus: new Bus(), playing: false, timeScale: 1, cpu: 0, calls: 0, tris: 0, settings: { fps: false, boxes: true, gore: true, sens: 2, ...load() } };
  if (!(G.settings.v >= 2)) G.settings.sens = 2; if (G.settings.v !== 3) { G.settings.v = 3; G.settings.map = 'farm'; } // 1.1 raised the default aim speed, 2.0 brought the farm
  G.save = () => { try { localStorage.setItem('gunship', JSON.stringify(G.settings)); } catch {} };
  $('ver').textContent = 'v' + __VERSION__;
  G.physics = await Physics.create();
  G.view = new View($('stage')); G.scene = G.view.scene; G.gov = new Governor(G.view);
  const world = (id) => { // build one map's ground, buildings, paths and props
    G.mapId = id; const map = G.map = MAPS[id].make(); G.terrain = new Terrain(G.scene, G.physics, map); G.structures = new Structures(G, map.buildings); G.house = G.structures.list.find((b) => b.isHouse); G.props = new Props(G, map); G.nav = new Nav(G, G.house); G.view.mFinal.uniforms.tNoise.value = noiseTexture(); G.view.setEnv(map.env); };
  if (!MAPS[G.settings.map]) G.settings.map = 'farm'; world(G.settings.map);
  G.fx = new FX(G); G.debris = new Debris(G); G.plane = new Plane(G); G.view.aim = G.plane.aim; G.weapons = new Weapons(G); G.combat = new Combat(G); G.audio = new Audio(); G.audio.attach(G); G.helo = new Helicopter(G); G.choppers = new Choppers(G);
  G.soldiers = new Soldiers(G); G.vehicles = new Vehicles(G); G.radio = new Radio(G); G.mission = new Mission(G); G.radio.attach(G.bus);
  G.loadMap = (id) => { for (const k of ['combat', 'soldiers', 'vehicles', 'debris', 'fx', 'helo', 'choppers']) G[k].reset(); G.mission.escort = null; for (const k of ['terrain', 'structures', 'props']) G[k].dispose(); world(id); G.plane.aim.set(0, 0, 0); G.settings.map = id; G.save(); };
  // A big hit from the 105 stretches the moment.
  let slow = 0, slowCool = 0; G.bus.on('blast', (b) => { if (b.id === 'g105' && b.owner === 'player' && !b.friendly && G.mission.live && b.kills + b.vehicles * 2 >= 2 && slowCool <= 0) { slow = 0.8; slowCool = 7; G.bus.emit('slow'); } });
  G.tempo = (sec) => { slowCool -= sec; if (slow <= 0) return 1; slow -= sec; return slow > 0.3 ? 0.22 : 0.22 + 0.78 * (1 - Math.max(0, slow) / 0.3); };

  G.cycleView = () => { G.view.setMode((G.view.mode + 1) % 3); G.bus.emit('ui'); G.bus.emit('view', MODE_NAMES[G.view.mode]); };
  G.cycleZoom = () => { G.plane.setZoom((G.plane.zoom + 1) % CFG.zooms.length); G.bus.emit('ui'); };
  G.toggleFps = () => { G.settings.fps = !G.settings.fps; $('fpsv').hidden = !G.settings.fps; G.save(); }; $('fpsv').hidden = !G.settings.fps;
  G.input = new Input(G); G.hud = new HUD(G);
  G.bus.on('collapse', (c) => { G.nav.dirty = true; if (c.voxels > 30) G.fx.dust(c.x, c.building.h * 0.3, c.z, Math.min(9, 3 + c.voxels * 0.012), Math.min(14, 3 + c.voxels * 0.03), 0.55); });

  const resize = () => { G.view.resize(); G.gov.reset(1); if (innerHeight > innerWidth && G.mission.live) pause(); }; addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250));
  const wake = () => { if (!G.frozen) G.audio.resume(); }; document.addEventListener('visibilitychange', () => { if (document.hidden) { G.input.clear(); if (G.mission.live) pause(); } else { if (!G.frozen) wake(); G.gov.reset(2); } }); addEventListener('touchend', wake); addEventListener('pageshow', wake);

  // --- menus ---
  const rec = () => (G.settings.best ||= G.settings.bestWave ? { village: G.settings.bestWave } : {});
  const chips = Object.entries(MAPS).map(([id, m]) => { const b = document.createElement('button'); b.className = 'map'; b.dataset.map = id; b.append(m.name); const s = document.createElement('small'); s.textContent = m.sub; b.append(s); b.onclick = () => { if (G.mapId === id || G.loading) return; G.loading = true; $('start').disabled = $('endless').disabled = true; $('start').textContent = 'LOADING'; pickd(id); setTimeout(() => { G.loadMap(id); G.loading = false; $('start').disabled = false; $('start').textContent = 'START MISSION'; G.gov.reset(2); best(); }, 60); }; $('maps').append(b); return b; });
  const pickd = (id) => { for (const c of chips) c.classList.toggle('sel', c.dataset.map === id); $('blurb').textContent = MAPS[id].text; };
  const best = () => { pickd(G.mapId); const w = rec()[G.mapId]; $('best').textContent = w ? `Best endless wave here: ${w}` : ''; $('endless').disabled = !G.settings.endless; $('endless').textContent = G.settings.endless ? 'ENDLESS' : 'ENDLESS LOCKED'; };
  const sheet = (title, text, buttons) => {
    G.input.clear(); $('shead').textContent = title; $('stext').textContent = text; $('sbtn').replaceChildren(...buttons.map(([label, sub, fn]) => { const b = document.createElement('button'); b.className = 'big'; b.append(label); if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); } b.onclick = () => { document.body.classList.remove('sheet'); G.bus.emit('ui'); fn(); }; return b; }));
    document.body.classList.add('sheet');
  };
  const play = (mode) => { G.audio.unlock(); G.frozen = false; G.playing = true; document.body.classList.remove('sheet'); document.body.classList.add('playing'); G.mission.start(mode); G.gov.reset(3); };
  const menu = () => { G.playing = false; G.frozen = false; G.mission.live = false; G.mission.state = 'idle'; G.radio.reset(); G.helo.reset(); G.choppers.reset(); document.body.classList.remove('playing', 'sheet'); best(); };
  // Home screen: iOS gives an installed app its own storage, so progress rides along in the page address.
  const app = navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches; if (location.search.includes('endless') && !G.settings.endless) { G.settings.endless = true; G.save(); }
  const carry = () => { if (G.settings.endless && !location.search.includes('endless')) try { history.replaceState(null, '', location.pathname + '?endless'); } catch {} }; carry();
  $('install').hidden = !!app; $('install').onclick = () => sheet('PLAY IT AS AN APP', 'In Safari, tap Share (look under the ••• button if you don’t see it), then Add to Home Screen. Keep “Open as Web App” on and tap Add. Open Nightjar from the new icon and the address bar is gone.', [['GOT IT', '', () => {}]]);
  $('start').onclick = () => play('story'); $('endless').onclick = () => play('endless');
  const pause = () => { if (!G.playing || document.body.classList.contains('sheet')) return; G.frozen = true; G.audio.ctx?.suspend?.(); const on = () => { G.frozen = false; G.audio.resume(); G.gov.reset(2); };
    sheet('PAUSED', '', [['RESUME', '', on], [G.audio.muted ? 'SOUND ON' : 'SOUND OFF', '', () => { G.audio.mute(!G.audio.muted); on(); }], [`TARGET BOXES ${G.settings.boxes ? 'ON' : 'OFF'}`, '', () => { G.settings.boxes = !G.settings.boxes; G.save(); on(); }], [`GORE ${G.settings.gore ? 'ON' : 'OFF'}`, '', () => { G.settings.gore = !G.settings.gore; G.save(); on(); }], [`AIM SPEED ${SPEEDS.indexOf(G.settings.sens) + 1} OF 5`, 'tap to change', () => { const l = SPEEDS; G.settings.sens = l[(l.indexOf(G.settings.sens) + 1) % l.length]; G.save(); on(); pause(); }], ['QUIT', '', () => { on(); menu(); }]]); };
  tap('pause', pause);
  G.bus.on('upgrade', () => sheet(`WAVE ${G.mission.wave} CLEARED`, 'Pick one upgrade', G.mission.offers().map((k) => { const u = UPGRADES[k], n = G.mission.levels[k]; return [u.name + (n ? ` ${n + 1}` : ''), u.text, () => G.mission.pickUpgrade(k)]; })));
  G.bus.on('result', (r) => {
    const s = `${r.kills} killed, ${r.ran} ran for their lives, ${r.vehicles} vehicles, ${r.men} of ${r.size} men saved${r.ff ? `, ${r.ff} lost to your fire` : ''}.`;
    if (r.mode === 'story' && r.win) { G.settings.endless = true; G.save(); carry(); sheet(r.push ? 'THEY MADE IT' : 'EXTRACTION COMPLETE', s + ' Endless mode unlocked.', [['ENDLESS', 'hold as long as you can', () => play('endless')], ['PLAY AGAIN', '', () => play('story')], ['MENU', '', menu]]); }
    else { if (r.mode === 'endless' && r.cleared > (rec()[G.mapId] || 0)) { rec()[G.mapId] = r.cleared; G.save(); } sheet(r.key === 'lose_ff' ? 'RELIEVED OF DUTY' : r.key === 'lose_helo' ? 'HELICOPTER LOST' : r.key === 'lose_time' ? 'OUT OF TIME' : r.push ? 'SQUAD LOST' : 'HOUSE OVERRUN', (r.mode === 'endless' ? `You cleared ${r.cleared} waves. ` : '') + s, [['TRY AGAIN', '', () => play(r.mode)], ['MENU', '', menu]]); }
  });

  G.step = (dt) => {
    U.uTime.value += dt; const n = G.physics.step(dt);
    G.plane.update(dt); if (G.playing) G.weapons.update(dt); G.combat.update(dt); G.structures.update(dt); G.nav.update(dt); G.soldiers.update(dt); G.vehicles.update(dt); G.helo.update(dt); G.choppers.update(dt); G.mission.update(dt); G.props.update(dt); G.radio.update(dt); G.debris.update(dt, n > 0); G.terrain.update(dt); G.view.update(dt); G.fx.mul = G.view.q.fx; G.fx.update(dt);
  };
  G.draw = () => { G.view.fitShadow(G.plane.aim.x, G.plane.aim.z, G.plane.fov); G.view.render(); const i = G.view.renderer.info.render; G.calls = i.calls; G.tris = i.triangles; };
  G.step(1 / 60); G.draw(); best(); $('start').disabled = false; $('start').textContent = 'START MISSION'; document.body.classList.add('ready');
  let last = performance.now();
  const frame = (now) => {
    requestAnimationFrame(frame); const ms = now - last; last = now; if (G.paused || G.frozen) return; const t0 = performance.now();
    G.step(Math.min(0.05, ms / 1000) * G.timeScale * G.tempo(ms / 1000)); G.draw(); G.hud.update(ms / 1000); G.gov.tick(ms); G.cpu += (performance.now() - t0 - G.cpu) * 0.08;
  };
  requestAnimationFrame(frame);
}
boot().catch((e) => { console.error(e); const s = $('start'); s.textContent = 'FAILED TO START'; $('err').textContent = String(e?.message || e); });
