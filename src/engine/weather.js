import * as THREE from 'three';
import { U } from './sensor.js';

const N = 1500;
/* Rain that falls through the world under the aircraft. Every drop lives in a box around the aim point and is
   placed entirely on the GPU, so it costs one draw call and no CPU. Two thirds are falling streaks, the rest are splashes. */
const VS = `attribute vec4 iSeed; uniform vec3 uAim; uniform float uTime, uSize, uPx, uAmt; varying vec2 vP; varying float vA, vS;
float h(float n){ return fract(sin(n) * 43758.5453); }
float wrap(float v, float c){ return mod(v - c + uSize * 0.5, uSize) - uSize * 0.5 + c; }
void main(){
  vP = position.xy; vS = step(0.66, iSeed.w); vec3 p; vA = step(iSeed.z, uAmt);
  vec3 toCam = normalize(cameraPosition - uAim), d = normalize(vec3(0.17, -1.0, 0.09)); float H = uSize * 0.42;
  if (vS < 0.5) {
    float f = iSeed.y * 9.0 + uTime * (1.15 + iSeed.w * 0.7), n = floor(f), y = H * (1.0 - fract(f));
    p = vec3(wrap(h(iSeed.x * 91.7 + n) * uSize, uAim.x), y + 0.5, wrap(h(iSeed.x * 47.3 + n * 1.7) * uSize, uAim.z)); p.xz += d.xz * (H - y);
    vec3 side = normalize(cross(d, toCam)); p += d * position.y * uPx * (9.0 + 7.0 * iSeed.z) + side * position.x * uPx * 0.62; vA *= smoothstep(0.0, 0.12, fract(f)) * (0.55 + 0.45 * iSeed.z);
  } else {
    float f = iSeed.y * 9.0 + uTime * (3.2 + iSeed.x * 2.0), n = floor(f), t = fract(f);
    p = vec3(wrap(h(iSeed.x * 91.7 + n) * uSize, uAim.x), 0.15, wrap(h(iSeed.x * 47.3 + n * 1.7) * uSize, uAim.z)) + toCam * 5.0;
    p += vec3(position.x, 0.0, position.y) * uPx * (0.8 + t * 3.2); vA *= (1.0 - t) * 0.9;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FS = `varying vec2 vP; varying float vA, vS; uniform float uMode;
void main(){ float r = length(vP), a = vS < 0.5 ? (1.0 - abs(vP.x)) * (1.0 - vP.y * vP.y) : smoothstep(1.0, 0.75, r) * smoothstep(0.35, 0.7, r);
  vec3 c = uMode < 0.5 ? vec3(0.13, 0.16, 0.19) : uMode < 1.5 ? vec3(0.075) : vec3(0.07); gl_FragColor = vec4(c * a * vA, 0.0); }`;

export class Rain {
  constructor(scene) {
    const q = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position);
    const s = new Float32Array(N * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = N;
    this.u = { uAim: { value: new THREE.Vector3() }, uTime: U.uTime, uMode: U.uMode, uSize: { value: 100 }, uPx: { value: 0.1 }, uAmt: { value: 1 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 12; this.mesh.visible = false; scene.add(this.mesh);
  }
  set(amount) { this.mesh.visible = amount > 0; this.u.uAmt.value = amount; }
  update(aim, cam, h) { if (!this.mesh.visible) return; const H = 2 * cam.position.distanceTo(aim) * Math.tan(cam.fov * Math.PI / 360); this.u.uAim.value.copy(aim); this.u.uPx.value = H / h; this.u.uSize.value = H * Math.max(1.6, cam.aspect * 1.12); }
}
