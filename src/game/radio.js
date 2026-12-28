import { LINES, SPEAKERS } from './lines.js';
import CLIPS from './voices.json';
import VOICES from './voices.bin?url'; // hashed file name, so clips and offsets always come from the same build
import { pick } from '../engine/util.js';

// Seconds before a category may repeat, and how urgent it is (higher interrupts the queue).
const RULE = { kill: [9, 1], multi: [7, 2], vehicle: [4, 3], miss: [12, 1], building: [16, 1], danger: [13, 5], close: [9, 6], friendly_kill: [3, 9], friendly_down: [7, 6], near_house: [18, 5], rocket: [14, 4], occluded: [24, 1], thanks: [30, 1], dismount: [14, 3], gun105: [22, 1], garrison: [20, 4], garrison_down: [12, 3], tank: [15, 4], final: [0, 7], landed: [0, 7], strike: [2, 5], storm: [60, 2], house_60: [999, 5], house_30: [999, 6], clear: [20, 3],
  move: [6, 5], pinned: [14, 5], amb_trees: [10, 4], amb_barn: [10, 4], amb_cellar: [10, 4], chop_in: [8, 5], chop_drop: [10, 3], chop_down: [4, 4], armor: [12, 5], bounce: [16, 4], smoke: [40, 1], last_run: [0, 6], win_farm: [0, 7], at_house: [0, 5], at_shops: [0, 5], at_mill: [0, 5], at_green: [0, 5] };

export class Radio {
  constructor(G) { this.G = G; this.q = []; this.last = {}; this.busy = 0; this.t = 0; this.bag = {}; this.el = document.getElementById('caption'); fetch(VOICES).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => { this.bin = b; }).catch(() => {}); }
  reset() { this.q.length = 0; this.last = {}; this.hush(); }
  hush() { this.busy = 0; try { this.src?.stop(); this.bed?.stop(); } catch {} this.el.classList.remove('on'); }
  // Say a random line from a category, or every line of it in order with all=true.
  say(key, { all = false, delay = 0 } = {}) {
    const [cool, pri] = RULE[key] || [0, 4]; if (this.t - (this.last[key] ?? -1e9) < cool) return false; if (pri <= 1 && (this.busy > 0 || this.q.length)) return false; if (this.q.length > 3 && pri < 5) return false;
    this.last[key] = this.t; const n = LINES[key].length; let ids; if (all) ids = [...Array(n).keys()]; else { let b = this.bag[key]; if (!b?.length) b = this.bag[key] = [...Array(n).keys()]; ids = b.splice((Math.random() * b.length) | 0, 1); }
    if (pri >= 9) { this.q = this.q.filter((x) => x.pri >= 9); if (this.cur?.pri < 9) this.hush(); } for (const i of ids) this.q.push({ key, i, pri, at: this.t + delay, born: this.t }); this.q.sort((a, b) => b.pri - a.pri || a.born - b.born || a.i - b.i); return true;
  }
  update(dt) {
    this.t += dt; if (this.busy > 0 && (this.busy -= dt) <= 0) { this.el.classList.remove('on'); this.gap = 0.28; } if (this.busy > 0 || (this.gap = (this.gap || 0) - dt) > 0) return;
    const i = this.q.findIndex((x) => x.at <= this.t); if (i < 0) return; const x = this.q.splice(i, 1)[0]; if (x.pri < 4 && this.t - x.at > 6) return; this.speak(x);
  }
  async speak(x) {
    const [who, text] = LINES[x.key][x.i], a = this.G.audio, clip = CLIPS[x.key]?.[x.i], dur = clip ? clip[2] : 0.6 + text.length * 0.055; this.cur = x; this.busy = dur + 0.5; this.el.className = 'on ' + (who === 'GND' ? 'gnd' : '') + (x.pri >= 5 ? ' hot' : ''); this.el.innerHTML = ''; const b = document.createElement('b'); b.textContent = SPEAKERS[who]; this.el.append(b, ' ' + text); this.log?.push(text);
    if (!a.ctx) return; a.play('squelch', { gain: 0.35, out: a.voice }); this.bed = a.play('static', { gain: who === 'GND' ? 0.16 : 0.07, out: a.voice, dur: dur + 0.35 }); a.play('squelch', { gain: 0.45, out: a.voice, delay: dur + 0.3, rate: 0.85 });
    if (this.bin && clip) try { const buf = await a.ctx.decodeAudioData(this.bin.slice(clip[0], clip[0] + clip[1])); if (this.cur !== x) return; const s = this.src = a.ctx.createBufferSource(); s.buffer = buf; s.connect(a.voice); s.start(a.ctx.currentTime + 0.12); a.sfx.gain.setTargetAtTime(0.62, a.ctx.currentTime, 0.08); a.sfx.gain.setTargetAtTime(1, a.ctx.currentTime + dur, 0.25); } catch {}
  }
  attach(bus) {
    bus.on('strike', () => this.say('strike')).on('view', () => { if (this.G.mission.live && this.G.map.env?.dust && this.G.view.mode === 0) this.say('storm', { delay: 1 }); });
    let misses = 0; const G = this.G, m = () => G.mission.live;
    bus.on('blast', (b) => {
      if (b.owner !== 'player' || !m()) return; if (b.friendly) this.say('friendly_kill'); else if (b.nearFriend) this.say('close');
      if (b.bounce) this.say('bounce'); if (b.id === 'g105' && !b.friendly) this.say('smoke', { delay: 2.5 });
      const v = b.vehicles, k = b.kills; if (b.chopper) misses = 0; else if (v) this.say('vehicle'); else if (k >= 3) this.say('multi'); else if (k) { if (Math.random() < 0.45) this.say('kill'); else if (b.nearHouse && Math.random() < 0.5) this.say('thanks'); } if (k || v) misses = 0; else if (b.voxels > 120 && !b.house) this.say('building'); else if (b.id !== 'g25' && b.enemyNear && ++misses >= 2) { misses = 0; this.say('miss'); }
      if (b.occluded && !k) this.say('occluded');
    }).on('danger', () => this.say('danger')).on('dismount', () => m() && this.say('dismount', { delay: 0.5 })).on('collapse', (c) => m() && c.voxels > 250 && !c.building.isHouse && this.say('building')).on('reloaded', (id) => { if (id === 'g105' && m() && Math.random() < 0.5) this.say('gun105'); });
  }
}
