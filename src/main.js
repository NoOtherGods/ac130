import { CFG } from './config.js';
import { Bus } from './engine/util.js';
import { U, MODE_NAMES } from './engine/sensor.js';
import { View } from './engine/view.js';
import { Governor } from './engine/quality.js';
import { Physics } from './engine/physics.js';
import { FX } from './engine/fx.js';
import { Audio } from './engine/audio.js';
import { Input, tap } from './engine/input.js';
import { Terrain } from './world/terrain.js';
import { Structures } from './world/buildings.js';
import { Debris } from './world/debris.js';
import { range } from './world/maps.js';
import { Plane } from './game/plane.js';
import { Weapons } from './game/weapons.js';
import { Combat } from './game/combat.js';
import { HUD } from './game/hud.js';

const $ = (id) => document.getElementById(id);
const load = () => { try { return JSON.parse(localStorage.getItem('gunship') || '{}'); } catch { return {}; } };

async function boot() {
  const G = window.G = { bus: new Bus(), playing: false, timeScale: 1, cpu: 0, calls: 0, tris: 0, settings: { fps: true, sens: 1.25, ...load() } };
  G.save = () => { try { localStorage.setItem('gunship', JSON.stringify(G.settings)); } catch {} };
  $('ver').textContent = 'v' + __VERSION__;
  G.physics = await Physics.create();
  G.view = new View($('stage')); G.scene = G.view.scene; G.gov = new Governor(G.view);
  const map = G.map = range();
  G.terrain = new Terrain(G.scene, G.physics, map); G.structures = new Structures(G, map.buildings);
  G.fx = new FX(G); G.debris = new Debris(G); G.plane = new Plane(G); G.weapons = new Weapons(G); G.combat = new Combat(G); G.audio = new Audio(); G.audio.attach(G);

  G.cycleView = () => { G.view.setMode((G.view.mode + 1) % 3); G.bus.emit('ui'); G.bus.emit('view', MODE_NAMES[G.view.mode]); };
  G.cycleZoom = () => { G.plane.zoom = (G.plane.zoom + 1) % CFG.zooms.length; G.bus.emit('ui'); };
  G.toggleFps = () => { G.settings.fps = !G.settings.fps; $('fpsv').hidden = !G.settings.fps; G.save(); }; $('fpsv').hidden = !G.settings.fps;
  G.input = new Input(G); G.hud = new HUD(G);
  G.bus.on('collapse', (c) => { if (c.voxels > 30) G.fx.dust(c.x, c.building.h * 0.3, c.z, Math.min(9, 3 + c.voxels * 0.012), Math.min(14, 3 + c.voxels * 0.03), 0.55); });

  const resize = () => { G.view.resize(); G.gov.reset(1); }; addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250));
  const wake = () => { G.audio.resume(); }; document.addEventListener('visibilitychange', () => { if (document.hidden) G.input.clear(); else { wake(); G.gov.reset(2); } }); addEventListener('touchend', wake); addEventListener('pageshow', wake);

  $('start').onclick = () => { G.audio.unlock(); G.playing = true; document.body.classList.add('playing'); G.gov.reset(2); };
  tap('rebuild', () => { G.structures.reset(); G.debris.reset(); G.terrain.reset(); G.fx.reset(); G.bus.emit('ui'); });

  G.step = (dt) => {
    U.uTime.value += dt; const n = G.physics.step(dt);
    G.plane.update(dt); G.weapons.update(dt); G.structures.update(dt); G.debris.update(dt, n > 0); G.terrain.update(dt); G.view.update(dt); G.fx.mul = G.view.q.fx; G.fx.update(dt);
  };
  G.draw = () => { G.view.fitShadow(G.plane.aim.x, G.plane.aim.z, G.plane.fov); G.view.render(); const i = G.view.renderer.info.render; G.calls = i.calls; G.tris = i.triangles; };
  G.step(1 / 60); G.draw(); $('start').disabled = false; $('start').textContent = 'TAP TO START'; document.body.classList.add('ready');
  let last = performance.now();
  const frame = (now) => {
    requestAnimationFrame(frame); if (G.paused) return; const ms = now - last; last = now; const t0 = performance.now();
    G.step(Math.min(0.05, ms / 1000) * G.timeScale); G.draw(); G.hud.update(ms / 1000); G.gov.tick(ms); G.cpu += (performance.now() - t0 - G.cpu) * 0.08;
  };
  requestAnimationFrame(frame);
}
boot().catch((e) => { console.error(e); const s = $('start'); s.textContent = 'FAILED TO START'; $('err').textContent = String(e?.message || e); });
