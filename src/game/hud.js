import { CFG } from '../config.js';
import { MODE_NAMES } from '../engine/sensor.js';
import { tap } from '../engine/input.js';
import { TIERS } from './levels.js';
import { clamp } from '../engine/util.js';

const $ = (id) => document.getElementById(id);
const line = (x1, y1, x2, y2) => `<path d="M${x1} ${y1}L${x2} ${y2}"/>`;
const corners = (w, h, l) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => `<path d="M${a * w} ${b * (h - l)}V${b * h}H${a * (w - l)}"/>`).join('');
const RETICLES = { // the big gun frames an area, the 40 is a ruler for walking rounds in, the 25 is a tight gate over a drop scale
  g25: '<path d="M-26-15A30 30 0 0 1 -15-26M26-15A30 30 0 0 0 15-26M-26 15A30 30 0 0 0 -15 26M26 15A30 30 0 0 1 15 26"/>' + line(-22, 0, -7, 0) + line(7, 0, 22, 0) + [9, 15, 21, 27].map((y, i) => line(i - 6, y, 6 - i, y)).join('') + '<circle r="1.1" class="dot"/>',
  g40: line(-96, 0, -11, 0) + line(11, 0, 96, 0) + line(0, 11, 0, 78) + line(0, -34, 0, -11) + [-96, -72, -48, -28, 28, 48, 72, 96].map((v, i) => line(v, i % 2 ? -3.5 : -7, v, i % 2 ? 3.5 : 7)).join('') + [28, 45, 62, 78].map((v, i) => line(-10 + i * 2, v, 10 - i * 2, v)).join(''),
  g105: corners(106, 80, 17) + '<path d="M0-13L13 0L0 13L-13 0Z"/>' + line(-52, 0, -13, 0) + line(13, 0, 52, 0) + line(0, 13, 0, 44) + line(0, -44, 0, -13) + line(-52, -5, -52, 5) + line(52, -5, 52, 5),
};

export class HUD {
  constructor(G) {
    this.G = G; this.t = 0; this.cache = {}; this.buttons = {};
    for (const id of ['g105', 'g40', 'g25']) { const b = document.createElement('button'); b.className = 'btn gun'; b.innerHTML = `<b>${CFG.guns[id].name}</b><span></span><i></i>`; $('guns').append(b); tap(b, () => G.weapons.select(id)); this.buttons[id] = { b, n: b.querySelector('span'), bar: b.querySelector('i') }; }
    this.mk = Array.from({ length: 6 }, () => { const m = document.createElement('div'); m.className = 'mk'; m.innerHTML = '<svg viewBox="-10 -10 20 20"><path d="M9 0L-5 6.5V-6.5Z"/></svg><span></span>'; $('marks').append(m); return m; });
    this.bx = Array.from({ length: 18 }, () => { const m = document.createElement('div'); m.className = 'bx'; m.append(document.createElement('span')); $('boxes').append(m); return m; }); this.groups = []; this.gt = 0;
    this.ld = Array.from({ length: 3 }, () => { const m = document.createElement('div'); m.className = 'ld'; $('marks').append(m); return m; }); this.tag = document.createElement('div'); this.tag.className = 'tag'; this.tag.textContent = 'COPPER 2'; this.goal = document.createElement('div'); this.goal.className = 'goal'; this.goal.append(document.createElement('span')); $('marks').append(this.tag, this.goal); this._l = { x: 0, z: 0 }; tap('strike', () => G.weapons.strike());
    this.pin = Array.from({ length: 6 }, () => { const m = document.createElement('div'); m.className = 'pin'; m.append(document.createElement('span')); $('marks').append(m); return m; }); tap('flares', () => G.air.flare()); G.bus.on('level', (k) => this.banner(k)); this.squad = [];
    tap('view', () => G.cycleView()); tap('zoom', () => G.cycleZoom()); tap('fps', () => G.toggleFps());
    G.bus.on('gun', () => this.gun()); this.gun();
  }
  gun() { const c = this.G.weapons.cur; $('reticle').innerHTML = RETICLES[c]; for (const id in this.buttons) this.buttons[id].b.classList.toggle('sel', id === c); }
  set(id, v) { if (this.cache[id] !== v) { this.cache[id] = v; $(id).textContent = v; } }
  hit(kind) { const m = $('hitmark'); m.setAttribute('class', kind); void m.getBoundingClientRect(); m.classList.add('go'); }
  // The sensor operator's marks: one box per cluster of men or vehicle, dimmed while a building hides it.
  cluster() {
    const G = this.G, H = G.house, out = []; for (const s of G.soldiers.list) {
      if (s.side === 1 || G.air.hidden(s.x, s.z)) continue; const k = !s.id ? 'unk' : s.side === 2 ? 'civ' : 'en'; if (s.sam && s.id) { out.push({ m: [s], k, x: s.x, z: s.z, tag: 'MISSILE' }); continue; }
      if (s.perch) { let g = out.find((o) => o.b === s.perch); if (!g) out.push(g = { m: [], k, b: s.perch }); g.m.push(s); continue; } let g = out.find((o) => !o.b && !o.tag && o.k === k && Math.hypot(o.x - s.x, o.z - s.z) < 9); if (!g) out.push(g = { m: [], k, x: s.x, z: s.z }); g.m.push(s); if (s.rocket) g.rocket = true; if (s.hostage) g.host = true; }
    for (const v of G.vehicles.list) if (!v.dead && !v.friend && !v.block) out.push({ m: [v], k: 'en', x: v.x, z: v.z, tag: v.kind === 'tech' ? 'GUN' : v.kind === 'apc' ? 'ARMOR' : 'TRUCK' });
    for (const c of G.choppers.list) if (c.st !== 'off' && c.st !== 'down') out.push({ m: [c], k: 'en', air: true, tag: 'HELICOPTER' });
    for (const g of out) { let x = 0, z = 0; for (const s of g.m) { x += s.x; z += s.z; } g.x = x / g.m.length; g.z = z / g.m.length; g.gap = Math.hypot(g.x - H.x, g.z - H.z); g.near = g.k === 'en' && g.gap < 17; const p = G.plane.pos; g.hid = !g.b && !g.air && g.m.every((s) => G.structures.blocked(p.x, p.y, p.z, s.x, (s.y || 0) + 1.2, s.z)); } out.sort((a, b) => a.gap - b.gap); this.groups = out;
  }
  boxes(dt) {
    const G = this.G; if ((this.gt -= dt) <= 0) { this.gt = 0.22; if (G.mission.live) this.cluster(); else this.groups = []; } const c = G.view.camera, w = G.view.w, h = G.view.h, v = (this._w ||= c.position.clone()); let n = 0;
    if (G.settings.boxes) for (const g of this.groups) {
      if (n >= this.bx.length) break; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, k = 0; for (const s of g.m) { if (s.dead) continue; k++; for (const u of g.air ? [0, 4] : [0.1, 2]) { v.set(s.x, (s.y || 0) + u, s.z).project(c); const x = (v.x + 1) * w / 2, y = (1 - v.y) * h / 2; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } } if (!k || x1 < 0 || x0 > w || y1 < 0 || y0 > h) continue;
      const pad = g.tag ? 15 : 8, W = Math.max(24, x1 - x0 + pad * 2), T = Math.max(22, y1 - y0 + pad * 1.4), b = this.bx[n++], label = g.k === 'unk' ? '?' : g.host ? 'HOSTAGES' : g.k === 'civ' ? 'CIVILIAN' : g.tag || (g.b ? `${k} IN BUILDING` : g.rocket ? 'ROCKET' : k > 2 ? String(k) : ''); b.className = 'bx on ' + g.k + (g.tag === 'MISSILE' ? ' sam' : '') + (g.near ? ' near' : '') + (g.hid ? ' hid' : ''); b.style.transform = `translate(${((x0 + x1 - W) / 2).toFixed(1)}px,${((y0 + y1 - T) / 2).toFixed(1)}px)`; b.style.width = W.toFixed(0) + 'px'; b.style.height = T.toFixed(0) + 'px'; if (b.firstChild.textContent !== label) b.firstChild.textContent = label;
    } for (; n < this.bx.length; n++) if (this.bx[n].className !== 'bx') this.bx[n].className = 'bx';
  }
  // Edge arrows for the house and enemy vehicles when they are off screen.
  marks() {
    const G = this.G, c = G.view.camera, w = G.view.w, h = G.view.h, v = (this._v ||= c.position.clone()); let n = 0; const put = (x, y, z, label, cls) => {
      if (n >= this.mk.length) return; v.set(x, y, z).project(c); if (Math.abs(v.x) < 0.94 && Math.abs(v.y) < 0.92) return; const px = v.x * w / 2, py = -v.y * h / 2, k = Math.min((w / 2 - 78) / Math.abs(px || 1), (h / 2 - (py < 0 ? 62 : 34)) / Math.abs(py || 1)), m = this.mk[n++]; let X = px * k, Y = py * k; if (X > w * 0.24 && Y > h * 0.06) X = w * 0.24; m.className = 'mk on ' + cls; m.style.transform = `translate(${w / 2 + X}px,${h / 2 + Y}px)`; m.firstChild.style.transform = `rotate(${Math.atan2(py, px)}rad)`; if (m.lastChild.textContent !== label) m.lastChild.textContent = label; };
    if (G.mission.live) { const hc = G.helo; if (hc.st !== 'off' && hc.st !== 'down') put(hc.x, hc.y + 2, hc.z, 'HELICOPTER', 'fr'); const E = G.mission.escort; put(G.house.x, E ? 1 : 4, G.house.z, E ? (G.mission.def.kind === 'convoy' ? 'CONVOY' : 'SQUAD') : 'HOUSE', 'fr'); for (const p of this.pl || []) if (p.cls === 'hot') put(p.x, p.y, p.z, p.text.split(',')[0], 'nr'); this.guide(E, c, w, h, v); for (const g of this.groups) if (g.k !== 'civ' && (g.tag || g.m.length > 2 || g.near)) put(g.x, g.air ? 14 : 1, g.z, g.k === 'unk' ? 'UNKNOWN' : g.tag || (g.b ? 'BUILDING' : g.rocket ? 'ROCKET' : `${g.m.length} MEN`), g.near ? 'nr' : g.k === 'unk' ? 'uk' : 'en'); } else this.guide(null); for (; n < this.mk.length; n++) this.mk[n].className = 'mk';
  }
  // Name over the squad, and a dot on the place they are heading for.
  guide(E, c, w, h, v) {
    const at = (el, x, y, z, cls) => { v.set(x, y, z).project(c); const on = Math.abs(v.x) < 1 && Math.abs(v.y) < 0.98 && !(v.x > 0.42 && v.y < 0.04); if (el.className !== (on ? cls + ' on' : cls)) el.className = on ? cls + ' on' : cls; if (on) el.style.transform = `translate(${((v.x + 1) * w / 2).toFixed(1)}px,${((1 - v.y) * h / 2).toFixed(1)}px)`; };
    if (!E) { this.tag.className = 'tag'; this.goal.className = 'goal'; return; } const A = E.anchor, n = E.plan.stops[Math.min(E.i + (E.st === 'hold' ? 1 : 0), E.plan.stops.length - 1)], d = Math.round(Math.hypot(n.x - A.x, n.z - A.z)), t = `${n.name} ${d}M`; at(this.tag, A.x, A.y + 4.6, A.z, 'tag'); at(this.goal, n.x, 1, n.z, 'goal'); if (this.gl !== t) { this.gl = t; this.goal.firstChild.textContent = t; }
  }
  // Places the mission cares about: bridges, roadblocks, the hostage building, where the squad wants it.
  pins() { const G = this.G, L = this.pl = G.mission.pins(), c = G.view.camera, v = this._v; if (!v) return; this.pin.forEach((el, i) => { const p = L[i]; let on = false; if (p) { v.set(p.x, p.y, p.z).project(c); on = Math.abs(v.x) < 1 && Math.abs(v.y) < 0.96; } const cls = on ? 'pin on ' + p.cls : 'pin'; if (el.className !== cls) el.className = cls; if (!on) return; el.style.transform = `translate(${((v.x + 1) * G.view.w / 2).toFixed(1)}px,${((1 - v.y) * G.view.h / 2).toFixed(1)}px)`; if (el.firstChild.textContent !== p.text) el.firstChild.textContent = p.text; }); }
  banner(k) { const T = TIERS[k], b = $('banner'); b.replaceChildren(...[['small', `LEVEL ${k + 1} OF 5`], ['b', T.name], ['span', T.add]].map(([t, x]) => { const e = document.createElement(t); e.textContent = x; return e; })); b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); }
  crew() { const R = this.G.mission.roster(), key = R.map((r) => r.name + r.st).join(); if (this.ck === key) return; this.ck = key; $('squad').replaceChildren(...R.map((r) => { const e = document.createElement('i'); e.className = ['', 'hurt', 'dead'][r.st]; e.textContent = r.name; return e; })); }
  leads() { // where to aim so the shell meets a moving truck
    const G = this.G, W = G.weapons, c = G.view.camera, v = this._v; let n = 0; if (G.mission.live) for (const o of G.vehicles.list) { if (n >= 3) break; const p = G.vehicles.lead(o, G.plane.pos.distanceTo(v.set(o.x, o.y, o.z)) / CFG.guns[W.cur].speed, this._l); if (!p) continue; v.set(p.x, G.terrain.height(p.x, p.z), p.z).project(c); if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue; const m = this.ld[n++]; m.className = 'ld on'; m.style.transform = `translate(${((v.x + 1) * G.view.w / 2).toFixed(1)}px,${((1 - v.y) * G.view.h / 2).toFixed(1)}px)`; } for (; n < 3; n++) if (this.ld[n].className !== 'ld') this.ld[n].className = 'ld';
  }
  status() {
    const M = this.G.mission; if (M.state === 'idle') return; const E = M.escort; this.set('hname', E ? (M.def.kind === 'convoy' ? 'CONVOY' : 'SQUAD') : 'HOUSE'); this.crew(); const t = M.mode === 'story' ? M.left : 0, s = Math.ceil(t); const X = M.phase !== 'hold' && M.mode === 'story'; if (X && M.phase === 'relief') { this.set('clock', 'RELIEF COMING'); this.set('clocksub', 'KEEP THE EAST BRIDGE UP'); } else if (X) { this.set('clock', M.phase === 'inbound' ? 'LANDING' : M.phase === 'boarding' ? `BOARD ${M.aboard}/${M.men}` : 'LIFTING OFF'); this.set('clocksub', `HELICOPTER ${Math.ceil(this.G.helo.hp)}%`); } else this.set('clock', M.mode === 'story' ? `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}` : `WAVE ${Math.max(1, M.wave)}`); if (!X) this.set('clocksub', E ? E.status || (E.st === 'hold' ? (E.pin ? 'PINNED' : `HOLDING, ${E.stop.name}`) : E.pin > 0 ? 'PINNED DOWN' : `MOVING TO ${E.stop.name}`) : M.mode === 'story' ? (M.bridges.length ? 'UNTIL RELIEF' : 'EXTRACTION') : M.resting > 0 ? 'STAND BY' : `${M.hostiles} HOSTILE`);
    const h = Math.max(0, Math.ceil(M.integrity)); if (this.cache.h !== h) { this.cache.h = h; $('hbar').style.transform = `scaleX(${h / 100})`; $('house').classList.toggle('low', h < 35); } this.set('men', `${M.men}${E ? ' OF 4' : ''} MEN  ${M.stats.kills} KILL${M.stats.kills === 1 ? '' : 'S'}${M.stats.ran ? `  ${M.stats.ran} RAN` : ''}${M.stats.civ ? `  ${M.stats.civ} CIVILIAN` : ''}`);
  }
  update(dt) {
    const G = this.G, W = G.weapons; this.set('vname', MODE_NAMES[G.view.mode]); this.set('zname', CFG.zoomNames[G.plane.zoom]);
    for (const id in this.buttons) { const s = W.state[id], u = this.buttons[id], g = CFG.guns[id], k = s.reload > 0 ? 1 - s.reload / W.reloadTime(id) : s.ammo / W.rounds(id), w = Math.round(k * 50) * 2; if (u.w !== w) { u.w = w; u.bar.style.transform = `scaleX(${w / 100})`; } const t = s.reload > 0 ? s.reload.toFixed(0) + 's' : String(s.ammo); if (u.t !== t) { u.t = t; u.n.textContent = t; } const r = s.reload > 0; if (u.r !== r) { u.r = r; u.b.classList.toggle('rel', r); } }
    this.boxes(dt); this.pins(); this.marks(); const A = G.air, fl = !!G.mission.tier?.sam && G.mission.state !== 'idle'; if (this.fl !== fl) { this.fl = fl; $('flares').hidden = !fl; } this.set('flaren', `x${A.flares}`); const wn = A.warning ? 'MISSILE, HIT FLARES' : A.aiming && G.mission.live ? 'MISSILE MAN AIMING' : ''; this.set('warn', wn); $('flares').classList.toggle('go', A.warning); $('warn').classList.toggle('go', A.warning); this.leads(); if (this.sk !== W.strikes) { this.sk = W.strikes; $('strike').hidden = !W.strikes; $('strike').querySelector('b').textContent = `x${W.strikes}`; } if ((this.t -= dt) > 0) return; this.t = 0.12; this.status(); const p = G.plane, az = ((p.angle * 180 / Math.PI) % 360 + 360) % 360, s = W.state[W.cur];
    this.set('tele', `${MODE_NAMES[G.view.mode]}  ${CFG.guns[W.cur].name}  ${s.reload > 0 ? 'LOAD' : 'RDY'}\nALT ${Math.round(p.pos.y * 32.8 / 10) * 10 + 4000}  HDG ${String(Math.round((az + 90) % 360)).padStart(3, '0')}  RNG ${Math.round(p.pos.distanceTo(p.aim))}M${G.air.hull < 100 ? `  HULL ${G.air.hull}%` : ''}`);
    this.set('tof', s.reload > 0 ? 'RELOADING' : `TOF ${W.tof().toFixed(1)}`); $('tof').classList.toggle('warn', s.reload > 0);
    $('compass').style.transform = `rotate(${-az}deg)`;
    if (G.settings.fps) { const g = G.gov; this.set('fpsv', `${g.fps.toFixed(0)} FPS  low ${(g.low || 0).toFixed(0)}\ncpu ${G.cpu.toFixed(1)}ms  ${G.view.q.name}${g.capped ? ' 30-CAP' : ''}\n${G.view.pw}x${G.view.ph}  dc ${G.calls}  ${(G.tris / 1000).toFixed(0)}k\nbody ${G.physics.world.bodies.len()}  fx ${G.fx.live}`); }
  }
}
