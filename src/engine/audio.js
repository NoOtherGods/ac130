import { CFG } from '../config.js';
import { clamp, rand } from './util.js';

// Everything except the voices is synthesised at start-up, so there is nothing to license or download.
export class Audio {
  constructor() { this.ctx = null; this.buf = {}; this.muted = false; this.lastSmall = 0; }

  // Must be called from inside a tap handler on iOS.
  unlock() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} // play even with the ring switch on silent
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const c = this.ctx = new AC({ latencyHint: 'interactive' }); c.resume();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9; const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22; this.master.connect(comp); comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master); this.voice = c.createGain(); this.voice.gain.value = 1.25; this.voice.connect(this.master);
    this.synth(); this.loop('engine', 0.2);
  }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume?.(); }
  mute(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05); }

  make(name, sec, fn) { const sr = this.ctx.sampleRate, n = (sec * sr) | 0, b = this.ctx.createBuffer(1, n, sr); fn(b.getChannelData(0), sr, n); this.buf[name] = b; }

  synth() {
    const N = () => Math.random() * 2 - 1;
    // Layered blast: crack, pitched-down body, rolling low-passed noise tail. Saturated so it survives phone speakers.
    const boom = (name, sec, { f0, f1, crack, cut0, cut1, decay, drive, rumble = 0, amp = 0.9 }) => this.make(name, sec, (d, sr, n) => {
      let lp = 0, lp2 = 0, r = 0, ph = 0, mx = 0; for (let i = 0; i < n; i++) {
        const t = i / sr, e = Math.exp(-t / decay), k = 1 - Math.exp(-2 * Math.PI * (cut1 + (cut0 - cut1) * Math.exp(-t * 7)) / sr), w = N(); lp += (w - lp) * k; lp2 += (lp - lp2) * k; r += (N() - r) * 0.004;
        ph += (f1 + (f0 - f1) * Math.exp(-t * 11)) / sr; const roll = 0.75 + 0.25 * Math.sin(t * 9 + Math.sin(t * 5) * 2);
        let s = lp2 * 3.4 * e * roll + Math.sin(ph * 6.283) * Math.exp(-t / (decay * 0.42)) * 0.95 + w * Math.exp(-t * 85) * crack + r * 9 * rumble * Math.exp(-t / (decay * 1.7)); s = Math.tanh(s * drive); d[i] = s * Math.min(1, i / 30) * Math.min(1, (n - i) / (sr * 0.12)); mx = Math.max(mx, Math.abs(d[i])); }
      for (let i = 0; i < n; i++) d[i] *= amp / mx;
    });
    boom('s25', 0.24, { f0: 260, f1: 90, crack: 1.1, cut0: 4200, cut1: 700, decay: 0.045, drive: 2.6, amp: 0.6 });
    boom('s40', 0.7, { f0: 210, f1: 62, crack: 0.9, cut0: 3200, cut1: 380, decay: 0.12, drive: 2.6, amp: 0.8 });
    boom('s105', 2.4, { f0: 170, f1: 40, crack: 1.2, cut0: 3600, cut1: 210, decay: 0.42, drive: 3.2, rumble: 0.7, amp: 1 });
    boom('e25', 0.4, { f0: 190, f1: 80, crack: 0.5, cut0: 2600, cut1: 420, decay: 0.07, drive: 1.8, amp: 0.5 });
    boom('e40', 1.6, { f0: 150, f1: 48, crack: 0.6, cut0: 2400, cut1: 230, decay: 0.28, drive: 2.4, rumble: 0.4, amp: 0.8 });
    boom('e105', 4.2, { f0: 120, f1: 32, crack: 0.8, cut0: 2600, cut1: 150, decay: 0.85, drive: 3.4, rumble: 1, amp: 1 });
    boom('gun', 0.16, { f0: 400, f1: 160, crack: 0.7, cut0: 3000, cut1: 900, decay: 0.03, drive: 1.6, amp: 0.4 });
    this.make('fall', 2.6, (d, sr, n) => { let a = 0, g = 0, hit = 0; for (let i = 0; i < n; i++) { const t = i / sr; if (Math.random() < 26 / sr * Math.exp(-t * 1.1) * 3) hit = rand(0.4, 1); hit *= 0.9985; a += (N() - a) * 0.09; g += (a - g) * 0.2; d[i] = Math.tanh(g * 3.2 * (0.35 * Math.exp(-t * 1.6) + hit * Math.exp(-t * 0.9))) * 0.8 * Math.min(1, t * 20) * Math.min(1, (n - i) / 9000); } });
    this.make('clunk', 0.5, (d, sr, n) => { for (let i = 0; i < n; i++) { const t = i / sr, t2 = t - 0.19, f = (q, x) => (q < 0 ? 0 : Math.exp(-q * 38) * (Math.sin(q * 6.283 * x) + 0.6 * Math.sin(q * 6.283 * x * 2.76) + N() * 0.5)); d[i] = Math.tanh(f(t, 310) + f(t2, 190) * 1.3) * 0.5; } });
    this.make('click', 0.05, (d, sr, n) => { for (let i = 0; i < n; i++) d[i] = Math.sin(i / sr * 6.283 * 1500) * Math.exp(-i / sr * 130) * 0.4; });
    this.make('beep', 0.32, (d, sr, n) => { for (let i = 0; i < n; i++) { const t = i / sr, on = t < 0.09 || (t > 0.14 && t < 0.23); d[i] = on ? Math.sin(t * 6.283 * 980) * 0.3 : 0; } });
    this.make('servo', 0.2, (d, sr, n) => { let a = 0; for (let i = 0; i < n; i++) { const t = i / sr; a += (N() - a) * 0.4; d[i] = (Math.sin(t * 6.283 * (500 + 900 * t)) * 0.16 + a * 0.12) * Math.sin(Math.PI * i / n); } });
    this.make('static', 1.6, (d, sr, n) => { let a = 0, b = 0, g = 0.5; for (let i = 0; i < n; i++) { if (i % 900 === 0) g = rand(0.25, 1); const w = N(); a += (w - a) * 0.42; b += (a - b) * 0.06; d[i] = (a - b) * g * 0.6; } });
    this.make('squelch', 0.13, (d, sr, n) => { let a = 0; for (let i = 0; i < n; i++) { const w = N(); a += (w - a) * 0.5; d[i] = a * 0.8 * (1 - i / n) ** 0.5 * (i / n < 0.12 ? 0.3 : 1); } });
    // Four-engine turboprop drone. Whole cycles per loop so it never clicks.
    this.make('engine', 4, (d, sr, n) => {
      const L = n / sr, H = [[68, 1], [69, 0.8], [68.5, 0.7], [136, 0.7], [138.25, 0.5], [204.5, 0.42], [272, 0.3], [340.25, 0.18], [17, 0.5]].map(([f, a]) => [Math.round(f * L) / L, a, Math.random() * 6]); let a = 0, b = 0; const ns = new Float32Array(n + 8000); for (let i = 0; i < ns.length; i++) { a += (N() - a) * 0.05; b += (a - b) * 0.3; ns[i] = b; }
      for (let i = 0; i < n; i++) { let s = 0; for (const [f, g, p] of H) s += Math.sin(i / sr * 6.2831853 * f + p) * g; const x = i < 8000 ? i / 8000 : 1, nz = ns[i] * x + (i < 8000 ? ns[n + i] * (1 - x) : 0); d[i] = Math.tanh(s * 0.24 + nz * 2.4) * 0.5; }
    });
  }

  loop(name, gain) { const s = this.ctx.createBufferSource(); s.buffer = this.buf[name]; s.loop = true; const g = this.ctx.createGain(); g.gain.value = gain; s.connect(g); g.connect(this.sfx); s.start(); return g; }
  play(name, { gain = 1, rate = 1, delay = 0, pan = 0, cut = 0, out = this.sfx, dur = 0 } = {}) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.buf[name]) return null; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = this.buf[name]; s.playbackRate.value = rate; g.gain.value = gain; let n = s;
    if (cut) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; n.connect(f); n = f; } if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -0.8, 0.8); n.connect(p); n = p; }
    n.connect(g); g.connect(out); s.start(c.currentTime + delay, 0, dur || undefined); return s;
  }
  // Light first, sound later.
  world(name, pos, G, o = {}) {
    const d = G.plane.pos.distanceTo(pos.isVector3 ? pos : { x: pos.x, y: pos.y || 0, z: pos.z }), q = this._v ||= G.plane.pos.clone(); q.set(pos.x, pos.y || 0, pos.z).project(G.view.camera);
    this.play(name, { ...o, delay: d / 343 * CFG.soundDelay + (o.delay || 0), pan: clamp(q.x * 0.4, -0.6, 0.6), rate: (o.rate || 1) * rand(0.92, 1.07) });
  }

  attach(G) {
    const zoomGain = () => [0.8, 0.95, 1.1][G.plane.zoom];
    G.bus.on('fire', ({ id }) => { this.play(id === 'g25' ? 's25' : id === 'g40' ? 's40' : 's105', { gain: id === 'g25' ? 0.42 : id === 'g40' ? 0.7 : 1, rate: rand(0.95, 1.05) }); if (id === 'g105') this.play('clunk', { gain: 0.5, delay: 0.9 }); })
      .on('blast', (b) => {
        if (b.id === 'g25') { const t = this.ctx?.currentTime || 0; if (t - this.lastSmall > 0.055) { this.lastSmall = t; this.world('e25', b, G, { gain: 0.5 * zoomGain() }); } }
        else this.world(b.id === 'g105' ? 'e105' : 'e40', b, G, { gain: (b.id === 'g105' ? 1.15 : 0.75) * zoomGain(), rate: b.id === 'rocket' ? 1.25 : 1 });
        if (b.voxels > 40) this.world('fall', b, G, { gain: Math.min(0.8, 0.25 + b.voxels / 500), delay: 0.25 });
      })
      .on('collapse', (c) => { if (c.voxels > 12) this.world('fall', c, G, { gain: Math.min(1, 0.3 + c.voxels / 400), rate: c.voxels > 200 ? 0.75 : 1 }); })
      .on('reloaded', (id) => { if (id !== 'g25' || G.weapons.cur === id) this.play('clunk', { gain: id === 'g105' ? 0.6 : 0.3, rate: id === 'g105' ? 0.8 : 1.3 }); })
      .on('gun', () => this.play('servo', { gain: 0.8 })).on('dry', () => this.play('click', { gain: 0.6, rate: 0.6 })).on('ui', () => this.play('click', { gain: 0.5 })).on('alarm', () => this.play('beep', { gain: 0.8 }));
  }
}
