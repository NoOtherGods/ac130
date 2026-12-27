export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const rsym = (a) => (Math.random() * 2 - 1) * a;
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];

export function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function hash3(x, y, z) { return hash2(x + Math.imul(z | 0, 7919), y); }

// Value noise; pass `wrap` for a tileable result.
export function vnoise(x, y, wrap = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = wrap ? (n) => ((n % wrap) + wrap) % wrap : (n) => n;
  const a = hash2(w(xi), w(yi)), b = hash2(w(xi + 1), w(yi));
  const c = hash2(w(xi), w(yi + 1)), d = hash2(w(xi + 1), w(yi + 1));
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 4, wrap = 0) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x, y, wrap); n += a; a *= 0.5; x *= 2; y *= 2; if (wrap) wrap *= 2; }
  return s / n;
}

// Tiny event bus. Radio, scoring, audio (and later: replays, objectives) listen here
// so weapons and AI never need to know about them.
export class Bus {
  constructor() { this.map = new Map(); }
  on(type, fn) { if (!this.map.has(type)) this.map.set(type, []); this.map.get(type).push(fn); return this; }
  emit(type, data) { const l = this.map.get(type); if (l) for (const f of l) f(data); }
}
