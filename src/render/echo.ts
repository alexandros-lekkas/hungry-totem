/**
 * What the killer hears, drawn over the picture. Where a foot falls, somebody's soft shape stands for a moment and fades
 * into the mist, with a ripple on the ground: a trail to read, no live picture. Near is sharp, far is wide and blurred.
 * A voice is arcs beside the head. What is outside the picture is only a ripple at that edge. One draw call.
 */
import * as THREE from 'three';
import { clamp } from '../sim/island';

export const enum Kind { body, step, voice }

const MOST = 40;
/** Half the width of a square, in lengths of the shape's own scale. */
const REACH = 4.2;

const VERTEX = /* glsl */ `
attribute vec3 at;
attribute vec4 looks; // kind, age, blur, light
attribute vec3 how;   // size, run, swing of the legs
varying vec2 p;
varying vec4 l;
varying vec3 h;
void main() {
  float half_ = looks.x < 0.5 ? 1.5 : ${REACH.toFixed(1)};
  p = position.xy * half_ + vec2(0.0, looks.x < 0.5 ? 0.9 : looks.x > 1.5 ? 1.2 : 0.0);
  l = looks;
  h = how;
  vec4 v = viewMatrix * vec4(at, 1.0);
  v.xy += p * how.x;
  gl_Position = projectionMatrix * v;
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 p;
varying vec4 l;
varying vec3 h;
float limb(vec2 q, vec2 a, vec2 b, float r) {
  vec2 d = b - a;
  return length(q - a - d * clamp(dot(q - a, d) / dot(d, d), 0.0, 1.0)) - r;
}
float leg(vec2 q, float s, float run) {
  vec2 hip = vec2(0.0, 0.92), foot = vec2(s * (0.3 + 0.2 * run), 0.07 + run * 0.3 * max(0.0, -s));
  vec2 knee = (hip + foot) * 0.5 + vec2(0.05 + 0.12 * run * abs(s), 0.05);
  return min(limb(q, hip, knee, 0.1), limb(q, knee, foot, 0.075));
}
void main() {
  float age = l.y, blur = l.z, a = 0.0;
  vec3 warm = vec3(0.86, 0.56, 0.32);
  vec3 tint = warm;
  if (l.x < 0.5) {
    // Somebody: h.z swings from one foot to the other, its sign of travel is in l.y.
    vec2 q = vec2(p.x * (age < 0.0 ? -1.0 : 1.0), p.y);
    float run = h.y, lean = 0.05 + run * 0.2;
    vec2 neck = vec2(lean, 1.42);
    float d = length(q - vec2(lean * 1.3, 1.66)) - 0.17;
    d = min(d, limb(q, vec2(0.0, 0.95), neck, 0.17));
    d = min(d, min(leg(q, h.z, run), leg(q, -h.z, run)));
    vec2 hand = vec2(lean + h.z * (0.24 + 0.14 * run), 0.98 + run * 0.16);
    d = min(d, min(limb(q, neck, hand, 0.06), limb(q, neck, vec2(2.0 * lean - hand.x, hand.y), 0.06)));
    float body = 1.0 - smoothstep(-blur, blur + 0.01, d);
    float halo = exp(-max(d, 0.0) * (7.0 - 12.0 * blur));
    a = body * 0.95 + halo * 0.22 * smoothstep(1.5, 0.9, length(p - vec2(0.0, 0.9)));
    tint = mix(warm, vec3(0.86, 0.68, 0.5), body);
  } else if (l.x < 1.5) {
    float r = length(vec2(p.x, p.y / 0.34));
    float far = 0.3 + age * (h.y > 0.5 ? 3.5 : 2.2), w = 0.1 + blur * 1.6;
    float b = (r - far) / w, c = (r - far * 0.55) / w;
    a = (exp(-b * b) + 0.45 * exp(-c * c)) * pow(1.0 - age, 1.4) * smoothstep(${REACH.toFixed(1)}, 3.2, r);
  } else {
    vec2 q = p - vec2(0.0, 1.62);
    float r = length(q), side = smoothstep(0.72, 0.9, abs(q.x) / (r + 0.001)), w = 0.06 + blur * 0.6;
    for (int i = 0; i < 3; i++) {
      float t = age * 1.5 - float(i) * 0.2, b = (r - 0.35 - t * 1.7) / w;
      if (t > 0.0 && t < 1.0) a += exp(-b * b) * (1.0 - t) * min(1.0, t * 6.0);
    }
    a *= side;
  }
  gl_FragColor = vec4(tint * a * l.w, 1.0);
}`;

interface Echo { kind: Kind; x: number; y: number; z: number; from: number; life: number; run: number; light: number; foot: number; way: number }

export class Echoes {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private looks = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private how = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private all: Echo[] = [];
  private n = 0;
  private v = new THREE.Vector3();

  constructor() {
    const { geo } = this;
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, a] of [['at', this.at], ['looks', this.looks], ['how', this.how]] as const) geo.setAttribute(name, a.setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 9;
  }

  clear(): void {
    this.all = [];
    this.n = 0;
    this.mesh.visible = false;
  }

  /** One noise. `near` is 1 beside him and 0 as far as he can hear. A body has a foot in front, 1 or -1, and a side it walks to. */
  add(kind: Kind, o: { x: number; y: number; z: number }, time: number, near: number, run = 0, foot = 0, way = 1): void {
    if (this.all.length >= MOST) this.all.shift();
    const life = kind === Kind.body ? 0.65 : (kind === Kind.step ? 0.6 : 1.1) + (1 - near) * 0.4;
    this.all.push({ kind, x: o.x, y: o.y, z: o.z, from: time, life, run, foot, way: way < 0 ? -1 : 1, light: kind === Kind.body ? 0.2 + 0.36 * near : 0.08 + 0.3 * near });
  }

  /** Starts a picture, seen from here. */
  begin(time: number): void {
    this.n = 0;
    this.all = this.all.filter((e) => time - e.from < e.life);
  }

  end(time: number, cam: THREE.PerspectiveCamera, level: number): void {
    for (const e of this.all) {
      const age = (time - e.from) / e.life;
      if (e.kind === Kind.body) this.put(e.kind, e, cam, e.way, e.light * level * Math.min(1, age * 10) * (1 - age) ** 1.3, e.run, e.foot);
      else this.put(e.kind, e, cam, age, e.light * level, e.run, 0);
    }
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of [this.at, this.looks, this.how]) a.needsUpdate = true;
  }

  private put(kind: Kind, o: { x: number; y: number; z: number }, cam: THREE.PerspectiveCamera, age: number, light: number, run: number, swing: number): void {
    if (light < 0.01 || this.n >= MOST) return;
    const { v } = this;
    v.set(o.x, o.y, o.z).applyMatrix4(cam.matrixWorldInverse);
    const d = v.length();
    // Not in the picture: it waits at that edge.
    const high = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom;
    const wide = high * cam.aspect * 0.9;
    const aside = v.z > -0.5 || Math.abs(v.x) > -v.z * wide;
    // Nobody's shape there, only which way to turn.
    if (aside && kind !== Kind.step) return;
    if (aside) {
      const depth = d / Math.hypot(1, wide);
      const y = clamp(v.y / Math.max(d, 1), -high * 0.55, high * 0.45);
      v.set((v.x < 0 ? -1 : 1) * wide * depth, y * depth, -depth);
    }
    v.applyMatrix4(cam.matrixWorld);
    this.at.setXYZ(this.n, v.x, v.y, v.z);
    // A little clearer there than its distance says.
    const blur = clamp((d - 7) / 38, 0, 1) * (aside ? 0.09 : 0.2) + 0.015;
    this.looks.setXYZW(this.n, kind, age, blur, aside ? Math.min(1, light * 1.5) : light);
    this.how.setXYZ(this.n, 1 + d * 0.045, run, swing);
    this.n++;
  }
}
