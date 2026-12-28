import * as THREE from 'three';
import { CFG } from '../config.js';
import { U, MODE } from './sensor.js';
import { clamp, lerp } from './util.js';

const quadVS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const brightFS = `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uKnee;
void main(){ vec3 c = vec3(0.0);
  c += min(texture2D(tSrc, vUv + uPx*vec2(-1.0,-1.0)).rgb, 6.0); c += min(texture2D(tSrc, vUv + uPx*vec2(1.0,-1.0)).rgb, 6.0);
  c += min(texture2D(tSrc, vUv + uPx*vec2(-1.0,1.0)).rgb, 6.0);  c += min(texture2D(tSrc, vUv + uPx*vec2(1.0,1.0)).rgb, 6.0);
  c *= 0.25; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(uKnee, uKnee + 0.7, l), 1.0); }`;

const blurFS = `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx;
void main(){ vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
  c += (texture2D(tSrc, vUv + uPx*1.385).rgb + texture2D(tSrc, vUv - uPx*1.385).rgb) * 0.316;
  c += (texture2D(tSrc, vUv + uPx*3.231).rgb + texture2D(tSrc, vUv - uPx*3.231).rgb) * 0.0703;
  gl_FragColor = vec4(c, 1.0); }`;

const finalFS = `precision highp float; varying vec2 vUv;
uniform sampler2D tSrc, tBloom; uniform vec2 uRes; uniform float uMode, uTime, uGlitch, uFlash, uMuzzle, uBloom, uZoom, uRain, uDust; uniform vec2 uPan;
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec2 uv = vUv; float t = floor(uTime * 24.0);
  float row = floor(uv.y * 90.0);
  float tear = step(0.86, h12(vec2(row, t))) * uGlitch;
  uv.x += (h12(vec2(row, t + 3.0)) - 0.5) * 0.12 * tear;
  uv.x += (h12(vec2(floor(uv.y * 240.0), t)) - 0.5) * 0.0007;
  vec3 c = texture2D(tSrc, uv).rgb;
  vec3 b = uBloom > 0.5 ? texture2D(tBloom, uv).rgb : vec3(0.0);
  // our own muzzle flash, licking up from below the lens
  float mz = uMuzzle * exp(-dot((vUv - vec2(0.5, -0.12)) * vec2(1.5, 2.6), (vUv - vec2(0.5, -0.12)) * vec2(1.5, 2.6)) * 5.0); c += mz * vec3(1.5, 1.0, 0.55);
  if (uDust > 0.0) { // blowing sand, thick and thin
    vec2 p = vUv * vec2(3.2, 1.7) + uPan; float d = vn(p + vec2(uTime * 0.55, uTime * 0.12)) * 0.6 + vn(p * 2.7 + vec2(uTime * 1.5, uTime * 0.2)) * 0.4; d = smoothstep(0.18, 0.95, d) * uDust;
    if (uMode < 0.5) c = mix(c, vec3(0.44, 0.33, 0.20), d * 0.62); else if (uMode < 1.5) c = mix(c, vec3(0.24), d * 0.24); else c = mix(c, vec3(0.16), d * 0.6);
  }
  if (uRain > 0.0) { // streaks falling away from the lens
    vec2 q = (vUv - vec2(0.5, 0.62)) * vec2(2.1, 1.0); float r = length(q) + 1e-3, a = atan(q.y, q.x), s = 0.0;
    for (int k = 0; k < 2; k++) { float n = k == 0 ? 90.0 : 150.0, id = floor(a * n), z = fract(h12(vec2(id, float(k) * 7.0)) + uTime * (k == 0 ? 2.6 : 1.9) + 0.35 / r); s += smoothstep(0.90, 1.0, z) * step(0.62, h12(vec2(id, floor(uTime * 5.0)))) * smoothstep(0.5, 0.1, abs(fract(a * n) - 0.5)) * smoothstep(0.06, 0.5, r); }
    c += s * uRain * (uMode < 0.5 ? vec3(0.035, 0.045, 0.055) : uMode < 1.5 ? vec3(0.03) : vec3(0.02));
  }
  vec2 cell = floor(uv * uRes);
  float g = h12(cell + mod(t, 61.0) * 17.0) + h12(floor(cell * 0.5) + mod(t, 53.0) * 11.0) - 1.0;
  float vig = 1.0 - dot(vUv - 0.5, vUv - 0.5) * 1.15;
  float line = 0.965 + 0.035 * sin(uv.y * uRes.y * 1.5708);
  if (uMode < 0.5) {                       // daylight TV
    c += b * 0.55 + uFlash * 0.10;
    c = c * 1.42; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
    float l = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(vec3(l), c, 0.66) * vec3(1.02, 1.0, 0.95);
    c = pow(max(c, 0.0), vec3(1.0 / 2.2));
    c = mix(vec3(0.055, 0.06, 0.06), c, 0.96);
    c += g * 0.05;
  } else if (uMode < 1.5) {                // white-hot thermal
    float l = c.r + b.r * 0.65 + uFlash * 0.16;
    l = 1.0 - exp(-max(l - 0.05, 0.0) * 2.1);
    l = l * 1.12 * line + g * 0.055;
    c = vec3(l) * vec3(0.97, 1.0, 0.98);
  } else {                                 // night vision
    float l = dot(c, vec3(0.32, 0.55, 0.13)) * 3.1 + dot(b, vec3(0.5)) * 1.0 + uFlash * 0.35;
    l = 1.0 - exp(-l * 1.7); l = pow(l, 0.72);
    l = l * line + g * 0.085 * (1.15 - l * 0.6);
    c = mix(vec3(0.01, 0.06, 0.02), vec3(0.42, 1.0, 0.48), clamp(l, 0.0, 1.0)); c += max(l - 0.86, 0.0) * vec3(1.6, 0.4, 1.4);
    vig = 1.0 - pow(length((vUv - 0.5) * vec2(1.25, 1.12)), 3.0) * 1.25;
  }
  c *= clamp(vig, 0.0, 1.0);
  c = mix(c, vec3(h12(cell + t * 7.0)) * 0.6, uGlitch * 0.55);
  gl_FragColor = vec4(c, 1.0);
}`;

export class View {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; // the final pass does its own encoding
    r.setPixelRatio(1);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
    r.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CFG.zooms[0], 2, 20, 1500);
    this.mode = MODE.TV; this.glitch = 0; this.flash = 0; this.muzzle = 0; this.frame = 0; this.tier = 0;

    this.sunDir = new THREE.Vector3(-0.62, 0.52, 0.48).normalize();
    const sun = this.sun = new THREE.DirectionalLight(0xffdcb0, 2.7);
    sun.castShadow = true; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.12;
    this.scene.add(sun, sun.target);
    this.hemi = new THREE.HemisphereLight(0x9fb4cc, 0x6b5a45, 1.45);
    this.scene.add(this.hemi);
    this.lights = [0, 1].map(() => { const l = new THREE.PointLight(0xffa050, 0, 90, 1.6); l.userData.life = 0; this.scene.add(l); return l; });
    this.scene.fog = new THREE.Fog(0x8f8f88, 330, 1000);
    this.scene.background = new THREE.Color(0x8f8f88);

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene(); this.quadScene.add(this.quad);
    this.quadCam = new THREE.Camera();
    const m = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: quadVS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    this.mBright = m(brightFS, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uKnee: { value: 0.9 } });
    this.mBlur = m(blurFS, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.mFinal = m(finalFS, { tSrc: { value: null }, tBloom: { value: null }, uRes: { value: new THREE.Vector2() }, uMode: U.uMode,
      uTime: U.uTime, uGlitch: { value: 0 }, uFlash: { value: 0 }, uMuzzle: { value: 0 }, uBloom: { value: 1 }, uZoom: { value: 0 }, uRain: { value: 0 }, uDust: { value: 0 }, uPan: { value: new THREE.Vector2() } });
    this.env = {};
    this.setTier(0);
  }

  get q() { return CFG.tiers[this.tier]; }

  setTier(i) {
    this.tier = clamp(i, 0, CFG.tiers.length - 1);
    const s = this.sun.shadow, q = this.q;
    if (s.mapSize.x !== q.shadow) { s.mapSize.set(q.shadow, q.shadow); s.map?.dispose(); s.map = null; }
    this.resize();
  }

  resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), q = this.q;
    const k = Math.min(q.scale, Math.max(1, window.devicePixelRatio || 1)) * Math.min(1, 1000 / Math.max(w, h));
    const pw = Math.round(w * k), ph = Math.round(h * k);
    this.w = w; this.h = h; this.pw = pw; this.ph = ph;
    this.renderer.setSize(pw, ph, false);
    for (const t of ['rt', 'b1', 'b2']) this[t]?.dispose();
    this.rt = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType, samples: q.msaa });
    const bw = Math.max(1, pw >> 2), bh = Math.max(1, ph >> 2);
    this.b1 = new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, depthBuffer: false });
    this.b2 = new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, depthBuffer: false });
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
  }

  setMode(m) {
    this.mode = m; U.uMode.value = m; this.glitch = 1;
    const nv = m === MODE.NIGHT, th = m === MODE.THERMAL;
    // Night vision looks at the same scene with the sun turned down to moonlight. Thermal keeps one light level whatever the weather.
    const E = this.env, dark = E.night && !th; this.day = nv ? 0.55 : dark ? 0.62 : E.dust && !th ? 1.7 : 2.7; this.sun.intensity = this.day; this.hemi.intensity = nv ? 0.42 : dark ? 0.5 : E.dust && !th ? 1.7 : 1.45;
    this.sun.color.set(nv ? 0xffffff : dark ? 0x9fbcf0 : 0xffdcb0); U.uNight.value = E.night && !th ? (nv ? 0.5 : 1) : 0; const fog = this.scene.fog; fog.near = E.dust && !th ? 190 : 330; fog.far = E.dust && !th ? 620 : 1000;
    const f = th ? 0x3a3a3a : nv ? 0x202020 : dark ? 0x10151b : E.dust ? 0x9c835e : 0x8f8f88;
    this.scene.fog.color.set(f); this.scene.background.set(f);
    this.mBright.uniforms.uKnee.value = th ? 0.6 : nv ? 0.55 : 0.95;
  }

  // env: { night, rain 0..1, dust 0..1 }
  setEnv(env = {}) { this.env = env; const u = this.mFinal.uniforms; u.uRain.value = env.rain || 0; u.uDust.value = env.dust || 0; this.bolt = 6; this.boltT = 0; this.setMode(this.mode); }

  // Short-lived explosion light, reusing the dimmer of the two slots.
  light(x, y, z, intensity, life) {
    const l = this.lights[0].intensity <= this.lights[1].intensity ? this.lights[0] : this.lights[1];
    l.position.set(x, y, z); l.intensity = l.userData.peak = intensity; l.userData.life = l.userData.max = life;
  }

  update(dt) {
    this.glitch = Math.max(0, this.glitch - dt * 4.5);
    this.flash = Math.max(0, this.flash - dt * 7); this.muzzle = Math.max(0, this.muzzle - dt * 9);
    if (this.env.night && this.env.rain) { if ((this.bolt -= dt) <= 0) { this.bolt = 9 + Math.random() * 16; this.boltT = 0.34; this.onBolt?.(); } if (this.boltT > 0) { this.boltT -= dt; const k = this.boltT > 0.24 || (this.boltT < 0.16 && this.boltT > 0.06) ? 1 : 0.15; if (this.mode !== MODE.THERMAL) this.sun.intensity = this.day + 3.2 * k * (this.boltT > 0 ? 1 : 0); if (this.boltT <= 0) this.sun.intensity = this.day; } }
    for (const l of this.lights) {
      if (l.userData.life > 0) { l.userData.life -= dt; const t = Math.max(0, l.userData.life / l.userData.max); l.intensity = l.userData.peak * t * t; } else l.intensity = 0;
    }
  }

  // Shadow box follows the aim point and tightens with zoom so close views stay crisp.
  fitShadow(x, z, fov) {
    const ext = clamp(lerp(34, 125, (fov - 5.5) / 16.5), 34, 125), cam = this.sun.shadow.camera, texel = (ext * 2) / this.q.shadow;
    if (cam.right !== ext) { cam.left = cam.bottom = -ext; cam.right = cam.top = ext; cam.near = 10; cam.far = 520; cam.updateProjectionMatrix(); }
    const s = Math.max(texel * 8, 1);
    x = Math.round(x / s) * s; z = Math.round(z / s) * s;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x, 0, z).addScaledVector(this.sunDir, 260);
  }

  pass(mat, target) { this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.quadScene, this.quadCam); }

  render() {
    const r = this.renderer; r.info.reset();
    if (this.frame++ % this.q.shadowEvery === 0) r.shadowMap.needsUpdate = true;
    r.setRenderTarget(this.rt); r.render(this.scene, this.camera);
    const f = this.mFinal.uniforms, bw = this.b1.width, bh = this.b1.height;
    if (this.q.bloom) {
      this.mBright.uniforms.tSrc.value = this.rt.texture; this.mBright.uniforms.uPx.value.set(1 / this.pw, 1 / this.ph);
      this.pass(this.mBright, this.b1);
      for (const s of [1, 2.2]) {
        this.mBlur.uniforms.tSrc.value = this.b1.texture; this.mBlur.uniforms.uPx.value.set(s / bw, 0); this.pass(this.mBlur, this.b2);
        this.mBlur.uniforms.tSrc.value = this.b2.texture; this.mBlur.uniforms.uPx.value.set(0, s / bh); this.pass(this.mBlur, this.b1);
      }
    }
    f.tSrc.value = this.rt.texture; f.tBloom.value = this.b1.texture; f.uBloom.value = this.q.bloom ? 1 : 0;
    f.uRes.value.set(this.w, this.h); f.uGlitch.value = this.glitch; f.uFlash.value = this.flash; f.uMuzzle.value = this.muzzle; f.uPan.value.set(this.sun.target.position.x * 0.012, this.sun.target.position.z * -0.012);
    this.pass(this.mFinal, null);
  }
}
