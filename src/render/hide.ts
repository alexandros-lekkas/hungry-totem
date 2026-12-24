/** What the animals of beasts.ts are drawn with. Apart from their shapes, which a worker makes without a page. */
import * as THREE from 'three';
import { rimmed } from './surface';

/** The shared look, and the bending. */
export const hide = rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), 0.46);
const paint = hide.onBeforeCompile;
hide.onBeforeCompile = (s, renderer) => {
  paint.call(hide, s, renderer);
  // A little of the night sky in every shadow, so a back never turns into a hole.
  s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += (diffuseColor.rgb * vec3(0.8, 0.95, 1.25) + 0.006) * 0.085;`);
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>
      attribute vec4 pivotA, pivotB, turnA, turnB;
      attribute vec3 axisA, axisB;
      attribute vec4 lid;
      float turnOf(float i) {
        vec4 t = i < 4.5 ? turnA : turnB;
        float k = i < 4.5 ? i : i - 4.0;
        return k < 0.5 ? 0.0 : k < 1.5 ? t.x : k < 2.5 ? t.y : k < 3.5 ? t.z : t.w;
      }
      vec3 spin(vec3 v, vec3 axis, float a) {
        float l = length(axis);
        if (l < 1e-4) return v;
        a *= l;
        axis /= l;
        float c = cos(a);
        return v * c + cross(axis, v) * sin(a) + axis * dot(axis, v) * (1.0 - c);
      }`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float byA = turnOf(pivotA.w), byB = turnOf(pivotB.w);
      objectNormal = spin(spin(objectNormal, axisB, byB), axisA, byA);`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.xy = mix(transformed.xy, lid.zx, lid.w * turnB.z);
      transformed.y = mix(transformed.y, lid.x, lid.y * turnB.w);
      transformed.z -= 0.024 * lid.y * smoothstep(0.6, 1.0, turnB.w);
      transformed = spin(transformed - pivotB.xyz, axisB, byB) + pivotB.xyz;
      transformed = spin(transformed - pivotA.xyz, axisA, byA) + pivotA.xyz;`);
};
hide.customProgramCacheKey = () => 'beasts-3';
