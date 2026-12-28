import * as THREE from 'three';
import { CFG } from '../config.js';
import { U } from './sensor.js';
import { rand, rsym, vnoise, lerp, clamp } from './util.js';

const MAX = CFG.caps.particles, IMM = 220, RINGS = 8;

// Four cauliflower smoke puffs: r = density, g = height, b/a = surface slope, so light rolls over the billows.
function puffAtlas() {
  const s = 384, h = s / 2, d = new Uint8Array(s * s * 4), H = new Float32Array(h * h), bil = (x, y) => { let v = 0, a = 0.56, n = 0; for (let i = 0; i < 4; i++) { v += a * Math.min(1, Math.abs(vnoise(x, y) * 2 - 1) * 1.7); n += a; a *= 0.52; x = x * 2.03 + 3.1; y = y * 2.03 + 7.7; } return v / n; };
  for (let q = 0; q < 4; q++) { const o = q * 37.7;
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { const u = x / h * 2 - 1, v = y / h * 2 - 1, r2 = u * u + v * v; H[y * h + x] = r2 >= 1 ? 0 : bil(u * 1.9 + o + 20, v * 1.9 + o + 20) * 0.62 + Math.sqrt(1 - r2) * 0.55; }
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { const u = x / h * 2 - 1, v = y / h * 2 - 1, r = Math.hypot(u, v), c = H[y * h + x], i = (((q >> 1) * h + y) * s + (q & 1) * h + x) * 4, gx = (H[y * h + Math.min(h - 1, x + 2)] - H[y * h + Math.max(0, x - 2)]) * h * 0.06, gy = (H[Math.min(h - 1, y + 2) * h + x] - H[Math.max(0, y - 2) * h + x]) * h * 0.06;
      d[i] = 255 * clamp((c - 0.42) * 2.7, 0, 1) * clamp((1 - r) * 4.5, 0, 1); d[i + 1] = 255 * clamp(c, 0, 1); d[i + 2] = 255 * clamp(0.5 + gx * 0.5, 0, 1); d[i + 3] = 255 * clamp(0.5 + gy * 0.5, 0, 1); } }
  const t = new THREE.DataTexture(d, s, s); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

const VS = `attribute vec4 iPos, iCol, iMisc, iVel; varying vec2 vP; varying vec4 vCol, vMisc; varying float vLen; varying vec2 vR;
void main(){
  vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0); float s = iPos.w; vP = position.xy; vCol = iCol; vMisc = iMisc; vLen = 0.0; vR = vec2(cos(iMisc.x), sin(iMisc.x));
  if (iVel.w > 0.0) {
    vec3 vv = (viewMatrix * vec4(iVel.xyz, 0.0)).xyz; float l = length(vv.xy) + 1e-4; vec2 d = vv.xy / l; vLen = 1.0;
    mv.xy += d * position.y * (s + l * iVel.w) + vec2(-d.y, d.x) * position.x * s;
  } else mv.xy += mat2(vR.x, vR.y, -vR.y, vR.x) * position.xy * s;
  mv.z += min(s * 0.7, 5.0); gl_Position = projectionMatrix * mv;
}`;
const FS = `precision highp float; varying vec2 vP; varying vec4 vCol, vMisc; varying float vLen; varying vec2 vR;
uniform sampler2D tPuff; uniform float uMode; uniform vec3 uSun; uniform vec3 uAmb;
void main(){
  float a, rel = 1.0, add = vMisc.y; vec3 c = vCol.rgb;
  if (vMisc.w < -0.5) { float r = length(vP); a = exp(-r * r * 4.5) * (1.0 - smoothstep(0.8, 1.0, r)); }     // soft glow
  else {
    vec2 q = vec2(mod(vMisc.w, 2.0), floor(vMisc.w * 0.5)); vec4 t = texture2D(tPuff, (vP * 0.49 + 0.5 + q) * 0.5); a = t.r; mat2 R = mat2(vR.x, vR.y, -vR.y, vR.x);
    vec3 n = normalize(vec3(R * (vP * 0.55 - (t.ba - 0.5) * 2.1), 0.8)); float sh = clamp(dot(n, uSun) * 0.62 + 0.46, 0.0, 1.0), cav = 0.45 + 0.62 * t.g; rel = cav * (0.62 + 0.62 * sh);
    c *= mix((uAmb + sh * 0.62) * cav, vec3(0.45 + t.g * 0.95), add);
  }
  a *= vCol.a; if (a < 0.004) discard;
  if (uMode > 0.5 && uMode < 1.5) { add *= vMisc.w < 0.0 ? 1.0 : 0.22; c = vec3(min(vMisc.z, 1.25) * mix(rel * 0.92, 0.75 + 0.5 * a, add)); a *= mix(0.45, 1.0, clamp(add + (vMisc.z - 0.26) * 3.2, 0.0, 1.0)); }
  gl_FragColor = vec4(c * a, a * (1.0 - add));
}`;

const RVS = `attribute vec4 iPos, iCol; varying vec2 vP; varying vec4 vCol; void main(){ vP = position.xz; vCol = iCol; gl_Position = projectionMatrix * viewMatrix * vec4(iPos.xyz + vec3(position.x, 0.0, position.z) * iPos.w, 1.0); }`;
const RFS = `varying vec2 vP; varying vec4 vCol; uniform float uMode; void main(){ float r = length(vP); float w = vCol.g; float a = smoothstep(1.0 - w, 1.0 - w * 0.25, r) * (1.0 - smoothstep(1.0 - w * 0.2, 1.0, r)); a *= vCol.a; gl_FragColor = vec4(vec3(vCol.r) * a, a * 0.25); }`;

export class FX {
  constructor(G) {
    this.G = G; this.mul = 1; this.head = 0; this.imm = 0;
    this.P = []; for (let i = 0; i < MAX; i++) this.P.push({ life: 0, max: 1 });
    const q = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position);
    const n = MAX + IMM; this.a = {}; for (const k of ['iPos', 'iCol', 'iMisc', 'iVel']) { this.a[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, this.a[k]); }
    const blend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
    this.uSun = { value: new THREE.Vector3() }; this.uAmb = { value: new THREE.Vector3(0.42, 0.44, 0.48) };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { tPuff: { value: puffAtlas() }, uMode: U.uMode, uSun: this.uSun, uAmb: this.uAmb }, ...blend }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 10; G.scene.add(this.mesh); this.geo = g;
    const rg = new THREE.PlaneGeometry(2, 2); rg.rotateX(-Math.PI / 2); const r = this.rgeo = new THREE.InstancedBufferGeometry(); r.index = rg.index; r.setAttribute('position', rg.attributes.position);
    this.rp = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 4), 4); this.rc = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 4), 4); r.setAttribute('iPos', this.rp); r.setAttribute('iCol', this.rc);
    this.rings = Array.from({ length: RINGS }, () => ({ t: 1, max: 1 })); this.rmesh = new THREE.Mesh(r, new THREE.ShaderMaterial({ vertexShader: RVS, fragmentShader: RFS, uniforms: { uMode: U.uMode }, ...blend })); this.rmesh.frustumCulled = false; this.rmesh.renderOrder = 9; G.scene.add(this.rmesh);
    this.waves = []; this.trails = []; // shock fronts, and burning lumps that leave smoke
    this.emitters = []; // long-running fires and smoke columns
  }

  // One particle. o: life size grow r g b a add heat drag up(vertical accel) cool(fire turns to smoke at this fraction) stretch glow
  emit(x, y, z, vx, vy, vz, o) {
    let p, tries = 0; do { this.head = (this.head + 1) % MAX; p = this.P[this.head]; } while (p.life > 0 && p.keep && ++tries < 24);
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.life = p.max = o.life * rand(0.8, 1.2); p.s0 = o.size; p.s1 = o.grow ?? o.size; p.r = o.r; p.g = o.g; p.b = o.b; p.a = o.a ?? 1;
    p.add = o.add ?? 0; p.heat = o.heat ?? 0.25; p.drag = o.drag ?? 1; p.up = o.up ?? 0; p.cool = o.cool ?? 0; p.st = o.stretch ?? 0; p.rot = rand(6.28); p.vr = rsym(o.spin ?? 0.4); p.v = o.glow ? -1 : (Math.random() * 4) | 0; p.keep = o.keep; p.wind = o.wind ?? 1; p.big = o.big ? 1 : 0; p.fade = o.fade ?? 1.15; return p;
  }
  // Drawn this frame only: tracers, strobes, muzzle flashes.
  sprite(x, y, z, size, r, g, b, a, vx = 0, vy = 0, vz = 0, stretch = 0, heat = 1) {
    if (this.imm >= IMM) return; const i = (MAX + this.imm++) * 4, A = this.a;
    A.iPos.array.set([x, y, z, size], i); A.iCol.array.set([r, g, b, a], i); A.iMisc.array.set([0, 1, heat, -1], i); A.iVel.array.set([vx, vy, vz, stretch], i);
  }
  ring(x, y, z, r0, r1, life, bright, width, alpha) { const r = this.rings.reduce((m, c) => (c.t / c.max > m.t / m.max ? c : m)); Object.assign(r, { x, y, z, r0, r1, t: 0, max: life, bright, width, alpha }); }

  n(k) { return Math.max(1, Math.round(k * this.mul)); }

  wave(x, z, R, k, wet) { this.waves.push({ x, z, R, k, wet, r: 2, e: 0 }); }
  // The front races outwards and rips dust, or standing water, off the ground as it goes.
  fronts(dt) {
    const T = this.G.terrain, rain = !!this.G.map.env?.rain; for (let i = this.waves.length - 1; i >= 0; i--) { const w = this.waves[i]; w.r += 115 * dt; if (w.r > w.R) { this.waves.splice(i, 1); continue; } const f = 1 - w.r / w.R; w.e += 260 * dt * this.mul * w.k; while (w.e > 0) { w.e--; const a = rand(6.28), c = Math.cos(a), s = Math.sin(a), px = w.x + c * w.r, pz = w.z + s * w.r; this.emit(px, T.height(px, pz) + 0.3, pz, c * 16 * f, rand(1.5, 5) * (0.4 + f), s * 16 * f, { life: rand(0.9, 1.9), size: 0.8, grow: rand(2.4, 4), r: rain ? 0.4 : 0.44, g: rain ? 0.42 : 0.37, b: rain ? 0.44 : 0.29, a: 0.1 + 0.3 * f, drag: 2.6, heat: 0.3 }); } }
    for (let i = this.trails.length - 1; i >= 0; i--) { const p = this.trails[i]; p.vy -= 13 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.t -= dt; const g = T.height(p.x, p.z);
      if (p.y < g || p.t < 0) { this.trails.splice(i, 1); this.dust(p.x, g, p.z, 1.6, 2, 0.5); for (let j = 0; j < 4; j++) this.emit(p.x, g + 0.2, p.z, rsym(6), rand(3, 8), rsym(6), { life: 0.5, size: 0.1, r: 6, g: 2.8, b: 0.8, add: 1, up: -13, heat: 1.5, stretch: 0.05, glow: 1 }); if (Math.random() < 0.3) this.fire(p.x, g, p.z, 0.6, rand(6, 14)); continue; }
      this.sprite(p.x, p.y, p.z, 0.75, 7, 3.4, 1, 1, 0, 0, 0, 0, 1.7); if ((p.e -= dt) <= 0) { p.e = 0.045 / this.mul; this.emit(p.x, p.y, p.z, rsym(0.4), rsym(0.4), rsym(0.4), { life: rand(1.6, 2.8), size: 0.4, grow: 1.5, r: 0.16, g: 0.145, b: 0.13, a: 0.6, drag: 1, heat: 0.95, up: 0.3 }); } }
  }

  explosion(x, y, z, kind, onBuilding) {
    const n = (k) => this.n(k), light = (h, i, l) => this.G.view.light(x, y + h, z, i, l);
    if (kind === 'g25') {
      if (Math.random() < 0.2) light(1, 320, 0.1);
      this.emit(x, y + 0.3, z, 0, 0, 0, { life: 0.06, size: 1.9, r: 7, g: 4.6, b: 2.2, add: 1, heat: 2.2, glow: 1 });
      this.emit(x, y + 0.3, z, rsym(1.2), rand(5, 9), rsym(1.2), { life: rand(0.8, 1.3), size: 0.45, grow: rand(1.7, 2.6), r: 0.42, g: 0.36, b: 0.29, a: 0.7, drag: 3, heat: 0.95 });
      if (Math.random() < 0.5) this.emit(x + rsym(0.5), y + 0.3, z + rsym(0.5), rsym(2.5), rand(1, 3), rsym(2.5), { life: rand(1.4, 2.4), size: 0.7, grow: rand(2.4, 3.6), r: 0.42, g: 0.36, b: 0.29, a: 0.4, drag: 2.5, heat: 0.42 });
      for (let i = 0; i < n(2); i++) this.emit(x, y + 0.2, z, rsym(9), rand(5, 13), rsym(9), { life: 0.4, size: 0.07, r: 4, g: 2.2, b: 0.9, add: 1, heat: 1.4, up: -15, drag: 0.6, stretch: 0.05, glow: 1 });
      return;
    }
    const big = kind === 'g105', K = big ? 1.8 : kind === 'g40' ? 0.86 : 0.42;
    light(3 * K + 2, big ? 9000 : 2600, big ? 1.1 : 0.42); if (big) { const v = this.G.view, a = this.G.plane.aim, near = clamp(1.4 - Math.hypot(x - a.x, z - a.z) / 60, 0, 1); v.flash = Math.max(v.flash, near); v.dim = Math.max(v.dim, near); } // the camera is dazzled, then takes a moment to recover
    this.emit(x, y + 1.5 * K, z, 0, 0, 0, { life: big ? 0.16 : 0.1, size: 11 * K, grow: 17 * K, r: 8, g: 5.6, b: 3, add: 1, heat: 2.6, glow: 1 });
if (kind !== 'rocket') { // earth thrown straight up in jets, then it hangs, then it comes back down
      for (let i = 0; i < n(big ? 34 : 11); i++) { const a = rand(6.28), s = rand(0.5, big ? 9 : 5), up = big ? rand(22, 58) : rand(14, 30); this.emit(x + Math.cos(a) * K, y + 0.5, z + Math.sin(a) * K, Math.cos(a) * s, up, Math.sin(a) * s, { life: big ? rand(2.4, 4.6) : rand(1.4, 2.4), size: 0.9 * K, grow: rand(1.7, 3) * K, r: 0.17, g: 0.14, b: 0.11, a: 0.92, drag: 0.85, up: -13, heat: rand(0.5, 1.1), wind: 0.6, fade: 0.8 }); }
      for (let i = 0; i < (big ? 9 : 2); i++) { const a = rand(6.28), s = rand(7, big ? 26 : 14); this.trails.push({ x, y: y + 1, z, vx: Math.cos(a) * s, vy: rand(14, big ? 34 : 20), vz: Math.sin(a) * s, t: 6, e: 0 }); } while (this.trails.length > 22) this.trails.shift();
    }
    for (let i = 0; i < n(big ? 24 : 13); i++) { // fireball that chokes into black smoke
      const a = rand(6.28), s = rand(2, 13) * K, sz = rand(2.2, 4.2) * K;
      this.emit(x + Math.cos(a) * K, y + rand(0.3, 2) * K, z + Math.sin(a) * K, Math.cos(a) * s, rand(4, 17) * K, Math.sin(a) * s, { life: rand(1.2, 2.7) * (0.5 + K * 0.5), size: sz, grow: sz * 2.4, r: 3.3, g: 1.2, b: 0.26, a: 0.95, add: 1, cool: 0.55, heat: 1.7, drag: 2.6, up: 1.5 });
    }
    for (let i = 0; i < n(big ? 18 : 10); i++) { // ground-hugging dust skirt
      const a = rand(6.28), s = rand(14, 30) * K; this.emit(x + Math.cos(a) * 2 * K, y + 0.6, z + Math.sin(a) * 2 * K, Math.cos(a) * s, rand(0.5, 2.5), Math.sin(a) * s, { life: rand(2.2, 4.4) * (0.5 + K * 0.5), size: 2.2 * K, grow: rand(5, 8) * K, r: 0.42, g: 0.35, b: 0.27, a: 0.42, drag: 2.4, heat: 0.34, up: 0.15 });
    }
    for (let i = 0; i < n(big ? 14 : 8 * K); i++) { // the cloud: rolls up, spreads and hangs there, warm at first
      const a = rand(6.28), d = rand(3.4) * K, up = i < 5; this.emit(x + Math.cos(a) * d, y + rand(0.8, 3) * K, z + Math.sin(a) * d, Math.cos(a) * rand(1, 7) * K, (up ? rand(6, 12) : rand(1, 4)) * K, Math.sin(a) * rand(1, 7) * K, { life: big ? rand(11, 17) : rand(5, 8) * (0.5 + K * 0.7), size: 2.7 * K, grow: rand(6.5, 10) * K, r: 0.23, g: 0.205, b: 0.18, a: big ? 0.8 : 0.66, drag: 1.25, up: 0.28, heat: big ? 1.15 : 1.0, spin: 0.22, keep: big, big: true, fade: 0.75 }); }
    for (let i = 0; i < n(15 * K); i++) { const a = rand(6.28), s = rand(5, 17) * (0.4 + K * 0.6); // dirt fingers
      this.emit(x, y + 0.3, z, Math.cos(a) * s, rand(12, 27) * (0.4 + K * 0.6), Math.sin(a) * s, { life: rand(0.8, 1.6), size: 0.5 * K + 0.15, grow: 1.5 * K, r: 0.2, g: 0.16, b: 0.12, a: 0.95, drag: 0.5, up: -20, stretch: 0.07, heat: 0.45 }); }
    if (kind !== 'rocket') { // a second, slower ball climbs out of the first, then burning fragments arc away
      for (let i = 0; i < n(big ? 9 : 4); i++) { const sz = rand(1.8, 3) * K; this.emit(x + rsym(1.5 * K), y + 2 * K, z + rsym(1.5 * K), rsym(2.5 * K), rand(12, 20) * K, rsym(2.5 * K), { life: rand(2, 3.4) * (0.6 + K * 0.3), size: sz, grow: sz * 2.6, r: 2.9, g: 1.0, b: 0.2, a: 0.9, add: 1, cool: 0.6, heat: 1.6, drag: 1.7, up: 2 }); }
      for (let i = 0; i < n(big ? 16 : 6); i++) { const a = rand(6.28), s = rand(9, 26) * (0.5 + K * 0.4); this.emit(x, y + 1, z, Math.cos(a) * s, rand(14, 32) * (0.5 + K * 0.35), Math.sin(a) * s, { life: rand(1.4, 2.8), size: 0.3 + 0.1 * K, grow: 0.12, r: 7, g: 3, b: 0.8, add: 1, drag: 0.25, up: -14, stretch: 0.07, heat: 1.8, glow: 1 }); }
      for (let i = 0; i < (big ? 54 : 12); i++) { const a = rand(6.28), s = rand(3, big ? 24 : 13); this.G.debris.bit(x, y + 0.5, z, rand(0.15, big ? 0.85 : 0.5), [74, 62, 48], Math.cos(a) * s, rand(9, big ? 36 : 21), Math.sin(a) * s, 0.8); }
    }
    for (let i = 0; i < n(24 * K); i++) { const a = rand(6.28), s = rand(8, 34) * (0.4 + K * 0.6); // sparks
      this.emit(x, y + 0.6, z, Math.cos(a) * s, rand(5, 28) * (0.4 + K * 0.6), Math.sin(a) * s, { life: rand(0.4, 1.3), size: 0.12, grow: 0.03, r: 6, g: 2.9, b: 0.9, add: 1, drag: 0.8, up: -13, stretch: 0.045, heat: 1.6, glow: 1 }); }
  }

  splash(x, z, id) {
    const K = id === 'g105' ? 1.5 : id === 'g25' ? 0.3 : 0.8, y = -0.7; this.ring(x, y + 0.05, z, 0.5, 13 * K, 1.1, 0.7, 0.3, 0.5); for (let i = 0; i < this.n(26 * K + 2); i++) { const a = rand(6.28), s = rand(1, 7) * K; this.emit(x + rsym(K), y, z + rsym(K), Math.cos(a) * s, rand(8, 26) * (0.4 + K * 0.6), Math.sin(a) * s, { life: rand(0.9, 1.9), size: 0.8 * K, grow: 2.4 * K, r: 0.62, g: 0.68, b: 0.7, a: 0.6, drag: 0.5, up: -18, heat: 0.12 }); }
  }
  blood(x, y, z, vx, vy, vz, k) { // k: 0.5 a bullet .. 2 a heavy shell. Warm, so thermal sees it too
    if (!this.G.settings.gore) return; for (let i = 0; i < this.n(3 + 3 * k); i++) this.emit(x + rsym(0.2), y + rsym(0.3), z + rsym(0.2), vx * rand(0.2, 0.7) + rsym(2.4 * k), vy * 0.4 + rand(1, 4.5) * (0.6 + k * 0.4), vz * rand(0.2, 0.7) + rsym(2.4 * k), { life: rand(0.5, 1), size: 0.13, grow: 0.09, r: 0.2, g: 0.012, b: 0.01, a: 0.95, drag: 0.4, up: -13, stretch: 0.05, heat: 1.15, wind: 0 });
    this.emit(x, y, z, vx * 0.25, vy * 0.2 + 0.6, vz * 0.25, { life: 0.6, size: 0.35, grow: 0.9 + k * 0.6, r: 0.22, g: 0.02, b: 0.016, a: 0.6, drag: 3, up: -1.5, heat: 1.05 });
  }
  dust(x, y, z, size, n, a = 0.5) { for (let i = 0; i < this.n(n); i++) this.emit(x + rsym(size * 0.6), y + rand(0, size * 0.5), z + rsym(size * 0.6), rsym(size * 0.8), rand(0.3, 1.6), rsym(size * 0.8), { life: rand(1.5, 4), size: size * 0.35, grow: size * rand(0.9, 1.5), r: 0.44, g: 0.385, b: 0.31, a, drag: 1.5, up: 0.12, heat: 0.27 }); }

  fire(x, y, z, size, life, follow = null) { const e = { x, y, z, size, life, max: life, t: 0, follow }; if (this.emitters.length > 20) this.emitters.shift(); this.emitters.push(e); return e; }

  update(dt) {
    this.fronts(dt);
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i]; e.life -= dt; if (e.life <= 0 || e.dead) { this.emitters.splice(i, 1); continue; } if (e.follow) { const t = e.follow(); if (t) { e.x = t.x; e.y = t.y; e.z = t.z; } }
      const k = Math.min(1, e.life / 6 + 0.15); e.t -= dt * this.mul; e.f = (e.f || 0) - dt;
      if (e.f <= 0) { e.f = 0.08; this.emit(e.x + rsym(e.size * 0.6), e.y + 0.3, e.z + rsym(e.size * 0.6), rsym(0.5), rand(2, 4), rsym(0.5), { life: 0.55, size: e.size * 0.6 * k, grow: e.size * 0.25, r: 3.2, g: 1.35, b: 0.35, a: 0.8 * k, add: 1, heat: 1.5, drag: 0.5 }); }
      if (e.t <= 0) { e.t = 0.3 + this.emitters.length * 0.02; this.emit(e.x, e.y + e.size * 0.7, e.z, rsym(0.5), rand(3, 5), rsym(0.5), { life: rand(6, 10), size: e.size * 0.7, grow: e.size * 4.4, r: 0.085, g: 0.08, b: 0.075, a: 0.62 * k, drag: 0.25, up: 0.2, heat: 0.5, wind: 1.5 }); }
    }
    const cam = this.G.view.camera, aim = this.G.plane.aim, HH = cam.position.distanceTo(aim) * Math.tan(cam.fov * Math.PI / 360), over = clamp(((this.cover || 0) - this.G.view.q.fill) / 8, 0, 4); let cover = 0; // screens' worth of overlapping smoke: past the budget, old smoke fades faster
    const A = this.a, pos = A.iPos.array, col = A.iCol.array, mis = A.iMisc.array, vel = A.iVel.array; let n = 0;
    for (let k = 0; k < MAX; k++) {
      const p = this.P[k]; if (p.life <= 0) continue; p.life -= over && p.big && p.life < p.max * 0.75 ? dt * (1 + over) : dt; if (p.life <= 0) continue;
      const t = 1 - p.life / p.max, dr = Math.exp(-p.drag * dt), w = p.wind * Math.min(1, t * 2.5) * (p.st ? 0 : 1); p.vx *= dr; p.vz *= dr; p.vy = p.vy * dr + p.up * dt; p.x += (p.vx + 1.9 * w) * dt; p.y += p.vy * dt; p.z += (p.vz + 0.8 * w) * dt; p.rot += p.vr * dt * (1 - t);
      const i = n * 4; n++; let add = p.add, r = p.r, g = p.g, b = p.b, a = p.a, heat = p.heat;
      if (p.cool) { const f = clamp((t - p.cool * 0.3) / (p.cool * 0.7), 0, 1); add = 1 - f; r = lerp(r * (1 - t), 0.13, f); g = lerp(g * (1 - t * 1.6), 0.118, f); b = lerp(b * (1 - t * 2), 0.105, f); heat = lerp(heat, 0.52, f); a *= f > 0 ? 0.85 : 1; }
      else if (add < 0.5) heat = p.big ? lerp(heat, 0.33, 1 - (1 - t) ** 2.4) : lerp(heat, 0.24, t);
      a *= (p.st || add > 0.5 ? 1 : Math.min(1, t * 14)) * (1 - t) ** (p.cool ? 0.9 : p.fade); const s = p.s0 + (p.s1 - p.s0) * (1 - (1 - t) ** 2.2); if (s > HH * 0.12 && Math.abs(p.x - aim.x) < HH * 2.4 + s && Math.abs(p.z - aim.z) < HH * 2.4 + s) cover += Math.min(1, s * s * 1.4 / (HH * HH * 1.8));
      pos[i] = p.x; pos[i + 1] = p.y; pos[i + 2] = p.z; pos[i + 3] = s; col[i] = r; col[i + 1] = g; col[i + 2] = b; col[i + 3] = a; mis[i] = p.rot; mis[i + 1] = add; mis[i + 2] = heat; mis[i + 3] = p.v; vel[i] = p.vx; vel[i + 1] = p.vy; vel[i + 2] = p.vz; vel[i + 3] = p.st;
    }
    this.cover = cover; this.live = n;
    if (this.imm) { for (const k in A) A[k].array.copyWithin(n * 4, MAX * 4, (MAX + this.imm) * 4); n += this.imm; this.imm = 0; }
    this.geo.instanceCount = n; for (const k in A) { A[k].clearUpdateRanges(); A[k].addUpdateRange(0, n * 4); A[k].needsUpdate = true; }
    this.rings.forEach((r, i) => { r.t += dt; const t = Math.min(1, r.t / r.max), e = 1 - (1 - t) ** 2; this.rp.array.set([r.x || 0, r.y || 0, r.z || 0, t >= 1 ? 0 : lerp(r.r0, r.r1, e)], i * 4); this.rc.array.set([r.bright || 0, r.width || 0.1, 0, (r.alpha || 0) * (1 - t)], i * 4); }); this.rp.needsUpdate = this.rc.needsUpdate = true;
    const v = this.G.view; this.uSun.value.copy(v.sunDir).transformDirection(v.camera.matrixWorldInverse); const nv = v.mode === 2; this.uAmb.value.setScalar(nv ? 0.05 : 0.25);
  }
  reset() { this.cover = 0; this.waves.length = this.trails.length = 0; for (const p of this.P) p.life = 0; this.emitters.length = 0; }
}
