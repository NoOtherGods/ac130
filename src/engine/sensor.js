import * as THREE from 'three';

export const MODE = { TV: 0, THERMAL: 1, NIGHT: 2 };
export const MODE_NAMES = ['TV', 'WHOT', 'NVG'];

// Shared by every material so one write flips the whole scene between sensors.
export const U = { uMode: { value: 0 }, uTime: { value: 0 } };

// Patches a stock material so it can output temperature instead of colour.
// Heat is 0..1 (body heat ~0.9, fire > 1) from the aHeat attribute or a constant.
export function sensorize(mat, { heat = 0.25, attr = false, extra = null } = {}) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uMode = U.uMode; s.uniforms.uTime = U.uTime; s.uniforms.uHeat = { value: heat };
    if (extra?.uniforms) Object.assign(s.uniforms, extra.uniforms);
    const vDecl = attr ? 'attribute float aHeat; varying float vHeat;\n' : '';
    s.vertexShader = vDecl + (extra?.vertexPars || '') + s.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>\n${attr ? 'vHeat = aHeat;' : ''}\n${extra?.vertex || ''}`);
    s.fragmentShader = `uniform float uMode, uTime, uHeat;\n${attr ? 'varying float vHeat;\n' : ''}${extra?.fragmentPars || ''}`
      + s.fragmentShader
        .replace('#include <map_fragment>', `float heat = ${attr ? 'vHeat' : 'uHeat'};\n#include <map_fragment>\n${extra?.fragment || ''}`)
        // instance/vertex colours are authored in sRGB
        .replace('#include <color_fragment>', attr ? '#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA) || defined(USE_INSTANCING_COLOR)\ndiffuseColor.rgb *= pow(vColor.rgb, vec3(2.2));\n#endif' : '#include <color_fragment>')
        .replace('#include <opaque_fragment>', `
          if (uMode > 0.5 && uMode < 1.5) {
            float l = clamp(dot(outgoingLight, vec3(0.33)), 0.0, 0.7);
            outgoingLight = vec3(heat * (0.8 + 0.45 * l) + (l - 0.2) * 0.26);
          }
          #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `sensor-${attr}-${extra?.key || ''}`;
  return mat;
}

export const lambert = (params, opts) => sensorize(new THREE.MeshLambertMaterial(params), opts);
