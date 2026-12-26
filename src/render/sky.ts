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

/** How deep the last picture was, for halos: near, far, and 1 when it can be read. Set by particles.ts. */
export const veil = { deep: { value: null as THREE.Texture | null }, reach: { value: new THREE.Vector3() } };

/** A halo is a flat picture, so the ground and the wall beside it would cut it in a line. This moves it towards your eyes without changing where or how large you see it.
 *  Whoever stands before the light then still hides it: it fades softly behind what is nearer than the light itself. */
export function uncut<T extends THREE.PointsMaterial | THREE.SpriteMaterial>(material: T, by: number | 'each'): T {
  const line = material instanceof THREE.PointsMaterial ? '#include <project_vertex>' : 'gl_Position = projectionMatrix * mvPosition;';
  // 'each': every halo of one drawing brings its own size and its own way towards the eyes.
  const each = by === 'each';
  const go = (share: number) => (each ? `aside * ${share.toFixed(2)}` : (by * share).toFixed(2));
  material.onBeforeCompile = (shader) => {
    if (each) {
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute vec2 halo;\nvarying float aside;\nvoid main() {\n aside = halo.y;').replace('gl_PointSize = size;', 'gl_PointSize = size * halo.x;');
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying float aside;\nvoid main() {');
    }
    shader.vertexShader = shader.vertexShader.replace(line, `${line}\n gl_Position = projectionMatrix * vec4(mvPosition.xyz * max(1.0 - ${go(1)} / length(mvPosition.xyz), 0.3), 1.0);\n far = -mvPosition.z;`).replace('void main() {', 'varying float far;\nvoid main() {');
    Object.assign(shader.uniforms, veil);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform highp sampler2D deep;\nuniform vec3 reach;\nvarying float far;\nvoid main() {').replace('#include <opaque_fragment>', `if (reach.z > 0.5) {
      float d = texelFetch(deep, min(ivec2(gl_FragCoord.xy), textureSize(deep, 0) - 1), 0).x;
      diffuseColor.a *= smoothstep(${go(-0.75)}, ${go(-0.12)}, reach.x * reach.y / (reach.y - d * (reach.y - reach.x)) - far);
    }
    // Right before your eyes it would fill the picture.
    diffuseColor.a *= smoothstep(0.4, 1.7, far);
    #include <opaque_fragment>`);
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

        // The moon: a ball lit a little from one side, with large soft seas and shallow craters. A ball, not a disc.
        // Measured on the screen, or a wide view would stretch it into an egg near the corners.
        vec3 v = mat3(viewMatrix) * d, m = mat3(viewMatrix) * moon;
        bool seen = v.z < -0.05 && m.z < -0.05;
        vec2 at = seen ? (v.xy / v.z - m.xy / m.z) * vec2(-1.0) / 0.056 : vec2(99.0);
        float r = length(at);
        float soft = fwidth(r) * 1.4;
        float disc = seen ? smoothstep(1.0 + soft, 1.0 - soft, r) : 0.0;
        vec3 face = vec3(0.0);
        if (disc > 0.0) {
          vec3 n = vec3(at, sqrt(max(1.0 - r * r, 0.0)));
          // Seas: few, large, with frayed shores.
          vec3 w = n * 1.55 + vec3(2.3, 7.1, 4.4);
          w += (vec3(noise(n * 3.1 + 11.0), noise(n * 3.1 + 23.0), 0.0) - 0.5) * 0.7;
          float seas = smoothstep(0.38, 0.7, noise(w) * 0.8 + noise(n * 6.5 + 3.0) * 0.2);
          float dust = noise(n * 13.0) * 0.6 + noise(n * 27.0) * 0.4;
          // Craters: bowls whose far wall catches the light. Small ones many, large ones few.
          float relief = 0.0;
          for (int i = 0; i < 11; i++) {
            float f = float(i), a = f * 2.39996 + 0.9, k = 0.2 + 0.72 * fract(f * 0.61803);
            float size = 0.05 + 0.12 * pow(fract(f * 0.377 + 0.2), 3.0);
            vec3 mid = vec3(cos(a) * k, sin(a) * k, sqrt(1.0 - k * k));
            vec3 to = n - mid;
            float e = length(to) / size;
            float wall = smoothstep(1.25, 0.95, e) * smoothstep(0.35, 0.95, e);
            relief += dot(to / size, vec3(0.55, -0.6, 0.0)) * wall * 0.17 - smoothstep(1.0, 0.5, e) * 0.035;
          }
          float lit = smoothstep(-0.25, 0.95, dot(n, normalize(vec3(-0.45, 0.4, 0.8))));
          face = tint * (0.9 - 0.42 * seas + (dust - 0.5) * 0.1 + relief * 1.15) * (0.3 + 0.7 * lit);
        }

        float cloud = heap(d);
        float cover = smoothstep(0.42, 0.68, cloud) * smoothstep(0.0, 0.12, d.y);
        // Thinner where the moon is, so it always shows.
        cover *= 1.0 - 0.6 * smoothstep(0.985, 0.9985, near);
        // Edges that face the moon are bright, bellies are dark.
        float edge = clamp((cloud - heap(normalize(d + (moon - d * near) * 0.11 + moon * 0.02))) * 5.0 + 0.35, 0.0, 1.0);
        float lining = (1.0 - smoothstep(0.42, 0.75, cloud)) * 0.7 + edge * 0.8;
        vec3 puff = mix(deep * 1.5, fog, 0.36) + tint * lining * (0.013 + 0.018 * pow(near, 6.0) + 0.24 * pow(near, 40.0));
        float off = max(acos(min(near, 1.0)) / 0.055 - 1.0, 0.0);
        c += tint * (0.075 / (1.0 + off * off * 2.2) + 0.045 * exp(-off * 0.42) + 0.022 * exp(-off * 0.16)) * step(0.0, dot(d, moon));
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
