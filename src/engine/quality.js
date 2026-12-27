import { CFG } from '../config.js';

// Watches frame pacing and steps the quality tier. A phone in Low Power Mode is locked
// to 30fps no matter what we draw, so if dropping quality doesn't help, put it back.
export class Governor {
  constructor(view) { this.view = view; this.fps = 60; this.acc = 0; this.n = 0; this.slow = 0; this.good = 0; this.hold = 3; this.worst = 0; this.capped = false; this.before = 0; this.probe = 0; this.ups = 0; }
  reset(hold = 2) { this.hold = hold; this.acc = this.n = this.slow = this.good = this.worst = 0; }
  tick(ms) {
    if (ms > 400) return this.reset(1);
    this.acc += ms; this.n++; this.worst = Math.max(this.worst, ms);
    if (this.acc < 500) return;
    this.fps = 1000 * this.n / this.acc; this.low = 1000 / this.worst;
    this.acc = this.n = this.worst = 0;
    if (this.hold > 0) { this.hold -= 0.5; return; }
    if (this.capped) { if (this.fps > 40) this.capped = false; else return; }
    if (this.fps < 53) { this.slow++; this.good = 0; } else { this.good++; this.slow = Math.max(0, this.slow - 1); }
    const v = this.view, last = CFG.tiers.length - 1;
    if (this.slow >= 3) {
      this.slow = 0;
      if (this.probe === 0) this.before = this.fps;
      if (v.tier < last) { this.probe++; v.setTier(v.tier + 1); this.hold = 1; }
      else if (this.before > 27 && this.before < 32 && Math.abs(this.fps - this.before) < 1.5) { this.capped = true; v.setTier(1); }
    }
    // Climb back only after a long clean stretch, and not forever.
    if (this.good > 50 && v.tier > 0 && this.ups < 2) { this.good = 0; this.ups++; this.probe = 0; v.setTier(v.tier - 1); this.hold = 1; }
  }
}
