/**
 * Draws the clues of sim/clues.ts: the light that stands over each boat part, and the dent where one was taken. Two draws in
 * all, moved by the graphics card.
 *
 * Only in the first match on this device marks on the ground lead there as well. After that people look for the light, ask
 * the totem, read the map and talk.
 *
 * What people should learn in it: a glint runs along the marks towards the part, from one to the next, and they get bigger and closer. Amber drops are fuel,
 * blue sparks the battery, pale cuts the propeller. Dull means gone.
 */
import * as THREE from 'three';
import { ON_GROUND, type PartKind, type World } from '../sim/game';
import { BOAT, LOCKS, dist, floorAt, landHeight, type Vec2 } from '../sim/island';
import { inHouse } from '../sim/vaulthouse';
import { deckAt } from './bridges';
import { clues, nestOf, seek, type MarkKind, type Nest } from '../sim/clues';
import type { Glow } from './post';
import type { Mark } from '../sim/clues';

const KIND: Record<MarkKind, number> = { 'fuel can': 0, battery: 1, propeller: 2, feet: 3 };
export const GLOWING = { 'fuel can': new THREE.Color('#ff9a2c'), battery: new THREE.Color('#58c8ff'), propeller: new THREE.Color('#dfe6c8') };
const HOME = new THREE.Color('#cfe4ff');
/** How high the sign over a part reaches: over the bushes, so that it is seen from the next clearing. */
const TALL = 9;
const WISPS = 16;

/** The mill has a chain in its floor to follow: there the marks end at the door, or they look like a part of the riddle. */
export const drawn = (nest: Nest): Mark[] => clues(nest).filter((m) => m.kind === 'feet' || !LOCKS.some((l) => l.kind === 'plates' && inHouse(l, m)));

export interface Lit extends Vec2 {
  y: number;
  item: number;
  kind: PartKind;
  /** Where it lies the marks do not know yet. */
  strayed: boolean;
}
/**
 * Where a light stands: over every part that lies about. Marks need a while to learn that one was dropped, and take no
 * notice when it lies a few steps from its old place. Its light must not: that is when somebody asks where it went.
 */
export const litParts = ({ nests, items }: Pick<World, 'nests' | 'items'>): Lit[] => nests.flatMap((n, k) => {
  if (nests.some((o, j) => j > k && o.item === n.item)) return [];
  const i = items[n.item];
  const lies = !!i && i.holder === ON_GROUND && i.lost <= 0;
  // In the air, or rolling: it has no place yet.
  const strayed = lies && i.hot <= 0 && (n.went !== undefined || dist(i, n) > 1.5);
  if (!strayed && n.went !== undefined) return [];
  const { x, y, z } = strayed ? i : n;
  return [{ x, y, z, item: n.item, kind: n.kind, strayed }];
});

const quad = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};
const layer = (uniforms: Record<string, THREE.IUniform>, vertexShader: string, fragmentShader: string, order: number) => {
  const mesh = new THREE.Mesh(quad(), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms, vertexShader,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    fragmentShader: fragmentShader.replace(/}\s*$/, '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'),
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.visible = false;
  return mesh;
};
const COLOURS = `
  vec3 colour(float kind) { return kind < 0.5 ? vec3(1.0, 0.5, 0.09) : kind < 1.5 ? vec3(0.2, 0.62, 1.0) : vec3(0.72, 0.78, 0.6); }`;

/** Metres from one glint to the next, and how many it runs in a second. */
const [APART, PACE] = ['30.0', '11.0'];
/** How far behind the head of a glint a mark lies, as a share of `APART`. */
const WAVE = `fract((time * ${PACE} + look.z) / ${APART})`;
/** Dark ahead of it, bright at the head, and a tail behind: the other way round it seems to run backwards. */
export const GLINT = 'smoothstep(0.0, 0.015, wave) * pow(1.0 - smoothstep(0.02, 0.4, wave), 1.5)';

/** From each mark to the one the glint runs to next, and from the last to the part itself. */
export function steps(marks: Mark[], nest: Nest): { x: number; y: number; z: number }[] {
  const trail = marks.filter((m) => m.kind !== 'feet');
  return marks.map((m) => {
    if (m.kind === 'feet') return { x: 0, y: 0, z: 0 };
    // Where two ways meet, the glint goes on along the other one.
    const on = trail.filter((o) => o.left < m.left - 0.3);
    const own = on.filter((o) => o.way === m.way);
    const to = [own, on].map((all) => all.reduce<Mark | undefined>((a, b) => (a && dist(a, m) <= dist(b, m) ? a : b), undefined)).find((o) => o && dist(o, m) < 14) ?? nest;
    return { x: to.x - m.x, y: to.y - m.y, z: to.z - m.z };
  });
}

export class Clues {
  readonly root = new THREE.Group();
  private uniforms = { time: { value: 0 } };
  /** Flat on the ground: x, y, z, size; then which way, kind, metres left, chance; then slope; then when it went dull. */
  private ground = layer(this.uniforms, `
    attribute vec4 spot, look;
    attribute vec3 lean;
    uniform float time;
    varying vec2 at;
    varying float kind, seed, live, lit, near;
    void main() {
      at = position.xy;
      kind = look.y;
      seed = look.w;
      // A glint runs along the marks, towards the part.
      float wave = ${WAVE};
      lit = ${GLINT};
      live = lean.z < 0.0 ? 1.0 : 1.0 - smoothstep(0.0, 2.5, time - lean.z);
      float c = cos(look.x), s = sin(look.x);
      vec2 p = vec2(at.x * c + at.y * s, -at.x * s + at.y * c) * spot.w;
      vec4 v = viewMatrix * vec4(spot.x + p.x, spot.y + dot(p, lean.xy) + 0.03, spot.z + p.y, 1.0);
      near = exp(-pow(length(v.xyz) * 0.028, 2.0));
      gl_Position = near < 0.02 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * v;
      gl_Position.z -= 0.0012 * gl_Position.w;
    }`, `
    varying vec2 at;
    varying float kind, seed, live, lit, near;
    ${COLOURS}
    // A cut from a to b, thick in the middle.
    float cut(vec2 p, vec2 a, vec2 b, float w) {
      vec2 ab = b - a;
      float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
      return length(p - a - ab * t) - w * sin(3.1416 * clamp(t, 0.05, 0.95));
    }
    void main() {
      float a = 0.0, shine = 0.0;
      vec3 dark = vec3(0.006, 0.004, 0.003);
      if (kind < 0.5) {
        // A fat drop with its tail behind it, and small ones thrown ahead.
        vec2 p = at + vec2(0.0, -0.1);
        float w = 0.44 * smoothstep(-0.95, -0.05, p.y);
        float d = min(p.y > 0.0 ? length(p) - 0.44 : abs(p.x) - w, 9.0);
        if (p.y < -0.95) d = 1.0;
        d = min(d, length(at - vec2(0.24 * (seed - 0.5) * 2.0, 0.78)) - 0.1);
        d = min(d, length(at - vec2(0.42 * (0.5 - seed), 0.9)) - 0.06);
        a = smoothstep(0.03, -0.03, d) * 0.8;
        // Spilt fuel is brown and lets the ground through. Black looks like a hole.
        dark = vec3(0.034, 0.015, 0.004) * (1.0 + smoothstep(0.0, -0.4, d));
        // Wet: a bright edge on one side and a curl of light on top.
        shine = smoothstep(0.09, 0.0, abs(d + 0.06)) * (0.35 + 0.65 * smoothstep(-0.2, 0.6, at.y + at.x * 0.4)) + smoothstep(0.1, 0.02, abs(length(p - vec2(-0.12, 0.1)) - 0.16)) * step(0.0, p.y - p.x - 0.1) * 0.7;
      } else if (kind < 1.5) {
        // A scorched star with a branching line of sparks through it.
        float r = length(at), t = atan(at.x, at.y);
        float star = 0.4 + 0.2 * sin(t * 5.0 + seed * 20.0) + 0.16 * sin(t * 11.0 + seed * 50.0);
        a = smoothstep(star + 0.12, star - 0.22, r) * 0.88;
        float zig = 0.16 * (abs(fract(at.y * 1.9 + seed) * 2.0 - 1.0) * 2.0 - 1.0);
        float limb = abs(at.x - zig) - 0.035 * (1.0 - abs(at.y));
        float twig = cut(at, vec2(zig, 0.1), vec2(0.55 * (seed > 0.5 ? 1.0 : -1.0), 0.55), 0.03);
        shine = smoothstep(0.1, 0.0, min(limb, twig)) * step(abs(at.y), 0.92);
      } else if (kind < 2.5) {
        // Three blades went through here: curved cuts side by side, with fresh pale earth in them.
        float bow = 0.22 * at.y * at.y;
        float d = 9.0;
        for (float i = -1.0; i < 1.5; i++) d = min(d, cut(at + vec2(bow, 0.0), vec2(i * 0.42, -0.62 + abs(i) * 0.12), vec2(i * 0.42, 0.72 - abs(i) * 0.2), 0.115));
        a = smoothstep(0.1, 0.02, d) * 0.85;
        shine = smoothstep(0.03, -0.04, d);
      } else if (kind < 3.5) {
        // A flip-flop: sole, and the strap's three holes.
        vec2 p = vec2(at.x, at.y);
        float w = 0.3 + 0.1 * p.y - 0.12 * smoothstep(0.35, 0.0, abs(p.y + 0.15));
        a = smoothstep(0.05, -0.05, max(abs(p.x) - w, abs(p.y) - 0.88)) * smoothstep(1.02, 0.9, length(p * vec2(0.9, 1.0))) * 0.72;
        shine = smoothstep(0.08, 0.0, abs(max(abs(p.x) - w, abs(p.y) - 0.86))) * 0.16;
      } else {
        // The bed it lay in: a dent with a raised rim.
        float r = length(at) + 0.05 * sin(atan(at.x, at.y) * 5.0 + seed * 9.0);
        r += 0.05 * sin(at.x * 13.0 + seed * 7.0) * sin(at.y * 11.0);
        a = smoothstep(0.98, 0.2, r) * 0.5;
        dark = vec3(0.02, 0.013, 0.007);
        // Any brighter and the rim is a line drawn on the sand.
        shine = smoothstep(0.3, 0.0, abs(r - 0.85)) * 0.008;
      }
      bool plain = kind > 2.5;
      vec3 c = plain ? vec3(0.62, 0.56, 0.42) : colour(kind);
      float glow = plain ? 0.7 : mix(0.05, (kind < 0.5 ? 0.95 : 0.6) + 2.4 * lit, live);
      a *= plain ? 1.0 : mix(0.6, 1.0, live);
      gl_FragColor = vec4(dark * a + c * shine * glow, a) * near;
    }`, 2);

  /** In the air: x, y, z, size; then kind, sort (0 glint over a mark, 1 sign over a part), metres left, chance; then when it went dull. */
  private air = layer(this.uniforms, `
    attribute vec4 spot, look;
    attribute float ends;
    attribute vec3 onward;
    uniform float time;
    varying vec2 at;
    varying float kind, sort, glow;
    void main() {
      at = position.xy;
      kind = look.x;
      sort = look.y;
      float s = look.w * 40.0;
      float live = ends < 0.0 ? 1.0 : 1.0 - smoothstep(0.0, 1.5, time - ends);
      vec3 p = spot.xyz;
      float size = spot.w;
      vec2 stretch = vec2(1.0);
      float turn = 0.0;
      if (sort < 0.5) {
        // The head of the glint: a light that leaves this mark, runs to the next one and is handed on there.
        float on = ${WAVE} * ${APART} / max(0.5, length(onward.xz));
        float runs = step(on, 1.0);
        glow = mix(0.1, 1.5, runs);
        if (kind > 0.5 && kind < 1.5) glow *= mix(0.5 + step(0.45, fract(sin(floor(time * 13.0) + s) * 43.7)), 1.0, runs);
        p += onward * on * runs;
        size *= 1.0 + 0.8 * runs;
        p.y += 0.12 + 0.1 * sin(time * 1.4 + s) * (1.0 - runs);
      } else {
        float t = fract(time * (kind < 0.5 ? 0.11 : kind < 1.5 ? 0.2 : 0.13) + look.w);
        float fade = smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.55, t);
        if (kind < 0.5) {
          // Fumes: slow warm puffs that rise and widen.
          p += vec3(sin(s + t * 5.0) * (0.15 + t * 0.6), t * ${TALL.toFixed(1)}, cos(s * 1.7 + t * 4.0) * (0.15 + t * 0.6));
          size *= 0.55 + t * 1.5;
          glow = 0.3 * fade;
        } else if (kind < 1.5) {
          // Sparks: jump up, and now and then the whole thing crackles.
          float storm = step(0.72, fract(sin(floor(time * 1.3) * 12.9) * 43.7)) * step(0.4, fract(time * 11.0));
          p += vec3(sin(s) * t * 1.3, t * ${TALL.toFixed(1)} * (0.5 + 0.5 * fract(s)), cos(s * 1.3) * t * 1.3);
          stretch = vec2(0.4, 1.5);
          size *= 0.62;
          glow = fade * (0.55 + 1.6 * storm) * (0.4 + step(0.4, fract(sin(floor(time * 17.0) + s) * 91.7)));
        } else {
          // A lazy whirl of torn leaves.
          float w = time * 1.6 + s + t * 5.0;
          float r = 0.35 + t * 1.2;
          p += vec3(sin(w) * r, 0.2 + t * ${TALL.toFixed(1)}, cos(w) * r);
          turn = time * 3.0 + s;
          stretch = vec2(1.0, 0.25 + 0.75 * abs(sin(time * 4.0 + s)));
          size *= 0.62;
          glow = 0.75 * fade;
        }
      }
      vec4 v = viewMatrix * vec4(p, 1.0);
      float away = -v.z;
      // From up high you look over the mist.
      float clear = clamp((cameraPosition.y - 7.0) / 6.0, 0.0, 1.0);
      glow *= live * exp(-pow(max(0.0, away) * (sort > 0.5 ? mix(0.0145, 0.008, clear) : 0.04), 2.0));
      // Air between you and it takes its light. Give some back, so it still shows against the far dark.
      if (sort > 0.5) glow *= 1.0 + away * 0.045;
      // Close by you see the part itself, and its sign would hang before your eyes as big discs.
      if (sort > 0.5) glow *= smoothstep(1.6, 6.0, away);
      size = max(size, away * (sort > 0.5 ? 0.0075 : 0.002));
      vec2 q = position.xy * stretch;
      v.xy += vec2(q.x * cos(turn) - q.y * sin(turn), q.x * sin(turn) + q.y * cos(turn)) * size;
      gl_Position = glow < 0.004 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * v;
    }`, `
    varying vec2 at;
    varying float kind, sort, glow;
    ${COLOURS}
    void main() {
      float r = length(at);
      if (sort > 0.5 && kind > 1.5) {
        // A leaf, torn off.
        float leaf = smoothstep(0.05, -0.08, abs(at.x) - 0.42 * (1.0 - at.y * at.y));
        gl_FragColor = vec4(colour(kind) * leaf * glow * 0.8, leaf * min(1.0, glow));
      } else {
        float soft = pow(max(0.0, 1.0 - r), sort > 0.5 && kind < 0.5 ? 1.6 : 2.4);
        float core = sort > 0.5 && kind < 0.5 ? 0.0 : smoothstep(0.26, 0.05, r);
        gl_FragColor = vec4((colour(kind) * soft + vec3(1.0) * core * 0.7) * glow, 0.0);
      }
    }`, 3);

  private nests: Nest[] = [];
  private lit: Lit[] = [];
  private key = '';
  /** When each nest was first seen empty, or -1 for one that was empty from the start of the picture. */
  private ended = new Map<string, number>();

  constructor() {
    this.root.add(this.ground, this.air);
  }

  /** `trail`: marks on the ground lead to the parts. */
  update(world: World, time: number, trail = false): void {
    this.uniforms.time.value = time;
    // One that rocks on the water keeps its light where it is.
    this.lit = litParts(world).map((l) => this.lit.find((o) => o.item === l.item && o.strayed && l.strayed && dist(o, l) < 0.7 && Math.abs(o.y - l.y) < 0.7) ?? l);
    const key = `${world.map}/${trail}/${world.nests.map((n) => `${n.item},${n.x},${n.z},${n.went ?? ''}`).join('/')}/${this.lit.map((l) => (l.strayed ? `${l.item},${l.x},${l.y},${l.z}` : '')).join()}`;
    if (key === this.key) {
      // It lies somewhere new and will soon have a trail. Worked out bit by bit while it lies there, so that no picture waits for it.
      if (trail) this.lit.some((l) => {
        const next = l.strayed && nestOf(world, l.item);
        return next && !seek(next);
      });
      return;
    }
    // Not done yet: the old trail stands a few pictures longer. When a match begins there is none, and nobody plays yet.
    if (trail && this.key.split('/')[0] === String(world.map) && !world.nests.every((n) => n.bare || seek(n))) return;
    if (this.key.split('/')[0] !== String(world.map)) this.ended.clear();
    this.key = key;
    this.nests = world.nests;
    this.build(time, trail);
  }

  private build(time: number, trail: boolean): void {
    const [spot, look, lean, high, about, ends, onward]: number[][] = [[], [], [], [], [], [], []];
    const slope = (p: Vec2 & { y: number }) => (Math.abs(p.y - landHeight(p.x, p.z)) < 0.3
      ? [(landHeight(p.x + 0.4, p.z) - landHeight(p.x - 0.4, p.z)) / 0.8, (landHeight(p.x, p.z + 0.4) - landHeight(p.x, p.z - 0.4)) / 0.8] : [0, 0]);
    for (const nest of this.nests) {
      const id = `${nest.item},${nest.x},${nest.z}`;
      if (nest.went === undefined) this.ended.delete(id);
      else if (!this.ended.has(id)) this.ended.set(id, time);
      const end = this.ended.get(id) ?? -1;
      const seed = Math.abs(Math.sin(nest.x * 12.9 + nest.z * 78.2)) % 1;
      const bed = { x: nest.x, z: nest.z, y: floorAt(nest.x, nest.z, nest.y + 0.3, 0.2).y };
      spot.push(bed.x, bed.y, bed.z, 1);
      look.push(0, 4, 0, seed);
      lean.push(...slope(bed), end);
      const marks = trail && !nest.bare ? drawn(nest) : [];
      const next = steps(marks, nest);
      marks.forEach((m, i) => {
        const chance = Math.abs(Math.sin(m.x * 3.7 + m.z * 9.1 + i)) % 1;
        const feet = m.kind === 'feet';
        spot.push(m.x, deckAt(m.x, m.z, m.y), m.z, feet ? 0.27 : 0.46 * m.size);
        look.push(m.yaw, KIND[m.kind], m.left, chance);
        lean.push(...slope(m), end);
        if (feet) return;
        // Signs over the parts stand in the same list, and go nowhere.
        while (onward.length < (high.length / 4) * 3) onward.push(0);
        high.push(m.x, m.y + 0.18, m.z, 0.11 + 0.05 * m.size);
        about.push(KIND[m.kind], 0, m.left, chance);
        ends.push(end);
        onward.push(next[i].x, next[i].y, next[i].z);
      });
      // Its light goes out slowly where it was taken away.
      if (nest.went !== undefined && !this.lit.some((l) => l.item === nest.item)) this.wisps(bed, nest, end, high, about, ends);
    }
    for (const l of this.lit) this.wisps({ ...l, y: l.strayed ? l.y : floorAt(l.x, l.z, l.y + 0.3, 0.2).y }, l, -1, high, about, ends);
    while (onward.length < (high.length / 4) * 3) onward.push(0);
    const fill = (mesh: THREE.Mesh, lists: [string, number[], number][]) => {
      const g = quad();
      for (const [name, list, wide] of lists) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list), wide));
      g.instanceCount = lists[0][1].length / lists[0][2];
      mesh.geometry.dispose();
      mesh.geometry = g;
      mesh.visible = g.instanceCount > 0;
    };
    fill(this.ground, [['spot', spot, 4], ['look', look, 4], ['lean', lean, 3]]);
    fill(this.air, [['spot', high, 4], ['look', about, 4], ['ends', ends, 1], ['onward', onward, 3]]);
  }

  private wisps(at: Vec2 & { y: number }, of: { item: number; kind: PartKind }, end: number, high: number[], about: number[], ends: number[]): void {
    for (let i = 0; i < WISPS; i++) {
      high.push(at.x, at.y + 0.5, at.z, 0.3);
      about.push(KIND[of.kind], 1, 0, (i + ((of.item * 0.37) % 1)) / WISPS);
      ends.push(end);
    }
  }

  /** For pictures. */
  shown() {
    return this.nests.flatMap((n) => clues(n));
  }

  /** Light the nearest signs leave in the mist, so they show over bushes and between trees. */
  glows(cam: { x: number; y: number; z: number }, time: number): Glow[] {
    const high = Math.min(1, Math.max(0, (cam.y - 7) / 6));
    const far = 75 + high * 31;
    // The boat's lamp turns slowly, and shows through the mist from anywhere, out at sea too. It is how you find home.
    const turn = Math.max(0, Math.sin(time * 1.25)) ** 3;
    const home: Glow = { x: BOAT.x, y: 5, z: BOAT.z, color: HOME, tight: 0.07, power: 0.05 * (0.3 + turn) * Math.min(1, Math.max(0, (dist(BOAT, cam) - 14) / 30)) };
    const parts = this.lit.filter((n) => dist(n, cam) < far).sort((a, b) => dist(a, cam) - dist(b, cam)).slice(0, 2).map((n) => {
      const d = dist(n, cam);
      const beat = n.kind === 'battery' ? (Math.sin(time * 1.9) + Math.sin(time * 5.3) > 1 ? 1.6 : 0.35) * (0.7 + 0.3 * Math.sin(time * 41)) : n.kind === 'propeller' ? 0.75 + 0.25 * Math.sin(time * 1.1) : 0.8 + 0.2 * Math.sin(time * 0.6);
      return { x: n.x, y: n.y + 2.4, z: n.z, color: GLOWING[n.kind], tight: 0.35, power: 0.012 * beat * Math.min(1, (far - d) / 14) * Math.min(1, d / 6) };
    });
    return [home, ...parts];
  }
}
