import { LINES, SPEAKERS } from './lines.js';
import SCRAPS from './scraps.json';
import SOUND from './scraps.bin?url'; // hashed file name, so sound and offsets always come from the same build
import { pick, rand } from '../engine/util.js';

const SPEECH = 0.1; // how much of a transmission is voice. The rest is static, and the caption carries the words.

// Seconds before a category may repeat, and how urgent it is (higher interrupts the queue).
const RULE = { kill: [9, 1], multi: [7, 2], vehicle: [4, 3], miss: [12, 1], building: [16, 1], danger: [13, 5], close: [9, 6], friendly_kill: [3, 9], friendly_down: [7, 6], near_house: [18, 5], rocket: [14, 4], occluded: [24, 1], thanks: [30, 1], dismount: [14, 3], gun105: [22, 1], garrison: [20, 4], garrison_down: [12, 3], tank: [15, 4], final: [0, 7], landed: [0, 7], strike: [2, 5], storm: [60, 2], house_60: [999, 5], house_30: [999, 6], clear: [20, 3], awe: [17, 3], run: [22, 2], crawl: [40, 2], help: [45, 3], enemy_hit: [21, 3], enemy_run: [30, 2],
  man_hurt: [4, 7], man_up: [10, 3], brief_id: [0, 5], civ_seen: [16, 4], civ_kill: [3, 9], smoke_up: [30, 3], sam_seen: [8, 8], sam_up: [3, 9], sam_miss: [6, 6], plane_hit: [3, 9], call: [10, 8], call_good: [10, 6], call_bad: [10, 6], reroute: [20, 5], reroute_gone: [10, 5], last_dash: [0, 6], win_walk: [0, 7], road_block: [8, 6], road_clear: [8, 5], truck_lost: [4, 8], host_careful: [6, 8], host_got: [0, 7], bridge_careful: [10, 7], bridge_down: [0, 6], relief: [0, 7],
  move: [6, 5], pinned: [14, 5], amb_trees: [10, 4], amb_barn: [10, 4], amb_cellar: [10, 4], chop_in: [8, 5], chop_drop: [10, 3], chop_down: [4, 4], armor: [12, 5], bounce: [16, 4], smoke: [40, 1], last_run: [0, 6], win_farm: [0, 7], at_house: [0, 5], at_shops: [0, 5], at_mill: [0, 5], at_green: [0, 5] };

export class Radio {
  constructor(G) { this.G = G; this.q = []; this.last = {}; this.busy = 0; this.t = 0; this.bag = {}; this.el = document.getElementById('caption'); fetch(SOUND).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => { this.bin = b; }).catch(() => {}); }
  reset() { this.q.length = 0; this.last = {}; this.hush(); }
  hush() { this.busy = 0; for (const n of this.on || []) try { n.stop(); } catch {} this.on = []; this.el.classList.remove('on'); }
  // Say a random line from a category, or every line of it in order with all=true.
  say(key, { all = false, delay = 0, m = '' } = {}) {
    const [cool, pri] = RULE[key] || [0, 4]; if (this.t - (this.last[key] ?? -1e9) < cool) return false; if (pri <= 1 && (this.busy > 0 || this.q.length)) return false; if (this.q.length > 3 && pri < 5) return false;
    this.last[key] = this.t; const n = LINES[key].length; let ids; if (all) ids = [...Array(n).keys()]; else { let b = this.bag[key]; if (!b?.length) b = this.bag[key] = [...Array(n).keys()]; ids = b.splice((Math.random() * b.length) | 0, 1); }
    if (pri >= 9) { this.q = this.q.filter((x) => x.pri >= 9); if (this.cur?.pri < 9) this.hush(); } for (const i of ids) this.q.push({ key, i, pri, m, at: this.t + delay, born: this.t }); this.q.sort((a, b) => b.pri - a.pri || a.born - b.born || a.i - b.i); return true;
  }
  update(dt) {
    this.t += dt; if (this.busy > 0 && (this.busy -= dt) <= 0) { this.el.classList.remove('on'); this.gap = 0.28; } if (this.busy > 0 || (this.gap = (this.gap || 0) - dt) > 0) return;
    const i = this.q.findIndex((x) => x.at <= this.t); if (i < 0) return; const x = this.q.splice(i, 1)[0]; if (x.pri < 4 && this.t - x.at > 6) return; this.speak(x);
  }
  speak(x) {
    const [who, raw] = LINES[x.key][x.i], text = raw.replaceAll('{m}', x.m ? x.m[0] + x.m.slice(1).toLowerCase() : 'One of ours'), a = this.G.audio, dur = Math.max(1.3, 0.6 + text.length * 0.055); this.cur = x; this.busy = dur + 0.5; this.el.className = 'on ' + (who === 'GND' ? 'gnd' : who === 'ENY' ? 'eny' : '') + (x.pri >= 5 ? ' hot' : ''); this.el.innerHTML = ''; const b = document.createElement('b'); b.textContent = SPEAKERS[who]; this.el.append(b, ' ' + text); this.log?.push(text);
    if (!a.ctx) return; if (this.bin && !this.buf) { const d = this.bin; this.bin = null; this.buf = 'wait'; a.ctx.decodeAudioData(d).then((q) => { this.buf = q; }).catch(() => {}); }
    this.on = this.transmit(a, who, dur, x.pri >= 5); a.sfx.gain.setTargetAtTime(0.78, a.ctx.currentTime, 0.08); a.sfx.gain.setTargetAtTime(1, a.ctx.currentTime + dur, 0.25);
  }
  // Key up, static that rises and falls like someone talking under it, a few torn-off bits of voice, key down.
  transmit(a, who, dur, hot) {
    const c = a.ctx, t0 = c.currentTime + 0.05, rough = who === 'GND' || who === 'ENY', on = [], bed = c.createBufferSource(), g = c.createGain(), lvl = (rough ? 0.62 : 0.44) * (hot ? 1.15 : 1); a.play('squelch', { gain: 0.4, out: a.voice });
    bed.buffer = a.buf[rough ? 'staticB' : 'staticA']; bed.loop = true; bed.playbackRate.value = rand(0.93, 1.07); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(lvl, t0 + 0.05); g.gain.setValueAtTime(lvl, t0 + dur + 0.2); g.gain.linearRampToValueAtTime(0, t0 + dur + 0.28); bed.connect(g); g.connect(a.voice); bed.start(t0, rand(0, 4)); bed.stop(t0 + dur + 0.3); on.push(bed); a.play('squelch', { gain: 0.5, out: a.voice, delay: dur + 0.3, rate: 0.85 });
    if (this.buf?.duration) { let left = dur * SPEECH; const n = Math.max(1, Math.round(left / 0.26)), bag = [...SCRAPS[who] || SCRAPS.GND]; for (let i = 0; i < n && left > 0.06; i++) { const [at, len] = bag.splice((Math.random() * bag.length) | 0, 1)[0], d = Math.min(len, left), s = c.createBufferSource(), v = c.createGain(), t = t0 + dur * (i + rand(0.2, 0.75)) / n; left -= d;
      s.buffer = this.buf; s.playbackRate.value = rand(0.94, 1.05); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(lvl * 1.15, t + 0.02); v.gain.setValueAtTime(lvl * 1.15, t + d - 0.02); v.gain.linearRampToValueAtTime(0, t + d); s.connect(v); v.connect(a.voice); s.start(t, at, d * 1.06); on.push(s); } }
    return on;
  }
  attach(bus) {
    bus.on('strike', () => this.say('strike')).on('view', () => { if (this.G.mission.live && this.G.map.env?.dust && this.G.view.mode === 0) this.say('storm', { delay: 1 }); });
    let misses = 0; const G = this.G, m = () => G.mission.live;
    bus.on('blast', (b) => {
      if (b.owner !== 'player' || !m()) return; if (b.friendly) this.say('friendly_kill'); else if (b.nearFriend) this.say('close');
      if (b.bounce) this.say('bounce'); if (b.id === 'g105' && !b.friendly) { if (b.kills || b.vehicles || b.voxels > 200) { if (Math.random() < 0.55) this.say('awe', { delay: 1.3 }); else this.say('enemy_hit', { delay: 1.8 }); } else this.say('smoke', { delay: 2.5 }); }
      const v = b.vehicles, k = b.kills; if (b.chopper) misses = 0; else if (v) this.say('vehicle'); else if (k >= 3) this.say('multi'); else if (k) { if (Math.random() < 0.45) this.say('kill'); else if (b.nearHouse && Math.random() < 0.5) this.say('thanks'); } if (k || v) misses = 0; else if (b.voxels > 120 && !b.house) this.say('building'); else if (b.id !== 'g25' && b.enemyNear && ++misses >= 2) { misses = 0; this.say('miss'); }
      if (b.occluded && !k) this.say('occluded');
    }).on('panic', (e) => { if (!m()) return; if (e.st === 'flee') this.say(Math.random() < 0.6 ? 'run' : 'enemy_run', { delay: 1.5 }); else this.say(e.st, { delay: 1 }); }).on('danger', () => this.say('danger')).on('dismount', () => m() && this.say('dismount', { delay: 0.5 })).on('collapse', (c) => m() && c.voxels > 250 && !c.building.isHouse && this.say('building')).on('reloaded', (id) => { if (id === 'g105' && m() && Math.random() < 0.5) this.say('gun105'); });
  }
}
