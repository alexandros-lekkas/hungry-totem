/** The smallest living things, and the marks animals leave: two draws in all, both moved by the graphics card. */
import { RUNS } from '../sim/move';
import * as THREE from 'three';
import { landHeight } from '../sim/island';

/** Two halves with a hinge down the middle. */
const wings = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 4, 0, 4, 5, 1, 2, 3, 1, 3, 4]);
  return g;
};
const quad = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};
const flying = (g: THREE.InstancedBufferGeometry, uniforms: Record<string, THREE.IUniform>, vertexShader: string, fragmentShader: string) => {
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms, vertexShader,
    fragmentShader: fragmentShader.replace(/}\s*$/, '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'),
  }));
  mesh.frustumCulled = false;
  return mesh;
};

export const MOTE = { firefly: 0, eyes: 1, moth: 2 } as const;

/** Fireflies, moths, and eyes in the undergrowth. */
export class Motes {
  /** How many moths follow lanterns that people carry. */
  static readonly LOOSE = 40;
  private uniforms = { time: { value: 0 }, you: { value: new THREE.Vector3() }, mood: { value: new THREE.Vector2() } };
  private spots: number[] = [];
  private kinds: number[] = [];
  readonly mesh = flying(wings(), this.uniforms, `
    attribute vec4 spot;
    attribute vec3 kind;
    // Only for those who follow somebody: where they head, longer the wider they beat their wings.
    attribute vec3 way;
    uniform float time;
    uniform vec3 you;
    // How fast you run, and how much the island holds its breath.
    uniform vec2 mood;
    varying vec2 at;
    varying float sort, glow, seed, cold;
    // Round a lamp that stands still: uneven, in and out, now and then right up to it.
    vec3 round_(float t, float s) {
      float w = (seed < 0.5 ? 1.0 : -1.0) * (t * (1.5 + seed * 0.8) + 0.7 * sin(t * 0.9 + s)) + s;
      float r = 0.36 + 0.12 * sin(t * 1.1 + s) + 0.05 * sin(t * 2.7 + s * 2.0);
      r = mix(r, 0.18, smoothstep(0.86, 0.98, sin(t * (0.9 + seed * 0.4) + s * 1.7)));
      return vec3(sin(w) * r, 0.05 + 0.16 * sin(t * 1.15 + s * 1.3) + 0.04 * sin(t * 3.3 + s), cos(w) * r);
    }
    void main() {
      at = position.xy;
      sort = kind.x;
      seed = kind.z;
      float beat = 1.0;
      vec3 head = vec3(1.0, 0.0, 0.0);
      vec3 p = spot.xyz;
      float s = seed * 40.0, size;
      if (sort < 0.5) {
        // Wandering loops, each at its own pace.
        p += vec3(sin(time * 0.31 + s) + 0.5 * sin(time * 0.83 + s * 1.7), 0.45 * sin(time * 0.47 + s * 2.3) + 0.12 * sin(time * 2.1 + s), cos(time * 0.27 + s * 1.3) + 0.5 * cos(time * 0.71 + s)) * 0.75;
        // They part around you, and close again behind.
        vec2 off = p.xz - you.xz;
        float d = max(length(off), 0.05);
        float part = 1.0 - smoothstep(0.0, 3.2 + 2.2 * mood.x, d);
        // Not off / d: whoever walks right through one would see it jump to the other side.
        p.xz += off / (d + 0.7) * part * (2.6 + 1.6 * mood.x);
        p.y += part * (0.35 * sin(s) + mood.x * 0.9);
        // Lit in slow pulses, that run through a swarm like a wave.
        float pulse = fract(time * (0.16 + 0.05 * seed) + seed * 0.5 + spot.x * 0.03);
        glow = smoothstep(0.0, 0.12, pulse) * (1.0 - smoothstep(0.3, 0.72, pulse)) + 0.07;
        // Out, one after another.
        glow *= 1.0 - smoothstep(seed * 0.6, seed * 0.6 + 0.35, mood.y * (1.0 - smoothstep(10.5, 12.0, d)));
        size = 0.13 * spot.w;
      } else if (sort < 1.5) {
        glow = kind.y;
        // Open for a while, then shut, and a blink now and again.
        glow *= step(-0.35, sin(time * 0.17 + s)) * step(0.035, abs(fract(time * (0.3 + 0.15 * seed) + seed * 7.0) - 0.5));
        // They duck as they shut.
        p.y -= (1.0 - kind.y) * 0.35;
        size = 0.2 * spot.w;
      } else {
        size = 0.036 * spot.w;
        float reach = length(way);
        if (reach > 0.01) {
          head = way / reach;
          beat = reach;
          glow = kind.y;
        } else {
          vec3 there = round_(time, s);
          head = normalize(round_(time + 0.04, s) - there + vec3(0.0, 1e-4, 0.0));
          p += there;
          glow = 1.0 / (1.0 + 5.0 * dot(there, there));
          // In the hush they are gone from there.
          size *= 1.0 - mood.y * (1.0 - smoothstep(10.5, 12.0, length(spot.xz - you.xz)));
        }
      }
      vec4 v = viewMatrix * vec4(p, 1.0);
      float away = -v.z;
      glow *= exp(-pow(max(0.0, away) * 0.03, 1.6));
      // Who flies off to show the way is brighter, and pale as the moon: never the gold of the marks on the ground.
      cold = sort > 1.5 ? clamp(kind.y - 1.0, 0.0, 1.0) : 0.0;
      // Nothing swells up right before your eyes.
      if (sort < 0.5) glow *= smoothstep(0.5, 1.6, away);
      else if (sort > 1.5) size *= smoothstep(0.25, 0.5, away);
      // Never smaller than a spark on the screen.
      if (sort < 1.5) size = max(size, away * (sort > 0.5 ? 0.017 : 0.0028));
      else if (size > 0.0) size = max(size, min(1.0, spot.w * 1.5) * away * 0.0024);
      if (sort > 1.5) {
        // Two real wings, hinged at the body, that beat in the world and not on the screen. Tipped a little towards you, or from the side there would be only a line.
        vec3 eye = normalize(cameraPosition - p);
        vec3 side = cross(vec3(0.0, 1.0, 0.0), head);
        side = length(side) < 0.2 ? normalize(cross(eye, head)) : normalize(side);
        vec3 back = normalize(mix(cross(head, side), eye, 0.35));
        side = normalize(cross(back, head));
        // Some beats wide, some shallow, folded when it sits.
        float wide = 0.55 + 0.45 * sin(time * 1.9 + s);
        // At phone frame rates a full fold between samples looked like a disappearing moth.
        float lift = mix(1.25, 0.3 + (0.4 + 0.38 * wide) * sin(time * (32.0 + 6.0 * seed) + s), smoothstep(0.15, 0.6, beat));
        vec3 o = side * at.x * cos(lift) + back * abs(at.x) * sin(lift) + head * at.y;
        v = viewMatrix * vec4(p + o * size, 1.0);
      } else {
        float turn = sort > 0.5 ? (seed - 0.5) * 0.3 : 0.0;
        v.xy += mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy * size;
      }
      gl_Position = glow < 0.004 || size <= 0.0 || away > 48.0 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * v;
    }`, `
    varying vec2 at;
    varying float sort, glow, seed, cold;
    void main() {
      if (sort < 0.5) {
        float d = length(at);
        float core = smoothstep(0.2, 0.08, d);
        float halo = pow(max(0.0, 1.0 - d), 2.6) * 0.5;
        gl_FragColor = vec4((vec3(0.86, 0.95, 0.4) * core + vec3(0.42, 0.62, 0.12) * halo) * glow, 0.0);
      } else if (sort < 1.5) {
        // Two almonds, tipped a little towards each other.
        vec2 p = vec2(abs(at.x) - 0.5, at.y * 1.35);
        p = mat2(0.95, -0.3, 0.3, 0.95) * p;
        float lid = clamp(glow * 3.0, 0.0, 1.0);
        float eye = smoothstep(1.0, 0.72, length(p / vec2(0.34, 0.27 * lid + 0.001)));
        float slit = smoothstep(0.03, 0.08, abs(p.x));
        vec3 c = seed < 0.6 ? vec3(0.72, 0.36, 0.05) : vec3(0.3, 0.5, 0.08);
        float halo = pow(max(0.0, 1.0 - length(p) * 1.5), 3.0) * 0.2;
        gl_FragColor = vec4(c * (eye * (0.25 + 0.75 * slit) + halo) * glow * 0.85, eye * glow);
      } else {
        // A fore wing and a hind wing on each side, rounded, and a thick furry body.
        vec2 p = vec2(abs(at.x), at.y);
        vec2 f = mat2(0.88, 0.47, -0.47, 0.88) * (p - vec2(0.48, 0.3));
        vec2 h = mat2(0.8, -0.6, 0.6, 0.8) * (p - vec2(0.36, -0.3));
        float fore = length(f / vec2(0.54, 0.3)), hind = length(h / vec2(0.4, 0.28));
        float edge = min(fore, hind);
        float soft = clamp(fwidth(edge), 0.05, 0.5);
        float wing = 1.0 - smoothstep(1.0 - soft, 1.0 + soft * 0.3, edge);
        float body = 1.0 - smoothstep(0.7, 1.05, length(vec2(at.x, at.y - 0.08) / vec2(0.13, 0.5)));
        float a = max(wing * 0.92, body);
        // Thin enough for the flame to shine through, darker towards the rim.
        vec3 c = mix(vec3(0.72, 0.4, 0.15), vec3(0.34, 0.16, 0.06), smoothstep(0.4, 0.95, edge));
        c = mix(c, vec3(0.52, 0.64, 0.8) * (0.55 + 0.6 * c.r), cold);
        c = mix(c, mix(vec3(0.16, 0.08, 0.035), vec3(0.3, 0.38, 0.5), cold), body);
        gl_FragColor = vec4(c * a * (0.35 + 0.65 * glow), a) * smoothstep(0.02, 0.1, glow);
      }
    }`);

  clear(): void {
    this.spots = [];
    this.kinds = [];
  }

  add(kind: number, x: number, y: number, z: number, size: number, seed: number): void {
    this.spots.push(x, y, z, size);
    this.kinds.push(kind, 1, seed);
  }

  done(): void {
    for (let i = 0; i < Motes.LOOSE; i++) this.add(MOTE.moth, 0, -99, 0, 0, 0);
    const g = wings();
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(this.spots), 4));
    g.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(this.kinds), 3));
    g.setAttribute('way', new THREE.InstancedBufferAttribute(new Float32Array(this.kinds.length), 3));
    g.instanceCount = this.kinds.length / 3;
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.shy.clear();
    this.eyes = [];
    for (let i = 0; i < this.kinds.length; i += 3) if (this.kinds[i] === MOTE.eyes) this.eyes.push(i / 3);
  }

  loose(slot: number, x: number, y: number, z: number, size: number, seed: number, lit: number, hx: number, hy: number, hz: number): void {
    const { spot, kind, way } = this.mesh.geometry.attributes as Record<string, THREE.InstancedBufferAttribute>;
    const i = spot.count - Motes.LOOSE + slot;
    if (y < -90 && spot.getY(i) < -90) return;
    spot.setXYZW(i, x, y, z, size);
    kind.setY(i, lit);
    kind.setZ(i, seed);
    way.setXYZ(i, hx, hy, hz);
    spot.needsUpdate = kind.needsUpdate = way.needsUpdate = true;
  }

  private eyes: number[] = [];
  /** Eyes that saw you come too close, and how long they stay shut. */
  private shy = new Map<number, number>();

  update(time: number, dt: number, you: { x: number; y: number; z: number; speed: number; lamp: boolean }, eye: THREE.Vector3, dread: number): void {
    this.uniforms.time.value = time;
    this.uniforms.you.value.set(you.x, you.y, you.z);
    const { mood } = this.uniforms;
    const hurry = you.speed > RUNS ? 1 : 0;
    mood.value.set(mood.value.x + (hurry - mood.value.x) * (1 - Math.exp(-(hurry ? 5 : 1.2) * dt)), dread);
    // They let you come close if you walk in the dark. A light or a run gives you away.
    const near = you.speed > RUNS ? 13 : you.lamp ? 9.5 : 6.5;
    const { spot, kind } = this.mesh.geometry.attributes as Record<string, THREE.InstancedBufferAttribute>;
    if (!spot) return;
    for (const i of this.eyes) {
      const d = Math.min(Math.hypot(spot.getX(i) - you.x, spot.getZ(i) - you.z), Math.hypot(spot.getX(i) - eye.x, spot.getZ(i) - eye.z));
      if (d > 50) continue;
      if (d < near || (dread > 0.4 && d < 12)) this.shy.set(i, 14);
      const rest = this.shy.get(i) ?? 0;
      if (rest > 0) this.shy.set(i, d < near + 3 ? rest : rest - dt);
      const want = rest > 0 ? 0 : 1;
      const now = kind.getY(i);
      if (now === want) continue;
      // Shut at once, opened slowly.
      kind.setY(i, want ? Math.min(1, now + dt * 1.5) : Math.max(0, now - dt * 9));
      kind.needsUpdate = true;
    }
  }
}

export const MARK = { shade: 0, fish: 1, ripple: 2, sand: 3, crumbs: 4 } as const;

/** Flat on the ground or the water: shadows, rings, and fish just under the surface. */
export class Marks {
  private static readonly MOST = 48;
  private uniforms = { time: { value: 0 } };
  private spot = new THREE.InstancedBufferAttribute(new Float32Array(Marks.MOST * 4), 4);
  private look = new THREE.InstancedBufferAttribute(new Float32Array(Marks.MOST * 4), 4);
  private lean = new THREE.InstancedBufferAttribute(new Float32Array(Marks.MOST * 2), 2);
  private rings: { x: number; y: number; z: number; size: number; at: number; kind: number }[] = [];
  private n = 0;
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const g = quad();
    g.setAttribute('spot', this.spot.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('look', this.look.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('lean', this.lean.setUsage(THREE.DynamicDrawUsage));
    this.mesh = flying(g, this.uniforms, `
      attribute vec4 spot, look;
      attribute vec2 lean;
      varying vec2 at;
      varying vec3 what;
      void main() {
        at = position.xy;
        what = look.yzw;
        float c = cos(look.x), s = sin(look.x);
        vec2 p = vec2(at.x * c + at.y * s, -at.x * s + at.y * c) * spot.w;
        vec4 v = viewMatrix * vec4(spot.x + p.x, spot.y + dot(p, lean) + 0.015, spot.z + p.y, 1.0);
        // Lumps of sand in the air stand up and face you.
        if (look.y > 3.5) v = viewMatrix * vec4(spot.xyz, 1.0) + vec4(at.x * spot.w, (at.y + 0.72) * spot.w, 0.0, 0.0);
        what.y *= exp(-pow(length(v.xyz) * 0.03, 2.0));
        gl_Position = projectionMatrix * v;
        // A touch nearer, so it never sinks into the ground.
        gl_Position.z -= 0.0006 * gl_Position.w;
      }`, `
      uniform float time;
      varying vec2 at;
      varying vec3 what;
      void main() {
        float a = 0.0;
        vec3 c = vec3(0.0);
        if (what.x < 0.5) a = pow(max(0.0, 1.0 - length(at)), 1.3) * 1.25;
        else if (what.x < 1.5) {
          // A fish from above, bending as it swims.
          float t = at.y * 1.4;
          float bend = sin(time * 5.0 + what.z * 2.0 + t * 2.6) * 0.13 * (0.75 - t);
          float x = abs(at.x - bend);
          // Fat in front, thin behind, and nothing at all past its nose.
          float u = (t + 0.45) / 1.35;
          float body = u > 0.0 && u < 1.0 ? 0.62 * pow(u, 0.85) * sqrt(1.0 - u) * 1.25 : -1.0;
          float tail = 0.07 + 0.42 * smoothstep(-0.4, -0.88, t);
          // Forked.
          if (t < -0.68 && x < (-0.68 - t) * 1.1) tail = -1.0;
          if (t < -0.95 || t > 0.0) tail = -1.0;
          a = smoothstep(0.05, -0.06, x - max(body, tail)) * 0.8;
          // Dark, with the moon on its back.
          c = mix(vec3(0.003, 0.009, 0.013), vec3(0.075, 0.125, 0.14), smoothstep(0.34, 0.06, x) * smoothstep(-1.0, 0.2, t) * 0.5);
          // An eye on each side.
          c = mix(c, vec3(0.2, 0.19, 0.13), smoothstep(0.075, 0.045, length(vec2(x - 0.2, t - 0.58))));
        } else if (what.x < 2.5) {
          float d = length(at);
          float ring = exp(-pow((d - 0.25 - what.z * 0.7) * 22.0, 2.0)) + 0.5 * exp(-pow((d - what.z * 0.6) * 24.0, 2.0));
          a = ring * (1.0 - what.z) * 0.33;
          c = vec3(0.13, 0.18, 0.25);
        } else if (what.x > 3.5) {
          // Eight lumps on their way up and down again.
          float t = what.z * 2.7;
          for (int i = 0; i < 8; i++) {
            float k = float(i), q = fract(k * 0.618 + 0.1), w = fract(k * 0.73 + 0.2);
            vec2 p = vec2((q * 2.0 - 1.0) * (0.25 + 0.75 * t), -0.72 + (0.7 + 2.0 * w) * t - 2.5 * t * t);
            float b = smoothstep(0.02, -0.03, length((at - p) * vec2(1.0, 1.35)) - (0.05 + 0.13 * fract(k * 0.41)) * (1.0 - 0.5 * t));
            a = max(a, b * smoothstep(1.0, 0.75, t) * step(-0.74, at.y));
          }
          c = vec3(0.052, 0.045, 0.038);
        } else {
          // Sand thrown up in a ring, dark in the middle.
          float d = length(at) + 0.045 * sin(atan(at.y, at.x) * 5.0 + 1.0) * length(at);
          float heap = smoothstep(0.95, 0.7, d) * smoothstep(0.42, 0.7, d);
          a = max(heap * 0.2, smoothstep(0.62, 0.25, d) * 0.62);
          c = vec3(0.1, 0.075, 0.05) * heap;
        }
        a *= what.y;
        gl_FragColor = vec4(c * a, a);
      }`) as unknown as typeof this.mesh;
    this.mesh.renderOrder = 2;
  }

  begin(): void {
    this.n = 0;
  }

  add(kind: number, x: number, y: number, z: number, size: number, yaw: number, strength: number, sloped = false, extra = 0): void {
    if (this.n >= Marks.MOST) return;
    const i = this.n++;
    this.spot.setXYZW(i, x, y, z, size);
    this.look.setXYZW(i, yaw, kind, strength, extra);
    if (sloped) this.lean.setXY(i, (landHeight(x + 0.3, z) - landHeight(x - 0.3, z)) / 0.6, (landHeight(x, z + 0.3) - landHeight(x, z - 0.3)) / 0.6);
    else this.lean.setXY(i, 0, 0);
  }

  ripple(x: number, z: number, size: number, time: number, y = 0, kind: number = MARK.ripple): void {
    this.rings.push({ x, y, z, size, at: time, kind });
  }

  end(time: number, camera: THREE.Camera): void {
    this.uniforms.time.value = time;
    this.rings = this.rings.filter((r) => time - r.at < 1.5 && time >= r.at);
    for (const r of this.rings) {
      const t = (time - r.at) / 1.5;
      if (Math.hypot(r.x - camera.position.x, r.z - camera.position.z) < 45) this.add(r.kind, r.x, r.y + 0.05, r.z, r.size, 0, 1, false, t);
    }
    this.mesh.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.spot.needsUpdate = this.look.needsUpdate = this.lean.needsUpdate = true;
  }
}
