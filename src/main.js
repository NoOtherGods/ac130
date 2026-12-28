import { CFG } from './config.js';
import { Bus } from './engine/util.js';
import { U, MODE_NAMES } from './engine/sensor.js';
import { View } from './engine/view.js';
import { Governor } from './engine/quality.js';
import { Physics } from './engine/physics.js';
import { FX } from './engine/fx.js';
import { Audio } from './engine/audio.js';
import { Input } from './engine/input.js';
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
import { Mission } from './game/mission.js';
import { Progress } from './game/levels.js';
import { Air, Calls } from './game/air.js';
import { Civs } from './game/civs.js';
import { Replay } from './game/replay.js';
import { menus } from './game/menu.js';
import { Radio } from './game/radio.js';
import { Helicopter } from './game/helicopter.js';
import { Choppers } from './game/choppers.js';

const $ = (id) => document.getElementById(id);
const load = () => { try { return JSON.parse(localStorage.getItem('gunship') || '{}'); } catch { return {}; } };

async function boot() {
  const G = window.G = { bus: new Bus(), playing: false, timeScale: 1, cpu: 0, calls: 0, tris: 0, settings: { fps: false, boxes: true, gore: true, replay: true, tier: 1, sens: 2, ...load() } };
  if (!(G.settings.v >= 2)) G.settings.sens = 2; if (G.settings.v !== 3) { G.settings.v = 3; G.settings.map = 'farm'; } // 1.1 raised the default aim speed, 2.0 brought the farm
  G.save = () => { try { localStorage.setItem('gunship', JSON.stringify(G.settings)); } catch {} };
  $('ver').textContent = 'v' + __VERSION__;
  G.physics = await Physics.create();
  G.view = new View($('stage')); G.scene = G.view.scene; G.gov = new Governor(G.view);
  const world = (id, env) => { // build one map's ground, buildings, paths and props
    G.mapId = id; const map = G.map = MAPS[id].make(); G.envKey = env ? JSON.stringify(env) : ''; if (env) map.env = env; G.terrain = new Terrain(G.scene, G.physics, map); G.structures = new Structures(G, map.buildings); G.house = G.structures.list.find((b) => b.isHouse); G.props = new Props(G, map); G.nav = new Nav(G, G.house); G.view.mFinal.uniforms.tNoise.value = noiseTexture(); G.view.setEnv(map.env); };
  if (!MAPS[G.settings.map]) G.settings.map = 'farm'; world(G.settings.map);
  G.fx = new FX(G); G.debris = new Debris(G); G.plane = new Plane(G); G.view.aim = G.plane.aim; G.weapons = new Weapons(G); G.combat = new Combat(G); G.audio = new Audio(); G.audio.attach(G); G.helo = new Helicopter(G); G.choppers = new Choppers(G); G.air = new Air(G); G.close = new Calls(G); G.civs = new Civs(G); G.replay = new Replay(G); G.progress = new Progress(G);
  G.soldiers = new Soldiers(G); G.vehicles = new Vehicles(G); G.radio = new Radio(G); G.mission = new Mission(G); G.radio.attach(G.bus);
  G.loadMap = (id, env) => { for (const k of ['air', 'close', 'civs', 'replay', 'combat', 'soldiers', 'vehicles', 'debris', 'fx', 'helo', 'choppers']) G[k].reset(); G.mission.escort = null; for (const k of ['terrain', 'structures', 'props']) G[k].dispose(); world(id, env); G.plane.aim.set(0, 0, 0); G.settings.map = id; G.save(); };
  // A big hit from the 105 stretches the moment.
  let slow = 0, slowCool = 0; G.bus.on('blast', (b) => { if (b.id === 'g105' && b.owner === 'player' && !b.friendly && G.mission.live && b.kills + b.vehicles * 2 >= 2 && slowCool <= 0) { slow = 0.8; slowCool = 7; G.bus.emit('slow'); } });
  G.tempo = (sec) => { if (G.replay.on) return G.replay.tempo(); slowCool -= sec; if (slow <= 0) return 1; slow -= sec; return slow > 0.3 ? 0.22 : 0.22 + 0.78 * (1 - Math.max(0, slow) / 0.3); };

  G.cycleView = () => { G.view.setMode((G.view.mode + 1) % 3); G.bus.emit('ui'); G.bus.emit('view', MODE_NAMES[G.view.mode]); };
  G.cycleZoom = () => { G.plane.setZoom((G.plane.zoom + 1) % CFG.zooms.length); G.bus.emit('ui'); };
  G.toggleFps = () => { G.settings.fps = !G.settings.fps; $('fpsv').hidden = !G.settings.fps; G.save(); }; $('fpsv').hidden = !G.settings.fps;
  G.input = new Input(G); G.hud = new HUD(G);
  G.bus.on('collapse', (c) => { G.nav.dirty = true; if (c.voxels > 30) G.fx.dust(c.x, c.building.h * 0.3, c.z, Math.min(9, 3 + c.voxels * 0.012), Math.min(14, 3 + c.voxels * 0.03), 0.55); });

  const resize = () => { G.view.resize(); G.gov.reset(1); if (innerHeight > innerWidth && G.mission.live) G.pause(); }; addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250));
  const wake = () => { if (!G.frozen) G.audio.resume(); }; document.addEventListener('visibilitychange', () => { if (document.hidden) { G.input.clear(); if (G.mission.live) G.pause(); } else { if (!G.frozen) wake(); G.gov.reset(2); } }); addEventListener('touchend', wake); addEventListener('pageshow', wake);

  const ui = menus(G);

  G.step = (dt) => {
    U.uTime.value += dt; const n = G.physics.step(dt);
    G.plane.update(dt); if (G.playing) G.weapons.update(dt); G.combat.update(dt); G.structures.update(dt); G.nav.update(dt); G.soldiers.update(dt); G.vehicles.update(dt); G.helo.update(dt); G.choppers.update(dt); G.mission.update(dt); G.civs.update(dt); G.air.update(dt); G.close.update(dt); G.replay.update(dt); G.props.update(dt); G.radio.update(dt); G.debris.update(dt, n > 0); G.terrain.update(dt); G.view.update(dt); G.fx.mul = G.view.q.fx; G.fx.update(dt);
  };
  G.draw = () => { G.view.fitShadow(G.plane.aim.x, G.plane.aim.z, G.plane.fov); G.view.render(); const i = G.view.renderer.info.render; G.calls = i.calls; G.tris = i.triangles; };
  G.step(1 / 60); G.draw(); ui.ready(); document.body.classList.add('ready');
  let last = performance.now();
  const frame = (now) => {
    requestAnimationFrame(frame); const ms = now - last; last = now; if (G.paused || G.frozen) return; const t0 = performance.now();
    G.step(Math.min(0.05, ms / 1000) * G.timeScale * G.tempo(ms / 1000)); G.draw(); G.hud.update(ms / 1000); G.gov.tick(ms); G.cpu += (performance.now() - t0 - G.cpu) * 0.08;
  };
  requestAnimationFrame(frame);
}
boot().catch((e) => { console.error(e); const s = $('start'); s.textContent = 'FAILED TO START'; $('err').textContent = String(e?.message || e); });
