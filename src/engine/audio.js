import { CFG } from '../config.js';
import { clamp, rand } from './util.js';

// Everything except the scraps of voice on the radio is synthesised at start-up, so there is nothing to license or download.
export class Audio {
  constructor() { this.ctx = null; this.buf = {}; this.muted = false; this.lastSmall = 0; }

  // Must be called from inside a tap handler on iOS.
  unlock() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} // play even with the ring switch on silent
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const c = this.ctx = new AC({ latencyHint: 'interactive' }); c.resume();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9; const comp = c.createDynamicsCompressor(); comp.threshold.value = -13; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.22; this.master.connect(comp); comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master); this.voice = c.createGain(); this.voice.gain.value = 1.25; this.voice.connect(this.master);
    this.synth(); this.eng = this.loop('engine', 0.34); this.rot = this.loop('rotor', 0); this.buzz = this.loop('buzz', 0);
    // Valley echo: two seconds of darkening noise. Explosions and the big gun are sent through it.
    const n = (c.sampleRate * 2.6) | 0, ir = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate; lp += (Math.random() * 2 - 1 - lp) * (0.04 + 0.4 * Math.exp(-t * 3)); d[i] = lp * Math.exp(-t * 2.1) * Math.min(1, t * 60) + (Math.abs(t - 0.31 - ch * 0.05) < 0.02 || Math.abs(t - 0.67 + ch * 0.06) < 0.03 ? lp * 1.2 : 0); } }
    this.verb = c.createConvolver(); this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 0.9; this.verb.connect(vg); vg.connect(this.sfx);
  }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume?.(); }
  mute(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05); }

  make(name, sec, fn) { const sr = this.ctx.sampleRate, n = (sec * sr) | 0, b = this.ctx.createBuffer(1, n, sr); fn(b.getChannelData(0), sr, n); this.buf[name] = b; }

  synth() {
    const N = () => Math.random() * 2 - 1;
    // Layered blast: a hard crack, a sub drop, a swelling body of torn noise, crackle, and a long rumble.
    // `grit` is deliberate mid-range distortion: a phone speaker can't play the sub, so that is what carries the weight.
    const boom = (name, sec, { sub0, sub1, sub = 1, subT, crack, cut0, cut1, body, grit = 0.6, rumble = 0, crackle = 0, late = 0, amp = 0.9 }) => this.make(name, sec, (d, sr, n) => {
      let a1 = 0, a2 = 0, b1 = 0, b2 = 0, r = 0, r2 = 0, ph = 0, mx = 0, pop = 0, pv = 0; for (let i = 0; i < n; i++) {
        const t = i / sr, w = N(), env = Math.exp(-t / body) + (late ? late * Math.exp(-(((t - 0.13) / 0.09) ** 2)) : 0), fc = cut1 + (cut0 - cut1) * Math.exp(-t * 6), k = 1 - Math.exp(-6.283 * fc / sr); a1 += (w - a1) * k; a2 += (a1 - a2) * k;
        b1 += (w - b1) * 0.16; b2 += (b1 - b2) * 0.022; const mid = Math.tanh((b1 - b2) * 5 * env * (1 + 0.6 * Math.sin(t * 61 + Math.sin(t * 23) * 3))) * grit; r += (N() - r) * 0.006; r2 += (r - r2) * 0.05; ph += (sub1 + (sub0 - sub1) * Math.exp(-t * 9)) / sr;
        if (crackle && Math.random() < crackle * 90 / sr * Math.exp(-t * 1.3)) pop = rand(0.3, 1); pop *= 0.994; pv += (w * pop - pv) * 0.35;
        let x = a2 * 4.2 * env + mid + Math.tanh(Math.sin(ph * 6.283) * 1.8) * Math.exp(-t / subT) * sub + w * Math.exp(-t * 110) * crack + r2 * 30 * rumble * Math.exp(-t / (body * 2.4)) * Math.min(1, t * 7) + pv * 0.7; x = Math.tanh(x * 1.5); d[i] = x * Math.min(1, i / 20) * Math.min(1, (n - i) / (sr * 0.25)); mx = Math.max(mx, Math.abs(d[i])); }
      for (let i = 0; i < n; i++) d[i] *= amp / mx;
    });
    boom('s25', 0.34, { sub0: 170, sub1: 62, sub: 1.1, subT: 0.055, crack: 1.4, cut0: 3600, cut1: 500, body: 0.05, grit: 0.9, amp: 0.8 });
    boom('s40', 1.0, { sub0: 150, sub1: 44, sub: 1.3, subT: 0.16, crack: 1.3, cut0: 3000, cut1: 300, body: 0.14, grit: 0.9, rumble: 0.3, amp: 0.95 });
    boom('s105', 3.2, { sub0: 130, sub1: 30, sub: 1.5, subT: 0.42, crack: 1.8, cut0: 3400, cut1: 170, body: 0.42, grit: 1.1, rumble: 0.8, late: 0.5, amp: 1 });
    boom('e25', 0.6, { sub0: 140, sub1: 55, sub: 0.8, subT: 0.07, crack: 0.9, cut0: 2600, cut1: 340, body: 0.09, grit: 0.7, crackle: 0.6, amp: 0.65 });
    boom('e40', 2.6, { sub0: 115, sub1: 34, sub: 1.3, subT: 0.3, crack: 1.1, cut0: 2600, cut1: 190, body: 0.36, grit: 0.95, rumble: 0.7, crackle: 0.8, late: 0.4, amp: 0.95 });
    boom('e105', 6.5, { sub0: 95, sub1: 24, sub: 1.6, subT: 0.75, crack: 1.4, cut0: 2800, cut1: 120, body: 0.95, grit: 1.15, rumble: 1.1, crackle: 1.2, late: 0.7, amp: 1 });
    boom('gun', 0.16, { sub0: 400, sub1: 160, sub: 0.5, subT: 0.03, crack: 0.9, cut0: 3000, cut1: 900, body: 0.03, grit: 0.6, amp: 0.4 });
    this.make('fall', 2.6, (d, sr, n) => { let a = 0, g = 0, hit = 0; for (let i = 0; i < n; i++) { const t = i / sr; if (Math.random() < 26 / sr * Math.exp(-t * 1.1) * 3) hit = rand(0.4, 1); hit *= 0.9985; a += (N() - a) * 0.09; g += (a - g) * 0.2; d[i] = Math.tanh(g * 3.2 * (0.35 * Math.exp(-t * 1.6) + hit * Math.exp(-t * 0.9))) * 0.8 * Math.min(1, t * 20) * Math.min(1, (n - i) / 9000); } });
    this.make('clunk', 0.5, (d, sr, n) => { for (let i = 0; i < n; i++) { const t = i / sr, t2 = t - 0.19, f = (q, x) => (q < 0 ? 0 : Math.exp(-q * 38) * (Math.sin(q * 6.283 * x) + 0.6 * Math.sin(q * 6.283 * x * 2.76) + N() * 0.5)); d[i] = Math.tanh(f(t, 310) + f(t2, 190) * 1.3) * 0.5; } });
    this.make('click', 0.05, (d, sr, n) => { for (let i = 0; i < n; i++) d[i] = Math.sin(i / sr * 6.283 * 1500) * Math.exp(-i / sr * 130) * 0.4; });
    this.make('beep', 0.32, (d, sr, n) => { for (let i = 0; i < n; i++) { const t = i / sr, on = t < 0.09 || (t > 0.14 && t < 0.23); d[i] = on ? Math.sin(t * 6.283 * 980) * 0.3 : 0; } });
    this.make('servo', 0.2, (d, sr, n) => { let a = 0; for (let i = 0; i < n; i++) { const t = i / sr; a += (N() - a) * 0.4; d[i] = (Math.sin(t * 6.283 * (500 + 900 * t)) * 0.16 + a * 0.12) * Math.sin(Math.PI * i / n); } });
    // Radio static: hiss that swells in syllables, crackle, dropouts, and a faint off-station whistle. B is the squad's hand radio, much rougher.
    for (const [name, crack, drop, tone] of [['staticA', 14, 0.12, 0.03], ['staticB', 45, 0.3, 0.05]]) this.make(name, 5, (d, sr, n) => {
      let a = 0, b = 0, syl = 0, want = 0, next = 0, gate = 1, pop = 0, ph = 0, fade = 0; for (let i = 0; i < n; i++) {
        if (i >= next) { next = i + sr * rand(0.07, 0.24); want = Math.random() < 0.24 ? 0.12 : rand(0.4, 1); gate = Math.random() < drop ? 0.3 : 1; }
        const t = i / sr, w = N(); syl += (want * gate - syl) * 0.0022; a += (w - a) * 0.4; b += (a - b) * 0.09; if (Math.random() < crack / sr) pop = rand(0.4, 1) * (Math.random() < 0.5 ? -1 : 1); pop *= 0.965; fade = 0.8 + 0.2 * Math.sin(t * 1.2566 * 3);
        ph += (1050 + 260 * Math.sin(t * 1.2566) + 90 * Math.sin(t * 1.2566 * 7)) / sr; d[i] = Math.tanh(((a - b) * (0.42 + 0.95 * syl) * fade + pop * 0.5 + Math.sin(ph * 6.283) * tone * (1 - syl)) * 1.1) * 0.6 * Math.min(1, i / 200, (n - i) / 200); }
    });
    this.make('squelch', 0.13, (d, sr, n) => { let a = 0; for (let i = 0; i < n; i++) { const w = N(); a += (w - a) * 0.5; d[i] = a * 0.8 * (1 - i / n) ** 0.5 * (i / n < 0.12 ? 0.3 : 1); } });
    // Four-engine turboprop drone. Whole cycles per loop so it never clicks.
    // The small gun fires 25 a second, too fast for separate sounds: one loop, switched on while rounds leave.
    this.make('buzz', 0.4, (d, sr, n) => { let a = 0, b = 0; for (let i = 0; i < n; i++) { const t = (i / sr) % 0.04, k = (i / sr / 0.04) | 0, w = N(); a += (w - a) * 0.34; b += (a - b) * 0.05; d[i] = Math.tanh(((a - b) * 2.6 + Math.sin(t * 6.283 * 95) * 0.9) * Math.exp(-t * 62) * (0.85 + 0.15 * Math.sin(k * 2.3)) * 1.5) * 0.8 * Math.min(1, t * 2500 + 0.2, (n - i) / 40); } });
    this.make('rotor', 1, (d, sr, n) => { let a = 0, b = 0; for (let i = 0; i < n; i++) { const t = i / sr, p = (t * 12) % 1, w = N(); a += (w - a) * 0.12; b += (a - b) * 0.03; d[i] = Math.tanh((a - b) * 5 * Math.exp(-p * 5) + Math.sin(p * 6.283 * 5) * Math.exp(-p * 7) * 0.8 + (a - b) * 0.8) * 0.7 * Math.min(1, i / 60, (n - i) / 60); } });
    this.make('jet', 6, (d, sr, n) => { let a = 0, b = 0; for (let i = 0; i < n; i++) { const t = i / sr, e = Math.exp(-(((t - 3.9) / (t < 3.9 ? 1.1 : 0.7)) ** 2)), k = 0.03 + 0.3 * e; a += (N() - a) * k; b += (a - b) * 0.02; d[i] = Math.tanh((a - b) * 6 * e) * 0.9; } });
    this.make('engine', 4, (d, sr, n) => {
      const L = n / sr, H = [[68, 1], [69, 0.8], [68.5, 0.7], [136, 0.7], [138.25, 0.5], [204.5, 0.42], [272, 0.3], [340.25, 0.18], [17, 0.5]].map(([f, a]) => [Math.round(f * L) / L, a, Math.random() * 6]); let a = 0, b = 0; const ns = new Float32Array(n + 8000); for (let i = 0; i < ns.length; i++) { a += (N() - a) * 0.05; b += (a - b) * 0.3; ns[i] = b; }
      for (let i = 0; i < n; i++) { let s = 0; for (const [f, g, p] of H) s += Math.sin(i / sr * 6.2831853 * f + p) * g; const x = i < 8000 ? i / 8000 : 1, nz = ns[i] * x + (i < 8000 ? ns[n + i] * (1 - x) : 0); d[i] = Math.tanh(s * 0.24 + nz * 2.4) * 0.5; }
    });
  }

  loop(name, gain) { const s = this.ctx.createBufferSource(); s.buffer = this.buf[name]; s.loop = true; const g = this.ctx.createGain(); g.gain.value = gain; s.connect(g); g.connect(this.sfx); s.start(); return g; }
  play(name, { wet = 0, gain = 1, rate = 1, delay = 0, pan = 0, cut = 0, out = this.sfx, dur = 0 } = {}) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.buf[name]) return null; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = this.buf[name]; s.playbackRate.value = rate; g.gain.value = gain; let n = s;
    if (cut) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; n.connect(f); n = f; } if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -0.8, 0.8); n.connect(p); n = p; }
    n.connect(g); g.connect(out); if (wet && this.verb) { const v = c.createGain(); v.gain.value = wet; g.connect(v); v.connect(this.verb); } s.start(c.currentTime + delay, 0, dur || undefined); return s;
  }
  rotor(k) { if (this.rot && Math.abs((this.rk || 0) - k) > 0.02) { this.rk = k; this.rot.gain.setTargetAtTime(k * 0.5, this.ctx.currentTime, 0.2); } }
  // Light first, sound later.
  world(name, pos, G, o = {}) {
    const d = G.plane.pos.distanceTo(pos.isVector3 ? pos : { x: pos.x, y: pos.y || 0, z: pos.z }), q = this._v ||= G.plane.pos.clone(); q.set(pos.x, pos.y || 0, pos.z).project(G.view.camera);
    this.play(name, { ...o, delay: d / 343 * CFG.soundDelay + (o.delay || 0), pan: clamp(q.x * 0.4, -0.6, 0.6), rate: (o.rate || 1) * rand(0.92, 1.07) });
  }

  attach(G) {
    G.view.onBolt = () => G.playing && this.play('e105', { gain: 0.5, rate: 0.55, cut: 420, delay: rand(0.5, 2.2), wet: 0.6, pan: rand(-0.6, 0.6) }); G.bus.on('strike', () => this.play('jet', { gain: 0.9 }));
    const zoomGain = () => [0.8, 0.95, 1.1][G.plane.zoom];
    G.bus.on('fire', ({ id }) => { if (id === 'g25') { if (this.buzz) { const g = this.buzz.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(0.62, t); g.setTargetAtTime(0, t + 0.075, 0.03); } return; } this.play(id === 'g25' ? 's25' : id === 'g40' ? 's40' : 's105', { gain: id === 'g25' ? 0.5 : id === 'g40' ? 0.9 : 1.35, wet: id === 'g105' ? 0.5 : id === 'g40' ? 0.2 : 0, rate: rand(0.95, 1.05) }); if (id === 'g105') this.play('clunk', { gain: 0.5, delay: 0.9 }); })
      .on('blast', (b) => {
        if (b.id === 'g25') { const t = this.ctx?.currentTime || 0; if (t - this.lastSmall > 0.085) { this.lastSmall = t; this.world('e25', b, G, { gain: 0.42 * zoomGain(), cut: 1500 }); } }
        else { if (b.id === 'g105') { // crack, then the deep body, then dirt and rubble raining down; the engines drop away under it
          this.world('e40', b, G, { gain: 0.8, cut: 2400, rate: 0.8 }); this.world('e105', b, G, { gain: 1.1, cut: 240, rate: 0.62, wet: 0.9, delay: 0.05 }); this.world('fall', b, G, { gain: 0.5, cut: 1600, delay: 1.5, rate: 0.8 }); if (this.eng) { const e = this.eng.gain, t = this.ctx.currentTime; e.cancelScheduledValues(t); e.setTargetAtTime(0.06, t + 0.1, 0.05); e.setTargetAtTime(0.34, t + 1.1, 0.7); } }
          this.world(b.id === 'g105' ? 'e105' : 'e40', b, G, { gain: (b.id === 'g105' ? 1.9 : 1.25) * zoomGain(), cut: b.id === 'g105' ? 620 : 950, wet: b.id === 'g105' ? 0.8 : 0.4, rate: b.id === 'rocket' ? 1.25 : 1 }); }
        if (b.voxels > 40) this.world('fall', b, G, { cut: 1300, gain: Math.min(0.8, 0.25 + b.voxels / 500), delay: 0.25 });
      })
      .on('collapse', (c) => { if (c.voxels > 12) this.world('fall', c, G, { cut: 1300, gain: Math.min(1, 0.3 + c.voxels / 400), rate: c.voxels > 200 ? 0.75 : 1 }); })
      .on('reloaded', (id) => { if (id !== 'g25' || G.weapons.cur === id) this.play('clunk', { gain: id === 'g105' ? 0.6 : 0.3, rate: id === 'g105' ? 0.8 : 1.3 }); })
      .on('gun', () => this.play('servo', { gain: 0.8 })).on('dry', () => this.play('click', { gain: 0.6, rate: 0.6 })).on('ui', () => this.play('click', { gain: 0.5 })).on('alarm', () => this.play('beep', { gain: 0.8 }));
  }
}
