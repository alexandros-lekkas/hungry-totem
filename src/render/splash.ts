/** Going into water: the crown of a jump, kicks while wading, strokes, drips afterwards, and drops on your own eyes. Watches the match, changes nothing. */
import * as THREE from 'three';
import type { Player } from '../sim/game';
import { STREAMS, landHeight } from '../sim/island';
import { Pose } from '../sim/move';
import { Shape, look, type Look, type Particles } from './particles';
import { swell } from './sea';
import { PLAIN } from './surface';

const DROP = look(Shape.drop, '#a9cfe2', { alpha: 0.92, life: [0.5, 0.8], size: [0.016, 0.036], gravity: 13, drag: 0.25, stretch: 0.1, lit: 0.75 });
const BLOB = { ...DROP, size: [0.036, 0.066] as const, stretch: 0.05 };
/** A strip of the thin wall round whatever goes in. All strips of a wall live equally long. */
const SHEET = look(Shape.sheet, '#b9d8e6', { life: [0.5, 0.5], size: [1, 1], lit: 0.8 });
/** Lies on the water and breaks up into lumps. `stretch` of 1 lifts it clear of the waves. */
const FOAM = look(Shape.foam, '#b4cfdd', { alpha: 0.5, life: [0.9, 1.5], size: [0.36, 0.6], grow: 1.9, lit: 0.7, stretch: 1 });
const RING = look(Shape.ring, '#c4e2ee', { alpha: 0.3, life: [0.7, 0.95], size: [0.14, 0.18], grow: 4.5, lit: 0.5, stretch: 1, spin: 1 });
const PRINT = look(Shape.foam, '#0b0d12', { alpha: 0.42, life: [5, 7], size: [0.13, 0.15], grow: 1.1, lit: 0.3, stretch: 1 });
const DARK = { ...FOAM } as Look & { gravity: number };
const RIDE = { ...RING } as Look & { gravity: number };

const TAU = Math.PI * 2;
const MANY = PLAIN ? 0.45 : 1;
const CALM = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (from: number, to: number) => from + Math.random() * (to - from);
/** Where in a stroke each hand goes in. Swimmers, your own arms and the sound share `person.cycle`. */
export const HANDS_IN = [0.3, 0.8] as const;

interface Soak {
  y: number;
  /** Fastest fall since the last footing. */
  fell: number;
  dry: boolean;
  steps: number;
  cycle: number;
  wake: number;
  /** Seconds of dripping left. */
  wet: number;
  drip: number;
  /** Seconds since the plunge. */
  under: number;
}

export class Splash {
  /** Over your own view. */
  readonly lens = new Lens();
  /** How far your eyes go down with you, in metres. */
  dip = 0;
  private soaks: Soak[] = [];
  private streams: Float32Array = new Float32Array(0);
  private budget = 0;
  private time = 0;
  private plunge = 9;
  private deep = 0;

  constructor(private dots: Particles) {}

  begin(players: readonly Player[]): void {
    this.soaks = players.map((p) => ({ y: p.y, fell: 0, dry: true, steps: 0, cycle: 0, wake: 0, wet: 0, drip: 0, under: 9 }));
    this.streams = new Float32Array(STREAMS.flat().flatMap((q) => [q.x, q.z, q.y - 0.07, q.w / 2 + 0.3]));
    this.plunge = 9;
    this.dip = 0;
    this.lens.clear();
  }

  /** Once a frame, before anybody. */
  tick(dt: number, time: number, camera: THREE.Camera): void {
    this.time = time;
    this.budget = Math.min(170 * MANY, this.budget + dt * 150 * MANY);
    this.plunge += dt;
    const { x, y, z } = camera.position;
    // Your eyes stay just above the water, or a wave would cut through the picture. The lens shows the water closing over you.
    const t = this.plunge;
    const high = t < 0.6 ? y + this.dip - this.level(x, z) : 0;
    this.dip = t > 0 && t < 0.5 ? Math.max(0, Math.min(this.deep * Math.sin((Math.PI * Math.min(t, 0.42)) / 0.42), high - 0.22)) : 0;
    this.lens.update(dt, t < 0 || t > 0.44 ? -9 : t < 0.1 ? t * 26 - 1.3 : t < 0.3 ? 1.3 : 1.3 - (t - 0.3) * 20, camera as THREE.PerspectiveCamera);
  }

  /** How far a body has gone under after a jump, in metres. It comes up again through its own foam. For looks only. */
  sunk(i: number): number {
    const t = (this.soaks[i]?.under ?? 9) / 0.5;
    return t < 1 ? 0.75 * Math.sin(Math.PI * Math.sqrt(t)) : 0;
  }

  /** How high the water stands here: the sea, a stream or the pool under the fall. Far below you where it is dry. */
  level(x: number, z: number): number {
    const land = landHeight(x, z);
    if (land < 0) return swell(x, z, this.time);
    const { streams } = this;
    let best = 1e9;
    let y = -99;
    for (let i = 0; i < streams.length; i += 4) {
      const d = Math.hypot(streams[i] - x, streams[i + 1] - z) - streams[i + 3];
      if (d < Math.min(best, 0.5)) [best, y] = [d, streams[i + 2]];
    }
    return y > land + 0.02 ? y : -99;
  }

  /** Something soft that lies on the water and rides up and down with it. */
  private lay(l: Look & { gravity: number }, x: number, z: number, scale: number, delay = 0, alpha = 1, vx = 0, vz = 0): void {
    const life = (l.life[0] + l.life[1]) / 2;
    const [a, b, c] = [this.level(x, z), landHeight(x, z) < 0 ? swell(x, z, this.time + delay + life / 2) : -99, landHeight(x, z) < 0 ? swell(x, z, this.time + delay + life) : -99];
    if (a < -50) return;
    const still = b < -50;
    // Up and down written as one throw through three heights.
    l.gravity = still ? 0 : (-4 * (c - 2 * b + a)) / (life * life);
    this.dots.spawn(l, x, a + 0.05, z, vx, still ? 0 : (c - a) / life + (l.gravity * life) / 2, vz, scale, -1e3, delay, alpha);
  }

  /** One drop, from `high` metres above the water. Every third falls back with a ring of its own. */
  private toss(l: Look, x: number, y: number, z: number, vx: number, vy: number, vz: number, scale: number, high = 0, delay = 0): void {
    if (this.budget < 1) return;
    this.budget--;
    const air = (vy + Math.sqrt(vy * vy + 2 * l.gravity * (high + 0.1))) / l.gravity;
    this.dots.spawn(l, x, y + high, z, vx, vy, vz, scale, -1e3, delay, 1, air);
    if (air > 0.3 && Math.random() < 0.14) this.lay(RIDE, x + vx * air * 0.95, z + vz * air * 0.95, rnd(0.4, 0.75), delay + air, 0.8);
  }

  /** A thin wall of water that stands up in a circle, opens and tears. */
  private wall(x: number, y: number, z: number, radius: number, out: number, high: number, strips: number, dx: number, dz: number): void {
    const lean = Math.atan2(dx, dz);
    for (let i = 0; i < strips; i++) this.dots.spawn(SHEET, x, y - 0.06, z, out, high, Math.PI / strips, radius, ((i * 2 + 1) * Math.PI) / strips, 0, 1, SHEET.life[0], lean);
  }

  /** `force` is about 0.2 for a hop and 1.5 for a killer off the pier. `mx`, `mz` is where they were going. */
  enter(x: number, z: number, force: number, mx = 0, mz = 0): void {
    const y = this.level(x, z);
    if (y < -50) return;
    const wide = 0.22 + force * 0.22;
    const high = 0.35 + force * 1.05;
    const open = 0.35 + force * 0.75;
    const n = Math.ceil((8 + force * 32) * MANY);
    // The body goes on under water and the crown leans after it.
    x += mx * 0.12;
    z += mz * 0.12;
    const turn = Math.random() * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + i * 2.4;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const out = (0.7 + force * 1.5) * rnd(0.6, 1.25);
      // Many small ones and a few big ones.
      const scale = (0.8 + force * 0.35) * (0.45 + Math.random() ** 2.5);
      // Most of them fly up at once. The others come off the wall's edge as it tears.
      if (i % 3) this.toss(i % 4 ? DROP : BLOB, x + s * wide, y, z + c * wide, s * out + mx * 0.3, (2.1 + force * 3.8) * rnd(0.45, 1.15), c * out + mz * 0.3, scale);
      else {
        const far = wide + open * 0.4;
        this.toss(i % 4 ? DROP : BLOB, x + s * far, y, z + c * far, s * out * 1.3, rnd(0.6, 2.4), c * out * 1.3, scale, high * rnd(0.4, 0.75), rnd(0.12, 0.26));
      }
    }
    // The hole closes and throws a few up from the middle. Not as a column: that looks like a chess piece.
    if (force > 0.3) for (let i = 0; i < 9 * MANY; i++) this.toss(BLOB, x + rnd(-0.2, 0.2), y, z + rnd(-0.2, 0.2), rnd(-1.2, 1.2) + mx * 0.12, (1.6 + force * 2) * rnd(0.3, 1.2), rnd(-1.2, 1.2) + mz * 0.12, 0.4 + 1.2 * Math.random() ** 2, 0, rnd(0.2, 0.36));
    // The crown. Only one wall: a second one outside it looks like the petals of a flower.
    this.wall(x, y, z, wide * 0.8, open * 1.2, high * 1.45, PLAIN ? 9 : 16, mx, mz);
    this.lay(DARK, x, z, 0.5 + force * 0.8, 0.05, 0.7);
    this.lay(RIDE, x, z, 1 + force * 1.5, 0.12, 0.8);
  }

  /** Spray at the edges of your own eyes: up both sides, never through the middle. */
  private face(p: Player, y: number, force: number): void {
    const [fx, fz] = [Math.sin(p.aim), Math.cos(p.aim)];
    const n = Math.ceil((18 + force * 30) * MANY);
    for (let i = 0; i < n; i++) {
      const side = (i % 2 ? 1 : -1) * rnd(0.45, 1.3);
      const far = rnd(0.7, 1.25);
      this.toss(i % 3 ? DROP : BLOB, p.x + fx * far + fz * side, y, p.z + fz * far - fx * side, p.vx * 0.5 + fz * side * 0.7, rnd(2.6, 3.7) + force * 0.9, p.vz * 0.5 - fx * side * 0.7, i % 6 ? rnd(0.7, 1.5) : rnd(1.8, 2.3));
    }
  }

  /** `own` when these are your eyes. */
  watch(p: Player, i: number, size: number, own: boolean, steps: number, cycle: number, dt: number): void {
    const s = this.soaks[i];
    if (!s) return;
    s.under += dt;
    const y = this.level(p.x, p.z);
    const depth = y - p.y;
    const jumped = Math.abs(p.y - s.y) > 2.5;
    // The network may tell the speed late, the height never.
    const vy = jumped ? 0 : Math.max(-24, Math.min(p.vy, (p.y - s.y) / Math.max(dt, 0.008)));
    const speed = Math.hypot(p.vx, p.vz);
    const [dx, dz] = speed > 0.3 ? [p.vx / speed, p.vz / speed] : [Math.sin(p.yaw), Math.cos(p.yaw)];
    const swims = p.pose === Pose.swim;
    const inside = depth > 0.04 || swims;
    if (p.hiding < 0 && !jumped) {
      if (inside && s.dry) {
        const fell = -Math.min(s.fell, vy);
        if (fell > 2.2) {
          const flat = p.limp > 0 || p.pose === Pose.dive ? 1.2 : 1;
          const shallow = y - landHeight(p.x, p.z) < 0.35 ? 0.5 : 1;
          const force = Math.min(1.7, (0.12 + fell / 11) * size * flat) * shallow;
          this.enter(p.x, p.z, force, p.vx * 0.5, p.vz * 0.5);
          if (force > 0.35 && y - landHeight(p.x, p.z) > 1) s.under = 0;
          if (own) {
            this.face(p, y, force);
            this.lens.wet(Math.min(1, force * 1.1));
            if (!CALM && y - landHeight(p.x, p.z) > 1 && force > 0.35) {
              this.plunge = -0.06;
              this.deep = Math.min(0.85, 0.5 + force * 0.35);
            }
          }
        }
      }
      if (swims) this.swim(p, s, y, speed, dx, dz, size, own, cycle, dt);
      else if (inside && depth < 1.4 && steps !== s.steps && speed > 0.5 && p.limp <= 0) this.wade(p, y, depth, speed, dx, dz, size, own, steps);
      if (inside) s.wet = Math.max(s.wet, Math.min(6, 1.5 + depth * 6));
      else if (s.wet > 0) this.drip(p, s, size, steps, dx, dz, dt);
    }
    s.steps = steps;
    s.cycle = cycle;
    s.dry = !inside;
    s.y = p.y;
    s.fell = p.grounded || inside ? 0 : Math.min(s.fell, vy);
  }

  /** Each step pushes a little sheet of water ahead of the shin. */
  private wade(p: Player, y: number, depth: number, speed: number, dx: number, dz: number, size: number, own: boolean, steps: number): void {
    const run = Math.min(1, speed / 6);
    const much = Math.min(1, 0.35 + depth * 1.6) * size;
    const foot = steps % 2 ? 0.16 : -0.16;
    const [x, z] = [p.x + dx * 0.3 + dz * foot * size, p.z + dz * 0.3 - dx * foot * size];
    const n = Math.ceil((3 + run * 8) * much * MANY);
    for (let i = 0; i < n; i++) {
      const side = rnd(-1, 1);
      const on = rnd(0.7, 1.9) + run * 1.6;
      // Ahead of your own feet it flies far enough to be seen.
      this.toss(i % 4 ? DROP : BLOB, x + dz * side * 0.12, y, z - dx * side * 0.12, p.vx * 0.75 + dx * on + dz * side * (0.6 + run), (own ? 1.8 : 1.3) + run * rnd(1, 2.4), p.vz * 0.75 + dz * on - dx * side * (0.6 + run), 0.75 + run * 0.35);
    }
    // A small wall round the shin.
    this.wall(x + dx * run * 0.3, y, z + dz * run * 0.3, 0.1 * size, 0.22 + run * 0.25, (0.16 + run * 0.42) * much, 6, dx, dz);
    this.lay(RIDE, x, z, 0.8 + run * 0.7, 0, 0.9);
    this.lay(DARK, x, z, 0.4 + run * 0.35, 0, 0.75);
  }

  private swim(p: Player, s: Soak, y: number, speed: number, dx: number, dz: number, size: number, own: boolean, cycle: number, dt: number): void {
    if (speed < 0.6) return;
    const go = Math.min(1, speed / 2);
    for (let h = 0; h < 2; h++) {
      const at = HANDS_IN[h];
      if (!((s.cycle < at && cycle >= at) || (cycle < s.cycle && (at <= cycle || at > s.cycle)))) continue;
      const side = h ? -0.24 : 0.24;
      const [x, z] = [p.x + (dx * 0.85 + dz * side) * size, p.z + (dz * 0.85 - dx * side) * size];
      for (let i = 0; i < 8 * size * MANY; i++) this.toss(i % 3 ? DROP : BLOB, x, y + 0.03, z, dx * rnd(0.2, 1.3) + rnd(-0.7, 0.7) + p.vx * 0.7, rnd(1, 2) * go, dz * rnd(0.2, 1.3) + rnd(-0.7, 0.7) + p.vz * 0.7, own ? 1 : 0.8);
      if (!own) this.wall(x, y, z, 0.07 * size, 0.2, 0.3 * go * size, 5, dx, dz);
      this.lay(RIDE, x, z, 0.45 * size, 0, 0.45);
    }
    // A little foam stays behind, on one side or the other. Two rows of it look like paw prints.
    s.wake += dt * speed * rnd(0.7, 2.2);
    if (s.wake < 1) return;
    s.wake = 0;
    const k = rnd(-1, 1);
    this.lay(DARK, p.x - dx * 0.8 + dz * k * 0.3, p.z - dz * 0.8 - dx * k * 0.3, rnd(0.25, 0.55) * size, 0, 0.4, dz * k * 0.22 - dx * 0.1, -dx * k * 0.22 - dz * 0.1);
  }

  /** Out of the water it streams off, then drips, and your feet leave dark prints. */
  private drip(p: Player, s: Soak, size: number, steps: number, dx: number, dz: number, dt: number): void {
    s.wet -= dt;
    s.drip += dt * (s.wet > 4 ? 26 : 2 + s.wet * 2.4) * MANY;
    if (s.drip >= 1) {
      s.drip = 0;
      this.dots.spawn(DROP, p.x + rnd(-0.22, 0.22) * size, p.y + rnd(0.3, 1) * size, p.z + rnd(-0.22, 0.22) * size, p.vx * 0.6, 0, p.vz * 0.6, 0.6, p.y);
    }
    if (steps === s.steps || !p.grounded || p.limp > 0) return;
    const foot = steps % 2 ? 0.13 : -0.13;
    this.dots.spawn(PRINT, p.x + dz * foot * size, p.y + 0.03, p.z - dx * foot * size, 0, 0, 0, size, -1e3, 0, Math.min(1, s.wet / 3));
  }
}

/** How high the water stands in your view at `x`. When you hit it, it jumps up at both sides before it closes over you. */
const SURFACE = `
  uniform float age, much, line, seed;
  float surface(float x) {
    float up = -1.3 + 1.7 * min(1.0, much * 1.3) * sin(3.1416 * clamp(age / 0.24, 0.0, 1.0)) * smoothstep(0.0, 1.0, abs(x)) * (0.88 + 0.12 * sin(x * 4.0 + seed * 3.0)) * (1.0 + 0.22 * sign(x) * sin(seed * 5.0));
    // The higher of the two, melted together.
    float h = clamp(0.5 + (line - up) / 0.9, 0.0, 1.0);
    return mix(up, line, h) + 0.45 * h * (1.0 - h) + 0.07 * sin(x * 3.1 + age * 9.0) + 0.03 * sin(x * 7.3 - age * 13.0);
  }`;

/** Drops that run down your view, and what you see for the moment you are under. One rectangle, drawn only while there is something on it. */
class Lens {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private near: THREE.Mesh;
  private age = 9;
  private much = 0;

  constructor() {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { age: { value: 9 }, much: { value: 0 }, line: { value: -9 }, wide: { value: 1.7 }, seed: { value: 0 } },
      vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        varying vec2 at; uniform float wide; ${SURFACE}
        float hash(float n) { return fract(sin(n * 127.1 + seed) * 43758.5); }
        float lump(float x) { return 0.65 - 0.35 * cos(x * 6.28319); }
        void main() {
          vec3 c = vec3(0.0); float a = 0.0;
          // Under water: deep blue green, lighter towards the surface, with a bright lip where the surface cuts across.
          float lip = surface(at.x);
          float under = smoothstep(-0.015, 0.015, lip - at.y);
          if (under > 0.0) {
            a = under;
            float shaft = pow(0.5 + 0.5 * sin(at.x * wide * 4.0 + at.y * 1.4 + seed), 3.0) + 0.6 * pow(0.5 + 0.5 * sin(at.x * wide * 7.0 + at.y * 2.4 - seed), 4.0);
            c = (mix(vec3(0.004, 0.016, 0.024), vec3(0.022, 0.085, 0.105), smoothstep(-1.0, 1.0, at.y)) + vec3(0.012, 0.04, 0.045) * shaft * smoothstep(-0.7, 1.0, at.y)) * a;
            for (int i = 0; i < 16; i++) {
              float n = float(i);
              float r = mix(0.02, 0.1, pow(hash(n), 2.0));
              float side = hash(n + 20.0) * 2.0 - 1.0;
              // More of them at the sides than in the middle.
              vec2 o = vec2(sign(side) * mix(0.3, 1.0, sqrt(abs(side))) * wide + 0.03 * sin(age * 12.0 + n), -1.9 + hash(n + 40.0) * 1.9 + age * mix(3.0, 6.0, hash(n + 60.0)));
              // Flat and wobbling as they rise, with a soft rim, or they look like stickers.
              float flat1 = 0.16 * sin(age * 21.0 + n * 2.0);
              vec2 q = (vec2(at.x * wide, at.y) - o) / (r * vec2(1.08 + flat1, 0.92 - flat1));
              float d = length(q);
              if (d > 1.1) continue;
              float body = smoothstep(1.05, 0.75, d) * under * (1.0 - 0.6 * smoothstep(0.24, 0.4, age));
              float rim = smoothstep(0.3, 0.95, d) * (0.3 - 0.25 * q.y) + smoothstep(0.34, 0.16, length(q - vec2(-0.32, 0.36))) * 0.9;
              c += vec3(0.2, 0.34, 0.4) * rim * body; a = max(a, body * rim * 0.6);
            }
            // You drag a cloud of air down with you. It shoots up and is gone in a quarter of a second.
            float cloud = 1.0 - smoothstep(0.1, 0.46, age);
            if (cloud > 0.0) for (int i = 0; i < 3; i++) {
              float n = float(i);
              vec2 q = vec2(at.x * wide + 0.03 * sin(at.y * 9.0 + n * 2.0), at.y - age * (2.6 + n * 0.9));
              // Every layer is turned another way and every row shifted, or you would see the squares.
              float s = sin(0.5 + n * 1.1), k = cos(0.5 + n * 1.1);
              q = mat2(k, s, -s, k) * q / (0.17 - 0.045 * n) + n * 0.37;
              q.x += 7.0 * hash(floor(q.y) + n * 31.0);
              vec2 id = floor(q);
              float luck = hash(id.x * 3.1 + id.y * 7.7 + n * 50.0);
              // Mostly tiny, a few big.
              float r = 0.09 + 0.36 * pow(hash(id.x * 5.3 + id.y * 2.9 + n * 20.0), 2.5);
              q = q - id - 0.5 - (0.46 - r) * vec2(sin(luck * 40.0), cos(luck * 60.0));
              // In plumes that wind upwards, but some everywhere, or they are two columns.
              float plume = smoothstep(0.1, 0.9, 0.5 + 0.5 * sin(at.x * wide * 3.4 + seed * 2.0 + 0.7 * sin(at.y * 2.6 + age * 6.0 + seed)));
              float body = smoothstep(0.0, 0.15, cloud * (0.45 + 0.45 * plume) * (0.7 + 0.25 * abs(at.x)) - luck) * smoothstep(r, r * 0.55, length(q)) * under;
              float white = 0.45 + 0.55 * smoothstep(r * 0.7, 0.0, length(q - vec2(-0.3, 0.36) * r));
              c = mix(c, vec3(0.16, 0.26, 0.3) * white, body * 0.6);
            }
            // The surface itself: foam that hangs down in lumps, a lot of it at the moment you hit the water.
            float hit = 1.0 - smoothstep(0.1, 0.26, age);
            float x = at.x * wide + 0.12 * sin(at.x * 7.0 + seed * 2.0) + 0.05 * sin(at.x * 19.0 - seed);
            float thick = 0.02 + (0.05 + 0.2 * hit) * lump(x * 1.3 + seed + age * 1.5) * (0.5 + 0.5 * sin(at.x * 3.7 + seed * 3.0 + age * 4.0))
              + (0.03 + 0.09 * hit) * lump(x * 2.9 - seed - age * 2.0) * (0.55 + 0.45 * sin(at.x * 6.1 - seed + age * 5.0));
            // Dense at the top, cloudy below.
            float edge = smoothstep(thick * 1.25 + 0.02, thick * 0.35, lip - at.y) * under;
            vec3 froth = vec3(0.2, 0.3, 0.345) * (0.65 + 0.35 * smoothstep(thick, 0.0, lip - at.y));
            c = mix(c, froth, edge * 0.85); a = max(a, edge * 0.85);
          }
          // Drops on your eyes. They hang, then run down. None in the middle.
          float since = age - 0.36;
          float wetness = min(1.0, much * 1.3) * smoothstep(0.0, 0.05, since) * (1.0 - smoothstep(0.2, 0.45, since)) * (1.0 - under);
          if (wetness > 0.0) for (int i = 0; i < 9; i++) {
            float n = float(i) + 100.0;
            if (hash(n) > 0.35 + much) continue;
            float side = i % 2 == 0 ? 1.0 : -1.0;
            float r = mix(0.02, 0.085, pow(hash(n + 7.0), 1.6));
            // Big ones run first and fastest.
            float run = max(0.0, since - hash(n + 3.0) * 0.08 - (0.085 - r)) * 1.7;
            vec2 o = vec2(side * mix(0.5, 0.97, hash(n + 11.0)) * wide + 0.02 * sin(run * 14.0 + n), mix(-0.35, 0.95, hash(n + 13.0)) - run * run * mix(1.5, 3.5, hash(n + 17.0)));
            vec2 q = vec2(at.x * wide, at.y) - o;
            // Round below, drawn out above.
            q.y *= q.y > 0.0 ? 1.0 / (1.0 + run * 3.0) : 1.0;
            q /= r * (1.0 - 0.4 * run);
            float d = length(q);
            if (d > 1.1) continue;
            float body = smoothstep(1.05, 0.85, d) * wetness;
            float shine = smoothstep(0.32, 0.12, length(q - vec2(-0.3, 0.38)));
            float low = smoothstep(0.2, 1.0, d) * smoothstep(0.5, -0.8, q.y);
            c += (vec3(0.5, 0.62, 0.7) * shine + vec3(0.1, 0.15, 0.19) * low) * body;
            a = max(a, body * (0.12 + 0.3 * smoothstep(0.6, 1.0, d) + shine * 0.7));
          }
          if (a < 0.003) discard;
          gl_FragColor = vec4(c / a, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a);
        }`,
    }));
    // Mist and shade are added later by how far away things are. Under water the nearest thing is the water, not the horizon behind it.
    this.near = new THREE.Mesh(this.mesh.geometry, new THREE.ShaderMaterial({
      uniforms: this.mesh.material.uniforms, colorWrite: false, depthFunc: THREE.AlwaysDepth,
      vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, -0.9, 1.0); }',
      fragmentShader: `
        varying vec2 at; ${SURFACE}
        void main() {
          if (at.y > surface(at.x)) discard;
          gl_FragColor = vec4(0.0);
        }`,
      transparent: true,
    }));
    this.near.frustumCulled = false;
    this.near.renderOrder = 61;
    this.mesh.add(this.near);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 60;
    this.mesh.visible = false;
  }

  clear(): void {
    this.age = 9;
    this.mesh.visible = false;
  }

  /** Water hits your eyes. `much` from 0 to 1. */
  wet(much: number): void {
    this.age = 0;
    this.much = much;
    this.mesh.material.uniforms.seed.value = Math.random() * 9;
  }

  /** `line` is where the water crosses the view, from -1 at the lower edge to 1 at the upper. */
  update(dt: number, line: number, camera: THREE.PerspectiveCamera): void {
    this.age += dt;
    this.mesh.visible = this.age < 0.85;
    if (!this.mesh.visible) return;
    const u = this.mesh.material.uniforms;
    u.age.value = this.age;
    u.much.value = this.much;
    u.wide.value = camera.aspect ?? 1.7;
    u.line.value = line;
    this.near.visible = line > -1.2 || this.age < 0.24;
  }
}
