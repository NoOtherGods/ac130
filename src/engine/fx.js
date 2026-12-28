import * as THREE from 'three';
import { CFG } from '../config.js';
import { U } from './sensor.js';
import { rand, rsym, fbm, lerp, clamp } from './util.js';

const MAX = CFG.caps.particles, IMM = 220, RINGS = 8;

function puffAtlas() { // four smoke puffs: r = density, g = lighting-ish relief
  const s = 256, h = s / 2, d = new Uint8Array(s * s * 4);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const qx = (x / h) | 0, qy = (y / h) | 0, u = (x % h) / h * 2 - 1, v = (y % h) / h * 2 - 1, o = qx * 9 + qy * 23, i = (y * s + x) * 4, r = Math.hypot(u, v);
    const n = fbm(u * 2.6 + o, v * 2.6 + o, 5), e = clamp((1 - r - (0.62 - n) * 0.95) * 2.6, 0, 1) * clamp((1 - r) * 5, 0, 1);
    d[i] = 255 * e; d[i + 1] = 255 * fbm(u * 3 + o + 50, v * 3 + o, 4); d[i + 2] = 0; d[i + 3] = 255;
  }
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
    vec2 q = vec2(mod(vMisc.w, 2.0), floor(vMisc.w * 0.5)); vec2 t = texture2D(tPuff, (vP * 0.49 + 0.5 + q) * 0.5).rg; a = t.r; rel = 0.32 + 1.25 * t.g;
    vec2 p = mat2(vR.x, vR.y, -vR.y, vR.x) * vP; vec3 n = normalize(vec3(p * 1.1 + (t.g - 0.5) * 0.9, 0.75));
    float sh = clamp(dot(n, uSun) * 0.6 + 0.5, 0.0, 1.0); c *= mix(uAmb + sh * 0.58, vec3(0.55 + t.g * 0.95), add);
  }
  a *= vCol.a; if (a < 0.004) discard;
  if (uMode > 0.5 && uMode < 1.5) { c = vec3(vMisc.z * (0.7 + 0.5 * a) * rel); a *= mix(0.5, 1.0, clamp(add + vMisc.z - 0.35, 0.0, 1.0)); }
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
    this.emitters = []; // long-running fires and smoke columns
  }

  // One particle. o: life size grow r g b a add heat drag up(vertical accel) cool(fire turns to smoke at this fraction) stretch glow
  emit(x, y, z, vx, vy, vz, o) {
    let p, tries = 0; do { this.head = (this.head + 1) % MAX; p = this.P[this.head]; } while (p.life > 0 && p.keep && ++tries < 24);
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.life = p.max = o.life * rand(0.8, 1.2); p.s0 = o.size; p.s1 = o.grow ?? o.size; p.r = o.r; p.g = o.g; p.b = o.b; p.a = o.a ?? 1;
    p.add = o.add ?? 0; p.heat = o.heat ?? 0.25; p.drag = o.drag ?? 1; p.up = o.up ?? 0; p.cool = o.cool ?? 0; p.st = o.stretch ?? 0; p.rot = rand(6.28); p.vr = rsym(o.spin ?? 0.4); p.v = o.glow ? -1 : (Math.random() * 4) | 0; p.keep = o.keep; p.wind = o.wind ?? 1; p.ground = o.ground; return p;
  }
  // Drawn this frame only: tracers, strobes, muzzle flashes.
  sprite(x, y, z, size, r, g, b, a, vx = 0, vy = 0, vz = 0, stretch = 0, heat = 1) {
    if (this.imm >= IMM) return; const i = (MAX + this.imm++) * 4, A = this.a;
    A.iPos.array.set([x, y, z, size], i); A.iCol.array.set([r, g, b, a], i); A.iMisc.array.set([0, 1, heat, -1], i); A.iVel.array.set([vx, vy, vz, stretch], i);
  }
  ring(x, y, z, r0, r1, life, bright, width, alpha) { const r = this.rings.reduce((m, c) => (c.t / c.max > m.t / m.max ? c : m)); Object.assign(r, { x, y, z, r0, r1, t: 0, max: life, bright, width, alpha }); }

  n(k) { return Math.max(1, Math.round(k * this.mul)); }

  explosion(x, y, z, kind, onBuilding) {
    const n = (k) => this.n(k), light = (h, i, l) => this.G.view.light(x, y + h, z, i, l);
    if (kind === 'g25') {
      if (Math.random() < 0.3) light(1, 320, 0.12); if (Math.random() < 0.7) this.emit(x, y + 0.4, z, rsym(1), 2, rsym(1), { life: 0.4, size: 0.7, grow: 1.7, r: 4, g: 1.8, b: 0.5, a: 0.9, add: 1, cool: 0.5, heat: 1.5, drag: 2 });
      this.emit(x, y + 0.3, z, 0, 0, 0, { life: 0.07, size: 2.6, r: 7, g: 4.6, b: 2.2, add: 1, heat: 2.2, glow: 1 });
      for (let i = 0; i < n(3); i++) this.emit(x + rsym(0.3), y + 0.3, z + rsym(0.3), rsym(2.5), rand(2, 5), rsym(2.5), { life: rand(0.7, 1.3), size: 0.5, grow: rand(2, 3.2), r: 0.5, g: 0.43, b: 0.34, a: 0.6, drag: 3, heat: 0.42 });
      for (let i = 0; i < n(5); i++) this.emit(x, y + 0.2, z, rsym(8), rand(4, 11), rsym(8), { life: 0.35, size: 0.07, r: 4, g: 2.2, b: 0.9, add: 1, heat: 1.4, up: -15, drag: 0.6, stretch: 0.05, glow: 1 });
      return;
    }
    const big = kind === 'g105', K = big ? 1.42 : kind === 'g40' ? 0.72 : 0.42;
    light(3 * K + 2, big ? 5200 : 2100, big ? 0.7 : 0.38); if (big) this.G.view.flash = 1;
    this.emit(x, y + 1.5 * K, z, 0, 0, 0, { life: big ? 0.16 : 0.1, size: 11 * K, grow: 17 * K, r: 8, g: 5.6, b: 3, add: 1, heat: 2.6, glow: 1 });
    this.ring(x, y + 0.35, z, 2 * K, 34 * K, big ? 0.42 : 0.28, 1.3, 0.16, 0.55); if (big) this.ring(x, y + 0.3, z, 3, 26, 0.9, 0.5, 0.4, 0.3);
    for (let i = 0; i < n(18 * K + 3); i++) { // fireball that chokes into black smoke
      const a = rand(6.28), s = rand(2, 13) * K, sz = rand(2.2, 4.2) * K;
      this.emit(x + Math.cos(a) * K, y + rand(0.3, 2) * K, z + Math.sin(a) * K, Math.cos(a) * s, rand(4, 17) * K, Math.sin(a) * s, { life: rand(1.2, 2.7) * (0.5 + K * 0.5), size: sz, grow: sz * 2.4, r: 3.3, g: 1.2, b: 0.26, a: 0.95, add: 1, cool: 0.55, heat: 1.7, drag: 2.6, up: 1.5 });
    }
    for (let i = 0; i < n(16 * K + 2); i++) { // ground-hugging dust skirt
      const a = rand(6.28), s = rand(14, 30) * K; this.emit(x + Math.cos(a) * 2 * K, y + 0.6, z + Math.sin(a) * 2 * K, Math.cos(a) * s, rand(0.5, 2.5), Math.sin(a) * s, { life: rand(2.2, 4.4) * (0.5 + K * 0.5), size: 2.2 * K, grow: rand(5, 8) * K, r: 0.42, g: 0.35, b: 0.27, a: 0.42, drag: 2.4, heat: 0.34, up: 0.15 });
    }
    for (let i = 0; i < n(11 * K); i++) // lingering column
      this.emit(x + rsym(2.5 * K), y + rand(1, 5) * K, z + rsym(2.5 * K), rsym(1.5), rand(4, 11) * K, rsym(1.5), { life: rand(5, 10) * (0.4 + K * 0.6), size: 2.6 * K, grow: rand(7, 12) * K, r: 0.16, g: 0.14, b: 0.12, a: 0.6, drag: 0.9, up: 0.5, heat: 0.5, keep: big });
    for (let i = 0; i < n(15 * K); i++) { const a = rand(6.28), s = rand(5, 17) * (0.4 + K * 0.6); // dirt fingers
      this.emit(x, y + 0.3, z, Math.cos(a) * s, rand(12, 27) * (0.4 + K * 0.6), Math.sin(a) * s, { life: rand(0.8, 1.6), size: 0.5 * K + 0.15, grow: 1.5 * K, r: 0.2, g: 0.16, b: 0.12, a: 0.95, drag: 0.5, up: -20, stretch: 0.07, heat: 0.45 }); }
    if (kind !== 'rocket') { // a second, slower ball climbs out of the first, then burning fragments arc away
      for (let i = 0; i < n(big ? 9 : 4); i++) { const sz = rand(1.8, 3) * K; this.emit(x + rsym(1.5 * K), y + 2 * K, z + rsym(1.5 * K), rsym(2.5 * K), rand(12, 20) * K, rsym(2.5 * K), { life: rand(2, 3.4) * (0.6 + K * 0.3), size: sz, grow: sz * 2.6, r: 2.9, g: 1.0, b: 0.2, a: 0.9, add: 1, cool: 0.6, heat: 1.6, drag: 1.7, up: 2 }); }
      for (let i = 0; i < n(big ? 16 : 6); i++) { const a = rand(6.28), s = rand(9, 26) * (0.5 + K * 0.4); this.emit(x, y + 1, z, Math.cos(a) * s, rand(14, 32) * (0.5 + K * 0.35), Math.sin(a) * s, { life: rand(1.4, 2.8), size: 0.3 + 0.1 * K, grow: 0.12, r: 7, g: 3, b: 0.8, add: 1, drag: 0.25, up: -14, stretch: 0.07, heat: 1.8, glow: 1 }); }
      for (let i = 0; i < (big ? 16 : 6); i++) { const a = rand(6.28), s = rand(4, 15) * (0.5 + K * 0.4); this.G.debris.bit(x, y + 0.5, z, rand(0.15, 0.5), [74, 62, 48], Math.cos(a) * s, rand(8, 20), Math.sin(a) * s, 0.8); }
    }
    for (let i = 0; i < n(26 * K); i++) { const a = rand(6.28), s = rand(8, 34) * (0.4 + K * 0.6); // sparks
      this.emit(x, y + 0.6, z, Math.cos(a) * s, rand(5, 28) * (0.4 + K * 0.6), Math.sin(a) * s, { life: rand(0.4, 1.3), size: 0.12, grow: 0.03, r: 6, g: 2.9, b: 0.9, add: 1, drag: 0.8, up: -13, stretch: 0.045, heat: 1.6, glow: 1 }); }
  }

  splash(x, z, id) {
    const K = id === 'g105' ? 1.5 : id === 'g25' ? 0.3 : 0.8, y = -0.7; this.ring(x, y + 0.05, z, 0.5, 13 * K, 1.1, 0.7, 0.3, 0.5); for (let i = 0; i < this.n(26 * K + 2); i++) { const a = rand(6.28), s = rand(1, 7) * K; this.emit(x + rsym(K), y, z + rsym(K), Math.cos(a) * s, rand(8, 26) * (0.4 + K * 0.6), Math.sin(a) * s, { life: rand(0.9, 1.9), size: 0.8 * K, grow: 2.4 * K, r: 0.62, g: 0.68, b: 0.7, a: 0.6, drag: 0.5, up: -18, heat: 0.12 }); }
  }
  dust(x, y, z, size, n, a = 0.5) { for (let i = 0; i < this.n(n); i++) this.emit(x + rsym(size * 0.6), y + rand(0, size * 0.5), z + rsym(size * 0.6), rsym(size * 0.8), rand(0.3, 1.6), rsym(size * 0.8), { life: rand(1.5, 4), size: size * 0.35, grow: size * rand(0.9, 1.5), r: 0.44, g: 0.385, b: 0.31, a, drag: 1.5, up: 0.12, heat: 0.27 }); }

  fire(x, y, z, size, life, follow = null) { const e = { x, y, z, size, life, max: life, t: 0, follow }; if (this.emitters.length > 20) this.emitters.shift(); this.emitters.push(e); return e; }

  update(dt) {
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i]; e.life -= dt; if (e.life <= 0 || e.dead) { this.emitters.splice(i, 1); continue; } if (e.follow) { const t = e.follow(); if (t) { e.x = t.x; e.y = t.y; e.z = t.z; } }
      const k = Math.min(1, e.life / 6 + 0.15); e.t -= dt * this.mul; e.f = (e.f || 0) - dt;
      if (e.f <= 0) { e.f = 0.08; this.emit(e.x + rsym(e.size * 0.6), e.y + 0.3, e.z + rsym(e.size * 0.6), rsym(0.5), rand(2, 4), rsym(0.5), { life: 0.55, size: e.size * 0.6 * k, grow: e.size * 0.25, r: 3.2, g: 1.35, b: 0.35, a: 0.8 * k, add: 1, heat: 1.5, drag: 0.5 }); }
      if (e.t <= 0) { e.t = 0.3 + this.emitters.length * 0.02; this.emit(e.x, e.y + e.size * 0.7, e.z, rsym(0.5), rand(3, 5), rsym(0.5), { life: rand(6, 10), size: e.size * 0.7, grow: e.size * 4.4, r: 0.085, g: 0.08, b: 0.075, a: 0.62 * k, drag: 0.25, up: 0.2, heat: 0.5, wind: 1.5 }); }
    }
    const A = this.a, pos = A.iPos.array, col = A.iCol.array, mis = A.iMisc.array, vel = A.iVel.array; let n = 0;
    for (let k = 0; k < MAX; k++) {
      const p = this.P[k]; if (p.life <= 0) continue; p.life -= dt; if (p.life <= 0) continue;
      const t = 1 - p.life / p.max, dr = Math.exp(-p.drag * dt), w = p.wind * Math.min(1, t * 2.5) * (p.st ? 0 : 1); p.vx *= dr; p.vz *= dr; p.vy = p.vy * dr + p.up * dt; p.x += (p.vx + 1.9 * w) * dt; p.y += p.vy * dt; p.z += (p.vz + 0.8 * w) * dt; p.rot += p.vr * dt * (1 - t);
      const i = n * 4; n++; let add = p.add, r = p.r, g = p.g, b = p.b, a = p.a, heat = p.heat;
      if (p.cool) { const f = clamp((t - p.cool * 0.3) / (p.cool * 0.7), 0, 1); add = 1 - f; r = lerp(r * (1 - t), 0.13, f); g = lerp(g * (1 - t * 1.6), 0.118, f); b = lerp(b * (1 - t * 2), 0.105, f); heat = lerp(heat, 0.52, f); a *= f > 0 ? 0.85 : 1; }
      else if (add < 0.5) heat = lerp(heat, 0.24, t);
      a *= (p.st || add > 0.5 ? 1 : Math.min(1, t * 14)) * (1 - t) ** (p.cool ? 0.9 : 1.15); const s = p.s0 + (p.s1 - p.s0) * (1 - (1 - t) ** 2.2);
      pos[i] = p.x; pos[i + 1] = p.y; pos[i + 2] = p.z; pos[i + 3] = s; col[i] = r; col[i + 1] = g; col[i + 2] = b; col[i + 3] = a; mis[i] = p.rot; mis[i + 1] = add; mis[i + 2] = heat; mis[i + 3] = p.v; vel[i] = p.vx; vel[i + 1] = p.vy; vel[i + 2] = p.vz; vel[i + 3] = p.st;
    }
    this.live = n;
    if (this.imm) { for (const k in A) A[k].array.copyWithin(n * 4, MAX * 4, (MAX + this.imm) * 4); n += this.imm; this.imm = 0; }
    this.geo.instanceCount = n; for (const k in A) { A[k].clearUpdateRanges(); A[k].addUpdateRange(0, n * 4); A[k].needsUpdate = true; }
    this.rings.forEach((r, i) => { r.t += dt; const t = Math.min(1, r.t / r.max), e = 1 - (1 - t) ** 2; this.rp.array.set([r.x || 0, r.y || 0, r.z || 0, t >= 1 ? 0 : lerp(r.r0, r.r1, e)], i * 4); this.rc.array.set([r.bright || 0, r.width || 0.1, 0, (r.alpha || 0) * (1 - t)], i * 4); }); this.rp.needsUpdate = this.rc.needsUpdate = true;
    const v = this.G.view; this.uSun.value.copy(v.sunDir).transformDirection(v.camera.matrixWorldInverse); const nv = v.mode === 2; this.uAmb.value.setScalar(nv ? 0.05 : 0.25);
  }
  reset() { for (const p of this.P) p.life = 0; this.emitters.length = 0; }
}
