/**
 * What happens between the 3D picture and the screen: mist with moonbeams and lamplight in it, soft shade in
 * corners, bloom, the night grade and a vignette. Phones skip all of it and draw straight to the screen.
 */
import * as THREE from 'three';
import { EDGE, GRID, HEIGHTS } from '../sim/island';
import type { Plane } from './cut';
import { MIST, MOON_WAY } from './mist';
import { GRADE } from './shade';

/** Lamps that light up the mist round them. */
const GLOWS = 10;
const QUAD = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const VERTEX = 'varying vec2 uv0; void main() { uv0 = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export interface Glow {
  x: number;
  y: number;
  z: number;
  power: number;
  color: THREE.Color;
  /** How quickly it fades away from the lamp. */
  tight?: number;
}

export const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, more: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: `varying vec2 uv0;\n${fragmentShader}`, depthTest: false, depthWrite: false, toneMapped: false, ...more });
const target = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
/** Light in 4 bytes a pixel instead of 8: half the memory to fill, and no difference to see. */
const THRIFTY = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } as const;

/** Soft noise that repeats, for the mist. */
function clouds(): THREE.DataTexture {
  const n = 128;
  const data = new Uint8Array(n * n);
  const at = (x: number, y: number, k: number) => {
    const s = Math.sin((((x % k) + k) % k) * 127.1 + (((y % k) + k) % k) * 311.7 + k) * 43758.5453;
    return s - Math.floor(s);
  };
  // Coarse to fine. The dots of each layer first, then what lies between them.
  const sum = new Float64Array(n * n);
  for (const [k, w] of [[4, 0.42], [8, 0.29], [16, 0.18], [32, 0.11]] as const) {
    const dots = Float64Array.from({ length: (k + 1) * (k + 1) }, (_, c) => at(c % (k + 1), Math.floor(c / (k + 1)), k));
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const px = (x / n) * k;
      const py = (y / n) * k;
      const c = Math.floor(py) * (k + 1) + Math.floor(px);
      let fx = px % 1;
      let fy = py % 1;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      sum[y * n + x] += w * ((dots[c] * (1 - fx) + dots[c + 1] * fx) * (1 - fy) + (dots[c + k + 1] * (1 - fx) + dots[c + k + 2] * fx) * fy);
    }
  }
  for (let c = 0; c < sum.length; c++) data[c] = sum[c] * 255;
  const map = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/**
 * The ground as the low mist knows it: the same, but it rises no steeper than `STEEP`. Mist hung on a cliff like a skin, bright along its edge and thin before its
 * face, so a hill stood in it like a cut box. Now it lies at the foot and the top stands clear.
 */
const STEEP = 0.7;
export function mistBed(heights: Float32Array, grid: number): Float32Array {
  const bed = heights.map((h) => Math.max(h, 0));
  const lean = (at: number, from: number, rise: number) => { if (bed[from] + rise < bed[at]) bed[at] = bed[from] + rise; };
  for (const way of [1, -1]) {
    for (let k = 0; k < bed.length; k++) {
      const at = way > 0 ? k : bed.length - 1 - k, x = at % grid;
      const row = at - way * grid, inside = row >= 0 && row < bed.length;
      if (way > 0 ? x > 0 : x < grid - 1) lean(at, at - way, STEEP);
      if (!inside) continue;
      lean(at, row, STEEP);
      if (x > 0) lean(at, row - 1, STEEP * Math.SQRT2);
      if (x < grid - 1) lean(at, row + 1, STEEP * Math.SQRT2);
    }
  }
  return bed;
}

export interface Air { mist: THREE.Color; time: number; red: number; dread: number; ghost?: number; hunter: THREE.Vector4; fine: boolean; camp?: boolean; part?: THREE.Vector4; walls?: readonly Plane[] }

export class Post {
  /** The 3D picture, in light rather than screen colours. */
  readonly scene: THREE.WebGLRenderTarget;
  /** The mist, half as large: its light, and how much of the picture is left behind it. */
  readonly air = target();
  private blooms = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(4, 4, { ...THRIFTY, depthBuffer: false }));
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private stage = new THREE.Scene();
  private quad = new THREE.Mesh(QUAD);
  private spots = Array.from({ length: GLOWS }, () => new THREE.Vector4());
  private tints = Array.from({ length: GLOWS }, () => new THREE.Vector4());
  private corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  protected airPass: THREE.ShaderMaterial;
  private down: THREE.ShaderMaterial;
  private up: THREE.ShaderMaterial;
  private last: THREE.ShaderMaterial;

  constructor(protected renderer: THREE.WebGLRenderer) {
    const depth = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.scene = new THREE.WebGLRenderTarget(4, 4, { ...THRIFTY, samples: 4, depthTexture: depth });
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
    this.airPass = pass({
      depth: { value: depth }, noise: { value: clouds() }, bed: { value: null }, edge: { value: 1 }, time: { value: 0 },
      eye: { value: new THREE.Vector3() }, ahead: { value: new THREE.Vector3() }, corner: { value: this.corners }, clip: { value: new THREE.Vector2() }, size: { value: new THREE.Vector2() },
      spots: { value: this.spots }, tints: { value: this.tints }, mist: { value: new THREE.Color() }, moon: { value: new THREE.Color() }, moonAt: { value: new THREE.Vector3() },
      shade: { value: null }, toShade: { value: new THREE.Matrix4() }, hunter: { value: new THREE.Vector4() }, fine: { value: 1 }, spread: { value: 1 },
      walls: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    }, `
      uniform highp sampler2D depth; uniform sampler2D noise; uniform sampler2D bed; uniform float edge; uniform float time;
      uniform vec3 eye; uniform vec3 ahead; uniform vec3 corner[3]; uniform vec2 clip; uniform vec2 size;
      uniform vec4 spots[${GLOWS}]; uniform vec4 tints[${GLOWS}]; uniform vec3 mist; uniform vec3 moon; uniform vec3 moonAt;
      uniform highp sampler2DShadow shade; uniform mat4 toShade; uniform vec4 hunter; uniform float fine; uniform float spread; uniform vec4 walls[3];
      ${MIST}
      float away(vec2 uv) { float d = texture2D(depth, uv).x; return clip.x * clip.y / (clip.y - d * (clip.y - clip.x)); }
      vec3 ray(vec2 uv) { return corner[0] + corner[1] * uv.x + corner[2] * uv.y; }
      // The point seen at a pixel, taken at the middle of that pixel, where its depth was measured.
      vec3 spot(vec2 uv) { vec2 full = vec2(textureSize(depth, 0)); uv = (floor(uv * full) + 0.5) / full; return ray(uv) * away(uv); }
      float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      float ground(vec2 p) { return max(texture2D(bed, (p + edge + 0.5) / (2.0 * edge + 1.0)).g, 0.0); }
      void main() {
        float z = away(uv0);
        vec3 r = ray(uv0);
        float stretch = length(r);
        vec3 way = r / stretch;
        float far = min(z * stretch, 70.0);
        float speck = dither(gl_FragCoord.xy);

        // Soft shade where things meet.
        float open = 1.0;
        // Not on the sea: its folds would show as rows of dark dots along every breaker.
        vec3 here = eye + r * z;
        // Behind a wall that is not drawn (cut.ts) there is nothing, no mist and no moonbeam either.
        if (walls[0] != vec4(0.0)) for (int i = 0; i < 3; i++) if (dot(walls[i], vec4(here, 1.0)) < -0.005) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
        bool wet = here.y < 1.0 && texture2D(bed, (here.xz + edge + 0.5) / (2.0 * edge + 1.0)).r < -0.1;
        if (fine > 0.5 && z < 24.0 && !wet) {
          vec3 p = spot(uv0);
          vec2 px = 1.0 / size;
          vec3 right = spot(uv0 + vec2(px.x, 0.0)) - p, left = p - spot(uv0 - vec2(px.x, 0.0));
          vec3 above = spot(uv0 + vec2(0.0, px.y)) - p, below = p - spot(uv0 - vec2(0.0, px.y));
          vec3 n = normalize(cross(dot(right, right) < dot(left, left) ? right : left, dot(above, above) < dot(below, below) ? above : below));
          float reach = 0.7;
          vec2 wide = min(reach * spread / z, 0.12) * vec2(size.y / size.x, 1.0);
          float shut = 0.0;
          for (int i = 0; i < 9; i++) {
            float a = (float(i) + speck) * 2.39996, d = sqrt((float(i) + 0.5) / 9.0);
            vec2 at = uv0 + vec2(cos(a), sin(a)) * d * wide;
            vec3 v = spot(at);
            float near = dot(v, ahead);
            v -= p;
            float l = dot(v, v);
            // What you hold up casts none on the wall behind it.
            if (near > 0.9 || z - near < 0.15) shut += max(dot(v, n) / sqrt(l + 1e-4) - 0.12, 0.0) * smoothstep(reach * reach * 2.0, 0.0, l);
          }
          open = 1.0 - min(shut / 9.0 * 2.7, 0.8) * smoothstep(24.0, 11.0, z);
        }

        // Lamps light the mist round them.
        vec3 warm = vec3(0.0);
        // What stands close to you does hide a lamp.
        float spill = 0.9 * smoothstep(5.0, 22.0, z * stretch);
        for (int i = 0; i < ${GLOWS}; i++) {
          if (spots[i].w <= 0.0) continue;
          vec3 to = spots[i].xyz - eye;
          float b = dot(to, way);
          float h = sqrt(max(dot(to, to) - b * b, 0.0) + 0.05);
          float upTo = atan((z * stretch - b) / h);
          // A lamp behind a far hill or below the horizon still glows round the edge, softer, so its halo is never cut in a line.
          float sum = (upTo + atan(b / h)) / h + spill * (1.5708 - upTo) / sqrt(h * h + 0.3 / (tints[i].w * tints[i].w));
          warm += tints[i].rgb * spots[i].w * sum * exp(-h * tints[i].w - max(b, 0.0) * 0.04 * tints[i].w);
        }

        // A walk through the low mist, with moonbeams where the leaves let them in.
        float veil = 0.0, beam = 0.0;
        // Nothing hangs in the air within a few steps of you, so what stands there needs no walk at all.
        float reachAll = min(z * stretch, 34.0 + 5.0 * max(eye.y - 6.0, 0.0));
        float steps = reachAll < 5.0 ? 0.0 : fine > 0.5 ? 9.0 : 6.0;
        float before = 4.0;
        for (float i = 0.0; i < 9.0; i++) {
          if (i >= steps) break;
          float t1 = 4.0 + pow((i + 1.0) / steps, 1.5) * (reachAll - 4.0);
          float t = mix(before, t1, speck);
          float dt = max(t1 - before, 0.0);
          before = t1;
          vec3 p = eye + way * t;
          float up = p.y - ground(p.xz);
          // Separate banks, thick in the middle and as high as they are thick, with clear dark air between them.
          float puff = texture2D(noise, p.xz * 0.018 + vec2(time * 0.0035 + p.y * 0.017, time * 0.0015 - p.y * 0.026)).r;
          // Far off they run together, or the gaps between them would stand in the sky as dark wedges.
          float bank = mix(smoothstep(0.46, 0.74, puff), 0.28, 0.6 * smoothstep(12.0, 30.0, t));
          // They float a little over the ground, so they do not end in a line on the grass.
          float thick = bank * exp(-max(up - 0.6, 0.0) / (0.5 + 2.4 * bank)) * smoothstep(-0.3, 1.1, up) * 0.39 * (1.0 + clamp((eye.y - 6.0) * 0.06, 0.0, 0.8)) * smoothstep(7.0, 16.0, t);
          // Behind the killer it is thicker and taller than he is, so he stands dark before it.
          vec3 toHunter = p - hunter.xyz - way * 2.8;
          thick += hunter.w * exp(-dot(toHunter.xz, toHunter.xz) / 7.0 - max(toHunter.y - 0.8, 0.0) * 0.9) * smoothstep(0.1, 0.5, puff) * 0.42 * smoothstep(4.0, 7.0, t);
          vec3 s = (toShade * vec4(p, 1.0)).xyz;
          vec2 edgeward = abs(s.xy - 0.5);
          float inside = smoothstep(-0.5, -0.38, -max(edgeward.x, edgeward.y));
          float sun = inside > 0.0 && s.z < 1.0 ? inside * texture(shade, vec3(s.xy, s.z - 0.002)) : 0.0;
          float left = exp(-veil);
          veil += thick * dt;
          beam += left * dt * sun * exp(-max(up, 0.0) / 9.0) * (0.35 + 1.3 * puff) * exp(-t * 0.03);
        }
        float past = exp(-veil);
        float toward = max(dot(way, vec3(${MOON_WAY.toArray().map((v) => v.toFixed(4)).join(', ')})), 0.0);
        vec3 light = mistOf(mist, way) * 1.9 * (1.0 - past);
        light += warm * (0.36 + 1.6 * (1.0 - past));
        light += moon * beam * (0.0002 + 0.0014 * pow(toward, 4.0));

        // Rays that fan out from the moon past trunks and leaves.
        if (moonAt.z > 0.0 && toward > 0.55) {
          vec2 d = (moonAt.xy - uv0) / 10.0;
          float clear = 0.0;
          vec2 at = uv0 + d * speck;
          for (int i = 0; i < 10; i++) {
            if (at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) clear += step(0.99999, texture2D(depth, at).x);
            at += d;
          }
          light += moon * clear / 10.0 * pow(toward, 9.0) * 0.045 * moonAt.z;
        }
        gl_FragColor = vec4(light, past * open);
      }`);
    this.down = pass({ from: { value: null }, px: { value: new THREE.Vector2() }, over: { value: 0 } }, `
      uniform sampler2D from; uniform vec2 px; uniform float over;
      vec3 get(vec2 o) { vec3 c = min(texture2D(from, uv0 + o * px).rgb, vec3(3.0)); if (!(c.r + c.g + c.b >= 0.0)) c = vec3(0.0); float m = max(c.r, max(c.g, c.b)); return over > 0.0 ? c * max(m - over, 0.0) / (m + 0.35) : c; }
      void main() { gl_FragColor = vec4(get(vec2(0.0)) * 0.5 + (get(vec2(1.0, 1.0)) + get(vec2(-1.0, 1.0)) + get(vec2(1.0, -1.0)) + get(vec2(-1.0, -1.0))) * 0.125, 1.0); }`);
    this.up = pass({ from: { value: null }, px: { value: new THREE.Vector2() } }, `
      uniform sampler2D from; uniform vec2 px;
      void main() {
        // Four looks between pixels weigh them 1, 2, 1 each way, as nine looks at them would.
        vec2 h = px * 0.5;
        vec3 c = (texture2D(from, uv0 + h).rgb + texture2D(from, uv0 - h).rgb + texture2D(from, uv0 + vec2(h.x, -h.y)).rgb + texture2D(from, uv0 + vec2(-h.x, h.y)).rgb) * 0.25;
        gl_FragColor = vec4(c * 0.85, 1.0);
      }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.last = pass({
      picture: { value: this.scene.texture }, air: { value: this.air.texture }, bloom: { value: this.blooms[0].texture }, depth: { value: depth },
      px: { value: new THREE.Vector2() }, exposure: { value: 1 }, dread: { value: 0 }, red: { value: 0 }, ghost: { value: 0 }, time: { value: 0 }, clip: { value: new THREE.Vector2() }, fine: { value: 1 }, part: { value: new THREE.Vector4(1, 1, 0, 0) },
    }, `
      uniform sampler2D picture; uniform sampler2D air; uniform sampler2D bloom; uniform highp sampler2D depth;
      uniform vec2 px; uniform vec2 clip; uniform float exposure; uniform float dread; uniform float red; uniform float ghost; uniform float time; uniform float fine; uniform vec4 part;
      ${GRADE}
      float away(vec2 uv) { float d = texture2D(depth, uv).x; return clip.x * clip.y / (clip.y - d * (clip.y - clip.x)); }
      void main() {
        vec3 c = min(texture2D(picture, uv0).rgb, vec3(60.0));
        // One broken pixel must not spread.
        if (!(c.r + c.g + c.b >= 0.0)) c = vec3(0.0);
        // The air was drawn smaller. Blend it back without bleeding over edges.
        float z = away(uv0);
        vec2 o1 = vec2(1.15, 1.15) * px, o2 = vec2(1.15, -1.15) * px;
        vec4 off = abs(vec4(away(uv0 + o1), away(uv0 - o1), away(uv0 + o2), away(uv0 - o2)) - z) / z;
        vec4 sum;
        if (max(max(off.x, off.y), max(off.z, off.w)) < 0.05) {
          // Inside one thing, which is nearly everywhere: four looks between the pixels see all nine.
          vec2 a = 0.62 * px, b = vec2(a.x, -a.y);
          sum = (texture2D(air, uv0 + a) + texture2D(air, uv0 - a) + texture2D(air, uv0 + b) + texture2D(air, uv0 - b)) * 0.25;
        } else {
          vec4 w = 1.0 / (0.04 + off);
          sum = texture2D(air, uv0) * 25.0 + texture2D(air, uv0 + o1) * w.x + texture2D(air, uv0 - o1) * w.y + texture2D(air, uv0 + o2) * w.z + texture2D(air, uv0 - o2) * w.w;
          float all = 25.0 + dot(w, vec4(1.0));
          if (fine > 0.5) for (int i = 0; i < 4; i++) {
            vec2 at = uv0 + vec2(i == 0 ? 1.15 : i == 1 ? -1.15 : 0.0, i == 2 ? 1.15 : i == 3 ? -1.15 : 0.0) * px;
            float k = 1.0 / (0.04 + abs(away(at) - z) / z);
            sum += texture2D(air, at) * k;
            all += k;
          }
          sum /= all;
        }
        // Lamplight gets into corners: near by, what it falls on keeps most of its light, or skin gets dark woven patches.
        float lit = smoothstep(0.06, 0.3, max(c.r, max(c.g, c.b))) * smoothstep(12.0, 7.0, z);
        c = c * mix(sum.a, 1.0, 0.75 * lit) + sum.rgb + texture2D(bloom, uv0).rgb * 0.32;
        vec2 o = uv0 * part.xy + part.zw - 0.5;
        float rim = dot(o, o) * 2.0;
        // It is close: the edges close in, in time with your heart.
        float beat = pow(0.5 + 0.5 * sin(time * 8.5), 6.0);
        c *= 1.0 - smoothstep(0.12, 1.0, rim) * (0.32 + dread * (0.42 + 0.14 * beat));
        // The red night takes the green out of the leaves, but does not make them and the grass much darker.
        float leaf = clamp((c.g - max(c.r, c.b)) / (c.g + 1e-4) * 3.0, 0.0, 1.0) * red;
        c = mix(c, vec3(c.g * 1.22, c.g * 0.71, c.g * 0.58), leaf * 0.6);
        float grey = dot(c, vec3(0.3, 0.59, 0.11));
        c = mix(c, vec3(grey) * vec3(1.06, 0.98, 0.98), dread * 0.3 * smoothstep(0.0, 0.6, rim));
        c = grade(c * exposure);
        // Shadows lean to indigo and never quite reach black.
        c += vec3(0.0011, 0.0013, 0.0026) * (1.0 - c);
        c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        // The dead see little colour. As a filter on the page this took longer than everything else in the frame.
        c = min(mix(c, vec3(dot(c, vec3(0.213, 0.715, 0.072))), 0.65 * ghost) * (1.0 + 0.08 * ghost), 1.0);
        gl_FragColor = vec4(c + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0, 1.0);
      }`);
  }

  resize(w: number, h: number): void {
    this.scene.setSize(w, h);
    // Smoke may ask for the depth before the first picture of this size. The card would then keep it as large as it was, for good, and show nothing any more.
    // So it goes with every new size. Three.js forgets to throw it away when the size changes twice before a picture.
    const depth = this.scene.depthTexture!;
    if (depth.image.width !== w || depth.image.height !== h) {
      depth.dispose();
      Object.assign(depth.image, { width: w, height: h });
    }
    this.air.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    this.blooms.forEach((b, i) => b.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }

  /** The shape of the ground, for mist to lie on. */
  build(): void {
    const u = this.airPass.uniforms;
    this.bed?.dispose();
    const bed = mistBed(HEIGHTS, GRID);
    // The real ground first, then the ground as the mist knows it.
    const map = new THREE.DataTexture(Uint16Array.from({ length: GRID * GRID * 2 }, (_, i) => THREE.DataUtils.toHalfFloat((i % 2 ? bed : HEIGHTS)[i >> 1])), GRID, GRID, THREE.RGFormat, THREE.HalfFloatType);
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    this.bed = map;
    u.edge.value = EDGE;
  }
  private bed: THREE.Texture | null = null;

  protected run(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null, wipe = true): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(to);
    this.renderer.autoClear = wipe;
    this.renderer.render(this.stage, this.camera);
    this.renderer.autoClear = true;
  }

  protected get all(): THREE.ShaderMaterial[] { return [this.airPass, this.down, this.up, this.last]; }
  /** The one that draws to the screen. */
  protected get end(): THREE.ShaderMaterial { return this.last; }

  /** Get every pass ready ahead of time, so the first frame does not wait. */
  async compile(): Promise<void> {
    const jobs = this.all.map((m) => {
      this.quad.material = m;
      this.renderer.setRenderTarget(m === this.end ? null : this.air);
      return this.renderer.compileAsync(this.stage, this.camera);
    });
    this.renderer.setRenderTarget(null);
    await Promise.all(jobs);
  }

  /** What the air has to know of this picture. False while the moon has no shadow yet. */
  protected look(camera: THREE.PerspectiveCamera, light: THREE.DirectionalLight, glows: Glow[], o: Air): boolean {
    const u = this.airPass.uniforms;
    const map = light.shadow.map?.depthTexture;
    if (!map) return false;
    const [first, across, over] = this.corners;
    const e = camera.projectionMatrixInverse;
    // Rays one metre deep, so they can simply be multiplied by depth.
    const deep = (x: number, y: number, to: THREE.Vector3) => {
      to.set(x, y, 0.5).applyMatrix4(e);
      to.divideScalar(-to.z);
      return to.applyQuaternion(camera.quaternion);
    };
    deep(-1, -1, first);
    deep(1, -1, across).sub(first);
    deep(-1, 1, over).sub(first);
    camera.getWorldPosition(u.eye.value);
    u.clip.value.set(camera.near, camera.far);
    u.size.value.set(this.air.width, this.air.height);
    u.spread.value = 0.5 / Math.tan((camera.fov * Math.PI) / 360);
    u.bed.value = o.camp ? null : this.bed;
    u.time.value = o.time;
    u.fine.value = o.fine ? 1 : 0;
    u.mist.value.copy(o.mist);
    u.moon.value.copy(light.color);
    u.hunter.value.copy(o.hunter);
    (u.walls.value as THREE.Vector4[]).forEach((v, i) => { const w = o.walls?.[i]; if (w) v.set(w.normal.x, w.normal.y, w.normal.z, -w.normal.dot(w.at)); else v.set(0, 0, 0, 0); });
    u.shade.value = map;
    u.toShade.value.copy(light.shadow.matrix);
    const ahead = camera.getWorldDirection(u.ahead.value).dot(MOON_WAY);
    const at = u.moonAt.value as THREE.Vector3;
    at.copy(u.eye.value).addScaledVector(MOON_WAY, 100).project(camera);
    at.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5, Math.min(1, Math.max(0, (ahead - 0.3) * 3)));
    for (let i = 0; i < GLOWS; i++) {
      const g = glows[i];
      if (g) {
        this.spots[i].set(g.x, g.y, g.z, g.power);
        this.tints[i].set(g.color.r, g.color.g, g.color.b, g.tight ?? 0.6);
      } else this.spots[i].w = 0;
    }
    return true;
  }

  draw(camera: THREE.PerspectiveCamera, light: THREE.DirectionalLight, glows: Glow[], o: Air): void {
    if (!this.look(camera, light, glows, o)) return;
    const u = this.airPass.uniforms;
    this.run(this.airPass, this.air);

    const d = this.down.uniforms;
    let from: THREE.WebGLRenderTarget = this.scene;
    for (const to of this.blooms) {
      d.from.value = from.texture;
      d.px.value.set(1 / from.width, 1 / from.height);
      d.over.value = from === this.scene ? 0.42 : 0;
      this.run(this.down, to);
      from = to;
    }
    for (let i = this.blooms.length - 2; i >= 0; i--) {
      const small = this.blooms[i + 1];
      this.up.uniforms.from.value = small.texture;
      this.up.uniforms.px.value.set(1 / small.width, 1 / small.height);
      this.run(this.up, this.blooms[i], false);
    }
    const l = this.last.uniforms;
    l.px.value.set(1 / this.air.width, 1 / this.air.height);
    l.clip.value.copy(u.clip.value);
    l.exposure.value = this.renderer.toneMappingExposure;
    l.dread.value = o.dread;
    l.red.value = o.red;
    l.ghost.value = o.ghost ?? 0;
    l.fine.value = u.fine.value;
    l.time.value = o.time;
    // The window may be a cutting of a larger picture, whose edges are the dark ones.
    if (o.part) l.part.value.copy(o.part);
    else l.part.value.set(1, 1, 0, 0);
    this.run(this.last, null);
  }
}
