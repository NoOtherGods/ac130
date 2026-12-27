import { CFG } from '../config.js';
import { MODE_NAMES } from '../engine/sensor.js';
import { tap } from '../engine/input.js';
import { clamp } from '../engine/util.js';

const $ = (id) => document.getElementById(id);
const line = (x1, y1, x2, y2) => `<path d="M${x1} ${y1}L${x2} ${y2}"/>`;
const corners = (w, h, l) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => `<path d="M${a * w} ${b * (h - l)}V${b * h}H${a * (w - l)}"/>`).join('');
const RETICLES = {
  g25: corners(26, 26, 9) + line(-14, 0, -5, 0) + line(5, 0, 14, 0) + line(0, 5, 0, 14) + line(0, -14, 0, -5) + '<circle r="1.3" class="dot"/>',
  g40: corners(56, 40, 13) + line(-40, 0, -9, 0) + line(9, 0, 40, 0) + line(0, 9, 0, 32) + line(0, -32, 0, -9) + [14, 22, 30].map((v) => line(-4, v, 4, v)).join('') + '<circle r="1.3" class="dot"/>',
  g105: corners(104, 74, 24) + line(-104, 0, -22, 0) + line(22, 0, 104, 0) + line(0, 22, 0, 74) + line(0, -74, 0, -22) + [-80, -60, -40, 40, 60, 80].map((v) => line(v, -5, v, 5)).join('') + [36, 50, 64].map((v) => line(-6, v, 6, v)).join('') + corners(11, 11, 5),
};

export class HUD {
  constructor(G) {
    this.G = G; this.t = 0; this.cache = {}; this.buttons = {};
    for (const id of ['g105', 'g40', 'g25']) { const b = document.createElement('button'); b.className = 'btn gun'; b.innerHTML = `<b>${CFG.guns[id].name}</b><span></span><i></i>`; $('guns').append(b); tap(b, () => G.weapons.select(id)); this.buttons[id] = { b, n: b.querySelector('span'), bar: b.querySelector('i') }; }
    tap('view', () => G.cycleView()); tap('zoom', () => G.cycleZoom()); tap('fps', () => G.toggleFps());
    G.bus.on('gun', () => this.gun()); this.gun();
  }
  gun() { const c = this.G.weapons.cur; $('reticle').innerHTML = RETICLES[c]; for (const id in this.buttons) this.buttons[id].b.classList.toggle('sel', id === c); }
  set(id, v) { if (this.cache[id] !== v) { this.cache[id] = v; $(id).textContent = v; } }
  hit(kind) { const m = $('hitmark'); m.className = kind; void m.getBoundingClientRect(); m.classList.add('go'); }
  update(dt) {
    const G = this.G, W = G.weapons; this.set('vname', MODE_NAMES[G.view.mode]); this.set('zname', CFG.zoomNames[G.plane.zoom]);
    for (const id in this.buttons) { const s = W.state[id], u = this.buttons[id], g = CFG.guns[id], k = s.reload > 0 ? 1 - s.reload / W.reloadTime(id) : s.ammo / g.rounds, w = Math.round(k * 50) * 2; if (u.w !== w) { u.w = w; u.bar.style.transform = `scaleX(${w / 100})`; } const t = s.reload > 0 ? s.reload.toFixed(0) + 's' : String(s.ammo); if (u.t !== t) { u.t = t; u.n.textContent = t; } const r = s.reload > 0; if (u.r !== r) { u.r = r; u.b.classList.toggle('rel', r); } }
    if ((this.t -= dt) > 0) return; this.t = 0.12; const p = G.plane, az = ((p.angle * 180 / Math.PI) % 360 + 360) % 360, s = W.state[W.cur];
    this.set('tele', `ALT ${Math.round(p.pos.y * 32.8 / 10) * 10 + 4000}  HDG ${String(Math.round((az + 90) % 360)).padStart(3, '0')}\nRNG ${Math.round(p.pos.distanceTo(p.aim))}M  ELV ${Math.round(Math.asin(p.pos.y / p.pos.distanceTo(p.aim)) * 57.3)}`);
    this.set('tof', s.reload > 0 ? 'RELOADING' : `TOF ${W.tof().toFixed(1)}`); $('tof').classList.toggle('warn', s.reload > 0);
    $('compass').style.transform = `rotate(${-az}deg)`;
    if (G.settings.fps) { const g = G.gov; this.set('fpsv', `${g.fps.toFixed(0)} FPS  low ${(g.low || 0).toFixed(0)}\ncpu ${G.cpu.toFixed(1)}ms  ${G.view.q.name}${g.capped ? ' 30-CAP' : ''}\n${G.view.pw}x${G.view.ph}  dc ${G.calls}  ${(G.tris / 1000).toFixed(0)}k\nbody ${G.physics.world.bodies.len()}  fx ${G.fx.live}`); }
  }
}
