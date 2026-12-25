/**
 * What the killer hears while he stands still, as something that happens to the night itself. Each step kicks up a
 * breath of moonlit mist and leaves two prints that show the way. It is laid over the finished picture, but reads how deep that
 * is, so it lies on the ground, goes round trunks and shows only faintly through what stands before it. What is
 * outside the picture is mist that creeps in low at that side. One family of colour, moonlight; only what bangs is warm.
 */
import * as THREE from 'three';
import { clamp, landHeight } from '../sim/island';

export const enum Kind { step, voice, bang }

const MOST = 40;
/** Seconds: a print, and the mist of a step nearby. Far off it hangs a little longer. */
const PRINT = 0.65;

const VERTEX = /* glsl */ `
attribute vec3 at;
attribute vec4 looks; // kind, age, how far (0 to 1), light
attribute vec4 how;   // size, running, foot (its sign) and how long it lives, seed
attribute vec4 lie;   // the way they go, and the slope they walk on. Outside the picture: how high, which side
varying vec3 vp;
varying vec4 l;
varying vec4 h;
varying vec3 src;
varying vec3 up;
varying vec3 even;
varying vec3 fwd;
varying float side;
void main() {
  l = looks;
  h = how;
  side = lie.y * step(9.0, abs(lie.y));
  src = (viewMatrix * vec4(at, 1.0)).xyz;
  even = normalize((viewMatrix * vec4(-lie.z, 1.0, -lie.w, 0.0)).xyz);
  up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  fwd = (viewMatrix * vec4(lie.x, 0.0, lie.y, 0.0)).xyz;
  if (side != 0.0) {
    vp = vec3(position.x * 0.5 + 0.5, position.y, 0.0);
    gl_Position = vec4(sign(side) * (1.0 - vp.x * 0.36), lie.x + position.y * 0.48, -0.999, 1.0);
    return;
  }
  vec4 v = vec4(src, 1.0);
  v.xy += (position.xy * (l.x > 1.5 ? 4.0 : 1.9) + up.xy * (l.x > 1.5 ? 1.4 : l.x > 0.5 ? 1.4 : 0.6)) * how.x;
  // Turned to the eye, and a little nearer to it on the same line, so that the ground at their feet does not hide it.
  v.xyz *= max(0.05, 1.0 - 1.4 * how.x / max(-v.z, 1.0));
  vp = v.xyz;
  gl_Position = projectionMatrix * v;
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
uniform vec2 clip;
uniform vec2 size;
uniform float part;
#ifdef DEEP
uniform highp sampler2D depth;
#endif
varying vec3 vp;
varying vec4 l;
varying vec4 h;
varying vec3 src;
varying vec3 up;
varying vec3 even;
varying vec3 fwd;
varying float side;
// In whole numbers, as in dust.ts: with fractions neighbouring squares disagreed about their shared corner, and the mist fell into blocks.
float hash(vec2 p) { uvec2 k = uvec2(ivec2(p)); uint n = (k.x * 1597334677u) ^ (k.y * 3812015801u); n = (n ^ (n >> 16)) * 2654435769u; return float(n >> 16) / 65535.0; }
float puff(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
const mat2 TURN = mat2(1.6, 1.2, -1.2, 1.6);
float cloud(vec2 p) {
  float a = puff(p);
  p = TURN * p + 7.1 + 0.9 * a;
  return a * 0.62 + 0.38 * puff(p);
}
/** One print, long the way they go. */
float print(vec2 f, float soft) {
  float sole = length((f - vec2(0.0, 0.1)) / vec2(0.115, 0.2)), heel = length((f + vec2(0.0, 0.2)) / vec2(0.095, 0.12));
  return 1.0 - smoothstep(1.0 - soft * 0.5, 1.0 + soft, min(sole, heel));
}
void main() {
  float age = l.y, far = l.z, run = h.y, s = h.x, a = 0.0;
  float bang = step(1.5, l.x), voice = step(0.5, l.x) - bang;
  vec3 tint = mix(vec3(0.6, 0.76, 1.0), vec3(1.0, 0.82, 0.62), bang);
  float hush = pow(1.0 - age, 1.3) * min(1.0, age * 14.0);
  if (side != 0.0) {
    // From the side: low mist that creeps in, never a light.
    vec2 p = vec2(vp.x * 3.2 - age * 1.8, vp.y * 2.8) + h.w;
    float n = 0.55 + 0.45 * sin(p.x + 1.7 * sin(p.y * 1.1 + h.w)) * cos(p.y - 0.9 * sin(p.x * 1.3));
    float x = vp.x / (0.55 + 0.45 * sqrt(age));
    a = exp(-x * x * 3.0) * exp(-vp.y * vp.y * 5.0) * smoothstep(1.0, 0.55, vp.x) * smoothstep(1.0, 0.6, abs(vp.y)) * smoothstep(0.22, 0.85, n);
    a *= min(1.0, age * 6.0) * pow(1.0 - age, 1.3);
    // The heart of a step, as in the picture: cold, bright, flat on the ground, there and gone with each.
    vec2 b = vec2(vp.x * 1.25 - 0.1, vp.y + 0.12);
    a += (0.5 * exp(-dot(b * vec2(2.6, 3.4), b * vec2(2.6, 3.4))) + 0.8 * exp(-dot(b * vec2(3.0, 11.0), b * vec2(3.0, 11.0)))) * min(1.0, age * 14.0) * pow(1.0 - age, 4.0) * 1.3;
    // The edge is darker than the middle, so it may be brighter, and colder: several at once must not turn white.
    gl_FragColor = vec4(mix(vec3(0.53, 0.7, 1.0), tint, bang) * (1.0 - exp(-a * l.w * 1.3)) * 0.62 * part, 1.0);
    return;
  }
  float mine = -src.z;
  // Where this line of sight meets the ground they walk on, and where it passes them.
  float t = dot(src, even) / dot(vp, even);
  vec3 g = vp * t, e = g - src;
  bool ground = t > 0.0 && -g.z < clip.y;
  vec3 q = (vp * (src.z / vp.z) - src) / s;
  float seen = 1.0, lies = 1.0, high = dot(q, up);
  #ifdef DEEP
  float d = texture2D(depth, gl_FragCoord.xy / size).x;
  float z = clip.x * clip.y / (clip.y - d * (clip.y - clip.x));
  seen = smoothstep(mine - 1.2, mine - 0.2, z);
  lies = smoothstep(-0.9, -0.15, z + g.z);
  #endif
  float foot = 0.0;
  if (ground && l.x < 0.5) {
    // This foot and the one before it: which way they go shows at once. Larger from afar, or nobody sees them.
    float k = 1.0 / (0.6 + 0.85 * s), soft = 0.5 + far * 0.8;
    vec3 across = normalize(cross(even, fwd));
    vec2 f = vec2(dot(e, across), dot(e, fwd)) * k;
    float f0 = sign(h.z) * 0.15;
    foot = print(f - vec2(f0, 0.0), soft) + 0.6 * print(f - vec2(-f0, -0.52 - 0.25 * run), soft);
    // The ground around them takes a little of the light.
    foot = foot * 0.8 + 0.24 * exp(-dot(f, f) * 1.6);
    foot *= pow(max(0.0, 1.0 - age * abs(h.z) / ${PRINT}), 0.7) * mix(0.18, 1.0, lies);
  }
  float grow = (0.3 + (0.5 + 0.2 * run) * sqrt(age)) * (1.0 + 1.1 * bang);
  vec2 c = vec2(q.x + fwd.x * (0.1 + 0.45 * age) * step(l.x, 0.5), high - 0.2 - voice * 1.4 - bang * 0.25 - 0.45 * age * (1.0 - voice));
  // What bangs rolls out along the ground.
  c *= vec2(1.0 - 0.45 * bang, 1.15 + 0.35 * bang);
  float thick = exp(-dot(c, c) / (grow * grow)) * hush * smoothstep(-0.32, 0.25, high);
  if (thick < 0.012 && foot < 0.004) discard;
  #ifdef FAINT
  float n = 0.5;
  #else
  float n = cloud(q.xy * (2.2 - 0.9 * bang) + vec2(h.w, -age * 0.9));
  #endif
  a = thick * smoothstep(0.15, 0.75, n + 0.4 * (1.0 - age)) * mix(0.5, 1.0, seen) * (0.95 + 0.25 * run - 0.3 * bang);
  a += foot;
  // Two that fall together never burn out to white.
  a = 1.0 - exp(-a * l.w * 1.35);
  gl_FragColor = vec4(tint * a * 0.85 * part, 1.0);
}`;

interface Echo { kind: Kind; x: number; y: number; z: number; from: number; life: number; run: number; light: number; foot: number; seed: number; wx: number; wz: number; sx: number; sz: number }

export class Echoes {
  readonly mesh = new THREE.Group();
  private geo = new THREE.InstancedBufferGeometry();
  private at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private looks = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private how = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private lie = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private same = { clip: { value: new THREE.Vector2() }, size: { value: new THREE.Vector2() } };
  private all: Echo[] = [];
  private n = 0;
  private v = new THREE.Vector3();

  /** `depth`: how deep the finished picture is. Without it (phones, low) the screen's own depth is asked, and what it hides is drawn once more, faintly. */
  constructor(depth?: THREE.Texture | null) {
    const { geo } = this;
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, a] of [['at', this.at], ['looks', this.looks], ['how', this.how], ['lie', this.lie]] as const) geo.setAttribute(name, a.setUsage(THREE.DynamicDrawUsage));
    for (const part of depth ? [1] : [0.68, 0.32]) {
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: { ...this.same, part: { value: part }, ...(depth && { depth: { value: depth } }) }, defines: depth ? { DEEP: 1 } : part < 0.5 ? { FAINT: 1 } : {},
        vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthTest: !depth && part > 0.5, depthWrite: false, toneMapped: false,
      }));
      mesh.frustumCulled = false;
      mesh.renderOrder = 9;
      mesh.onBeforeRender = (renderer) => void renderer.getDrawingBufferSize(this.same.size.value);
      this.mesh.add(mesh);
    }
    this.mesh.visible = false;
  }

  clear(): void {
    this.all = [];
    this.n = 0;
    this.mesh.visible = false;
  }

  /** One noise. `near` is 1 beside him and 0 as far as he can hear. `way`: where they are going. */
  add(kind: Kind, o: { x: number; y: number; z: number }, time: number, near: number, run = 0, foot = 1, way = { x: 0, z: 1 }): void {
    if (this.all.length >= MOST) this.all.shift();
    const l = Math.hypot(way.x, way.z) || 1;
    this.all.push({ kind, x: o.x, y: o.y, z: o.z, from: time, life: kind === Kind.step ? PRINT + (1 - near) * 0.35 : 1.3, run, foot, light: 0.55 + 0.2 * near, seed: Math.random() * 60, wx: way.x / l, wz: way.z / l,
      sx: clamp(landHeight(o.x + 0.8, o.z) - landHeight(o.x - 0.8, o.z), -1.6, 1.6) / 1.6, sz: clamp(landHeight(o.x, o.z + 0.8) - landHeight(o.x, o.z - 0.8), -1.6, 1.6) / 1.6 });
  }

  /** Starts a picture, seen from here. */
  begin(time: number): void {
    this.n = 0;
    this.all = this.all.filter((e) => time - e.from < e.life);
  }

  end(time: number, cam: THREE.PerspectiveCamera, level: number): void {
    for (const e of this.all) this.put(e, cam, (time - e.from) / e.life, e.light * level);
    this.same.clip.value.set(cam.near, cam.far);
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of [this.at, this.looks, this.how, this.lie]) a.needsUpdate = true;
  }

  private put(e: Echo, cam: THREE.PerspectiveCamera, age: number, light: number): void {
    if (light < 0.01 || this.n >= MOST) return;
    const { v, n } = this;
    v.set(e.x, e.y, e.z).applyMatrix4(cam.matrixWorldInverse);
    const d = v.length();
    const high = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom;
    const wide = high * cam.aspect * 0.97;
    // Not in the picture: mist comes in low at that side, only which way to turn.
    const aside = v.z > -0.5 || Math.abs(v.x) > -v.z * wide;
    if (aside && e.kind === Kind.voice) return;
    this.at.setXYZ(n, e.x, e.y + 0.03, e.z);
    this.looks.setXYZW(n, e.kind, age, clamp((d - 7) / 38, 0, 1), aside ? light * 0.9 : light);
    this.how.setXYZW(n, 1 + d * 0.04, e.run, e.foot * e.life, e.seed);
    if (aside) this.lie.setXYZW(n, -0.42, v.x < 0 ? -9 : 9, 0, 0);
    else this.lie.setXYZW(n, e.wx, e.wz, e.sx, e.sz);
    this.n++;
  }
}
