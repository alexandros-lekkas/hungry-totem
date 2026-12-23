/** The sky and the halo round a glowing thing. */
import * as THREE from 'three';
import { MIST, MOON_WAY } from './mist';

function glowTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  // Fades so gently that its edge never shows.
  for (let i = 0; i <= 12; i++) g.addColorStop(i / 12, `rgba(255,255,255,${0.9 * (1 - i / 12) ** 3.2})`);
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}
export const GLOW_MAP = glowTexture();

/** A halo is a flat picture, so the ground and the wall beside it would cut it in a line. This moves it towards your eyes without changing where or how large you see it. */
export function uncut<T extends THREE.PointsMaterial | THREE.SpriteMaterial>(material: T, by: number): T {
  const line = material instanceof THREE.PointsMaterial ? '#include <project_vertex>' : 'gl_Position = projectionMatrix * mvPosition;';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(line, `${line}\n gl_Position = projectionMatrix * vec4(mvPosition.xyz * max(1.0 - ${by.toFixed(2)} / length(mvPosition.xyz), 0.3), 1.0);`);
  };
  material.customProgramCacheKey = () => `uncut${by}`;
  return material;
}

/** Random numbers for the clouds, which repeat. */
function heapTile(): THREE.DataTexture {
  const data = Uint8Array.from({ length: 64 * 64 }, (_, i) => { const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return (v - Math.floor(v)) * 256; });
  const map = new THREE.DataTexture(data, 64, 64, THREE.RedFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function makeSky(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { tile: { value: heapTile() }, haze: { value: new THREE.Color() }, red: { value: 0 }, time: { value: 0 }, moon: { value: MOON_WAY } },
    vertexShader: 'varying vec3 vWay; void main() { vWay = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vWay; uniform vec3 haze; uniform vec3 moon; uniform float red; uniform float time;
      ${MIST}
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
      // The same soft noise from a picture: one look instead of eight sums, which is most of what the sky costs.
      uniform sampler2D tile;
      float puffs(vec2 x) { vec2 i = floor(x), f = fract(x); return texture2D(tile, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 64.0).r; }
      // Heaped night clouds, laid on a flat ceiling.
      float heap(vec3 d) {
        // Flatter than a true ceiling, so they do not run together in streaks over your head.
        vec2 q = d.xz / (max(d.y, 0.0) * 0.8 + 0.22) * 1.45 + vec2(time * 0.005, time * 0.002);
        q += (puffs(q * 1.1 + 4.0) - 0.5) * 0.55;
        return puffs(q * 1.15) * 0.5 + puffs(q * 2.5 + 17.0) * 0.26 + puffs(q * 5.4 + 31.0) * 0.15 + puffs(q * 11.0) * 0.09;
      }
      void main() {
        vec3 d = normalize(vWay);
        vec3 fog = mistOf(haze, d);
        vec3 tint = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.1, 0.045), red);
        vec3 deep = mix(vec3(0.0055, 0.0085, 0.021), vec3(0.016, 0.003, 0.006), red);
        float near = max(dot(d, moon), 0.0);
        vec3 c = mix(fog, deep, smoothstep(0.0, 0.38, d.y));
        vec3 cell = floor(d * 90.0);
        c += step(0.988, hash(cell)) * smoothstep(0.2, 0.03, length(fract(d * 90.0) - 0.5)) * smoothstep(0.15, 0.5, d.y) * 0.3 * hash(cell + 3.0);

        // The moon: a crisp disc with soft grey seas and a few craters.
        // Measured on the screen, or a wide view would stretch it into an egg near the corners.
        vec3 v = mat3(viewMatrix) * d, m = mat3(viewMatrix) * moon;
        bool seen = v.z < -0.05 && m.z < -0.05;
        vec2 at = seen ? (v.xy / v.z - m.xy / m.z) * vec2(-1.0) / 0.066 : vec2(99.0);
        float r = length(at);
        float soft = fwidth(r) * 1.2;
        float disc = seen ? smoothstep(1.0 + soft, 1.0 - soft, r) : 0.0;
        float seas = disc > 0.0 ? smoothstep(0.38, 0.68, noise(vec3(at * 1.7 + 3.0, 1.0)) * 0.7 + noise(vec3(at * 4.0, 5.0)) * 0.3) : 0.0;
        float pits = 0.0;
        if (disc > 0.0) for (int i = 0; i < 6; i++) {
          float a = float(i) * 2.4 + 0.6, k = 0.3 + 0.11 * float(i);
          float e = length(at - vec2(cos(a), sin(a)) * k) / (0.09 + 0.05 * fract(float(i) * 0.37));
          pits += smoothstep(1.0, 0.75, e) * 0.16 - smoothstep(0.25, 0.0, abs(e - 1.05)) * 0.1;
        }
        vec3 face = tint * (0.8 - 0.36 * seas - pits * 1.2) * (0.72 + 0.28 * sqrt(max(1.0 - r * r, 0.0)));

        float cloud = heap(d);
        float cover = smoothstep(0.42, 0.68, cloud) * smoothstep(0.0, 0.12, d.y);
        // Thinner where the moon is, so it always shows.
        cover *= 1.0 - 0.72 * smoothstep(0.985, 0.9985, near);
        // Edges that face the moon are bright, bellies are dark.
        float edge = clamp((cloud - heap(normalize(d + (moon - d * near) * 0.11 + moon * 0.02))) * 5.0 + 0.35, 0.0, 1.0);
        float lining = (1.0 - smoothstep(0.42, 0.75, cloud)) * 0.7 + edge * 0.8;
        vec3 puff = mix(deep * 1.5, fog, 0.36) + tint * lining * (0.013 + 0.018 * pow(near, 6.0) + 0.24 * pow(near, 40.0));
        c += tint * (0.13 * exp(-max(r - 1.0, 0.0) * 1.1) + 0.03 * exp(-max(acos(min(near, 1.0)) / 0.064 - 1.0, 0.0) * 0.28)) * step(0.0, dot(d, moon));
        c = mix(c, face * 1.15, disc);
        c = mix(c, puff, cover * 0.94);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #ifdef TONE_MAPPING
          // Straight to the screen: a grain too small to see keeps the dark from falling into steps.
          gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
        #endif
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat);
  sky.frustumCulled = false;
  // Last of all that is solid, so it is only painted where nothing covers it.
  sky.renderOrder = 10;
  return sky;
}
