/**
 * The ground takes the killer and lets him out elsewhere: stone hands, torn earth, smoke, and a glow from below that is seen
 * from afar. Everybody sees it alike, from `Player.under`. Only he sees the ground smoke before that. The rules are in sim/bored.ts.
 */
import * as THREE from 'three';
import { landHeight } from '../sim/island';
import { MOVED, OPENS, STANDS, sunk } from '../sim/bored';
import { CHEWS } from '../sim/meal';
import type { Player } from '../sim/game';
import { Pose } from '../sim/move';
import { join, shape } from './kit';
import { STONE } from './patterns';
import { smokeMaterial } from './poof';
import { GLOW_MAP, uncut } from './sky';
import { PLAIN, rimmed } from './surface';

const HANDS = 5;
const CLODS = PLAIN ? 14 : 30;
const PUFFS = PLAIN ? 14 : 26;
/** His height and a bit. */
const DEEP = 2.85;
/** How long the torn earth stays. */
const HEALS = 9;
/** Seconds until the totem has swallowed him and goes down (gulp.ts). */
const SHUTS = 0.86 / CHEWS;
const { sin, cos, min, max, PI } = Math;
const step = (a: number, b: number, t: number) => { const k = min(1, max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

/** An arm of stone out of the earth, its palm towards -z. `curl` 0 open, 1 shut. Always the same corners in the same order. */
function hand(curl: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  let n = 0;
  const block = (m: THREE.Matrix4, w: number, h: number, d: number, taper: number) => {
    const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3);
    const p = g.attributes.position;
    n++;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
      // Corners knocked off, and no two sides the same.
      const round = 1 - 0.85 * max(0, v.length() - 0.5);
      const odd = 1 + 0.09 * sin(v.x * 9 + v.y * 7 + v.z * 5 + n * 2.3);
      const thin = v.y > 0 ? 1 - (1 - taper) * v.y * 2 : 1;
      p.setXYZ(i, v.x * w * round * odd * thin, v.y * h * (0.9 + 0.1 * round), v.z * d * round * odd * thin);
    }
    parts.push(shape(g, ['#737466', '#64665a', '#7d7d6d'][n % 3], STONE).applyMatrix4(m));
  };
  const at = (x: number, y: number, z: number, rx = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, y, z);
  block(at(0, -1.05, 0.05, 0.03), 0.3, 1.1, 0.28, 0.9);
  block(at(0, -0.32, 0.02, -0.05), 0.26, 0.5, 0.24, 0.95);
  const wrist = at(0, -0.1, 0, -0.35 * curl);
  const place = (m: THREE.Matrix4) => new THREE.Matrix4().multiplyMatrices(wrist, m);
  block(place(at(0, 0.24, 0)), 0.5, 0.46, 0.2, 1.05);
  for (let f = 0; f < 4; f++) {
    const long = [0.19, 0.225, 0.215, 0.165][f];
    let m = place(at(-0.19 + f * 0.127, 0.45, 0, -0.12 - 1.05 * curl, (1.5 - f) * 0.13 * (1 - curl * 0.7)));
    for (let k = 0; k < 3; k++) {
      const l = long * (1 - 0.14 * k);
      block(new THREE.Matrix4().multiplyMatrices(m, at(0, l * 0.5, 0)), 0.12 - 0.013 * k, l * 1.08, 0.13 - 0.015 * k, 0.9);
      m = m.multiply(at(0, l, 0, -0.2 - 0.95 * curl));
    }
  }
  let m = place(at(0.24, 0.14, -0.03, -0.35 - 0.7 * curl, -0.85 + 0.35 * curl));
  for (let k = 0; k < 2; k++) {
    block(new THREE.Matrix4().multiplyMatrices(m, at(0, 0.11, 0)), 0.14 - 0.02 * k, 0.24, 0.14 - 0.02 * k, 0.88);
    m = m.multiply(at(0, 0.21, 0, -0.25 - 0.5 * curl, 0.3));
  }
  const g = join(parts);
  g.computeVertexNormals();
  return g;
}

let arm: THREE.BufferGeometry | undefined;
function armShape(): THREE.BufferGeometry {
  if (arm) return arm;
  arm = hand(0.05);
  const shut = hand(0.95);
  arm.morphAttributes.position = [shut.attributes.position as THREE.BufferAttribute];
  arm.morphAttributes.normal = [shut.attributes.normal as THREE.BufferAttribute];
  return arm;
}

/** Earth torn open: black in the middle, ragged at the rim, embers in the cracks. */
const earth = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  uniforms: { open: { value: 0 }, glow: { value: 0 }, time: { value: 0 } },
  vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform float open, glow, time;
    varying vec2 at;
    float hash(vec2 p) {
      uvec2 u = uvec2(ivec2(p) + 512);
      uint n = u.x * 1597334677u ^ u.y * 3812015801u;
      n = (n ^ (n >> 15)) * 2246822519u;
      return float((n ^ (n >> 13)) >> 8) / 16777215.0;
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    void main() {
      float d = length(at);
      float n = noise(at * 4.0) * 0.6 + noise(at * 9.0 + 3.0) * 0.4;
      float hole = smoothstep(0.62, 0.42, d / max(open, 0.01) + (n - 0.5) * 0.5);
      // Cracks run out from it.
      float a = atan(at.y, at.x) * 2.2;
      float crack = smoothstep(0.075, 0.0, abs(noise(vec2(a + 20.0, d * 2.2)) - 0.5)) * smoothstep(1.0, 0.45, d / max(open, 0.01));
      float ember = (crack * 0.9 + hole * smoothstep(0.1, 0.5, d) * 0.35) * (0.75 + 0.25 * sin(time * 7.0 + n * 9.0));
      gl_FragColor = vec4(vec3(0.012, 0.01, 0.009) + vec3(1.0, 0.34, 0.07) * ember * glow, max(hole * 0.97, crack * 0.85));
      if (gl_FragColor.a < 0.01) discard;
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

const [M, Q, P, S, E] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Euler()];
const BROWN = ['#cdbfa8', '#b3a38b', '#dccfb8', '#a08f78'].map((c) => new THREE.Color(c));
const lot = (i: number) => { const s = sin(i * 91.7 + 4.1) * 9631.7; return s - Math.floor(s); };

/** One place where the ground opens. */
class Hole {
  readonly root = new THREE.Group();
  readonly at = new THREE.Vector3();
  private hands: THREE.Mesh[];
  private disc = new THREE.Mesh(new THREE.RingGeometry(0.001, 1, 28, 5), earth());
  private clods = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#6e573f', roughness: 1 }), CLODS);
  /** Embers light the stone from below. */
  private stone = rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, emissive: '#ff6a24', emissiveIntensity: 0 }), 0.3);
  private halo = new THREE.Sprite(uncut(new THREE.SpriteMaterial({ map: GLOW_MAP, color: '#ff7a2a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 0.8));
  private smoke: THREE.InstancedMesh;
  private near: THREE.InstancedMesh;
  private state = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 2), 2);
  private flat = (this.disc.geometry.attributes.position as THREE.BufferAttribute).array.slice() as Float32Array;
  private lies: number[] = [];
  /** The way he looks: a gap between two hands, so that he sees out. */
  private turn = 0;

  constructor() {
    this.hands = Array.from({ length: HANDS }, () => {
      const m = new THREE.Mesh(armShape(), this.stone);
      m.morphTargetInfluences = [0];
      m.castShadow = m.receiveShadow = true;
      return m;
    });
    const uv = this.disc.geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, this.flat[i * 3], this.flat[i * 3 + 1]);
    this.disc.renderOrder = 2;
    this.halo.renderOrder = 8;
    this.smoke = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), smokeMaterial(), PUFFS);
    this.smoke.geometry.setAttribute('state', this.state);
    this.smoke.renderOrder = 6;
    // As in poof.ts: without this the mist would lie over it.
    this.near = new THREE.InstancedMesh(this.smoke.geometry, smokeMaterial(true), PUFFS);
    this.near.instanceMatrix = this.smoke.instanceMatrix;
    this.near.renderOrder = 7;
    this.near.frustumCulled = false;
    this.smoke.add(this.near);
    for (let i = 0; i < PUFFS; i++) this.smoke.setColorAt(i, BROWN[i % BROWN.length]);
    this.near.instanceColor = this.smoke.instanceColor;
    for (const o of [...this.hands, this.disc, this.clods, this.smoke, this.halo]) { o.frustumCulled = false; this.root.add(o); }
    this.root.visible = false;
  }

  /** Lies on the ground as it is there, or flat on boards. */
  open(x: number, y: number, z: number, turn: number): void {
    this.at.set(x, y, z);
    this.turn = turn;
    const lie = (px: number, pz: number) => { const h = landHeight(px, pz); return Math.abs(h - y) < 0.9 ? h : y; };
    const p = this.disc.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const [px, pz] = [x + this.flat[i * 3] * 1.9, z + this.flat[i * 3 + 1] * 1.9];
      p.setXYZ(i, px, lie(px, pz) + 0.025, pz);
    }
    p.needsUpdate = true;
    this.lies = Array.from({ length: CLODS }, (_, i) => { const [a, r] = this.rim(i); return lie(x + cos(a) * r, z + sin(a) * r); });
    this.root.visible = true;
  }
  private rim(i: number): [a: number, r: number] { return [i * 2.399, 0.78 + 0.6 * lot(i)]; }

  /**
   * `reach`: how far the hands are out, `shut`: how hard they grip. `torn`: the earth, 0 to 1. `fume`: smoke, 0 to 1. `tall`: how high it goes.
   * `flat`: the hands lie down on the rim, as somebody climbs out between them.
   */
  draw(o: { reach: number; shut: number; torn: number; hop: number; fume: number; tall: number; glow: number; wide?: number; room?: number; low?: boolean }, cam: THREE.Camera, time: number): void {
    const { at } = this;
    this.hands.forEach((m, i) => {
      const a = this.turn + ((i + 0.5) / HANDS) * 2 * PI;
      const r = (1.02 - 0.34 * o.shut) * (o.room ?? 1);
      const out = o.reach - 0.25 * lot(i + 3) * (o.reach < 1 ? 1 : 0);
      m.visible = out > 0.02;
      if (!m.visible) return;
      const high = [1.6, 1.2, 0.95, 1.3, 1.45][i];
      m.position.set(at.x + sin(a) * r, at.y - 1.2 + (high + 1.2) * out + 0.02 * sin(time * 31 + i * 2) * o.shut, at.z + cos(a) * r);
      m.rotation.set(0.34 - 0.62 * o.shut, a, 0.12 * sin(time * 9 + i * 1.7) * (1 - o.shut), 'YXZ');
      m.scale.setScalar(1.18);
      m.morphTargetInfluences![0] = o.shut;
    });
    const { open, glow, time: clock } = (this.disc.material as THREE.ShaderMaterial).uniforms;
    open.value = o.torn;
    glow.value = o.glow;
    clock.value = time;
    const flick = 0.85 + 0.15 * sin(time * 13) * sin(time * 7.7);
    this.stone.emissiveIntensity = 0.03 * o.glow * flick;
    this.halo.visible = o.glow > 0.02;
    const off = Math.hypot(cam.position.x - at.x, cam.position.z - at.z);
    this.halo.position.set(at.x, at.y + 0.35 + o.tall * 0.12, at.z);
    // Over somebody's own feet it would only blind. From afar it spreads in the mist.
    this.halo.material.opacity = 0.75 * o.glow * flick * step(0.8, 3.5, off);
    this.halo.scale.setScalar((2.6 + off * 0.09) * (0.8 + 0.2 * o.tall));
    this.disc.visible = o.torn > 0.02;
    this.clods.visible = this.disc.visible;
    if (this.clods.visible) {
      for (let i = 0; i < CLODS; i++) {
        const [a, r] = this.rim(i);
        const size = (0.07 + 0.13 * lot(i + 40)) * min(1, o.torn * 1.6);
        const jump = o.hop * (0.12 + 0.5 * lot(i + 80)) * Math.abs(sin(time * (9 + 5 * lot(i)) + i));
        P.set(at.x + cos(a) * r, this.lies[i] + size * 0.35 + jump, at.z + sin(a) * r);
        this.clods.setMatrixAt(i, M.compose(P, Q.setFromEuler(E.set(i, i * 2 + jump * 3, i * 3)), S.set(size, size * 0.75, size * 1.1)));
      }
      this.clods.instanceMatrix.needsUpdate = true;
    }
    this.smoke.visible = o.fume > 0.02;
    if (!this.smoke.visible) return;
    const eye = cam.position;
    // One flat card on the near side of the cloud.
    const mid = (this.near.material as THREE.ShaderMaterial).uniforms.mid.value as THREE.Vector3;
    // Whoever stands in it has the card before his eyes instead.
    if (Math.hypot(eye.x - at.x, eye.z - at.z) < 1.8) mid.set(0, 0, -1.8).applyMatrix4(cam.matrixWorld);
    else mid.set(at.x, at.y + 0.6, at.z).lerp(eye, min(0.5, 1.3 / max(0.1, eye.distanceTo(at))));
    (this.smoke.material as THREE.ShaderMaterial).uniforms.warm.value = 0.25 + 0.5 * o.glow;
    const list = Array.from({ length: PUFFS }, (_, i) => {
      const life = 1.7 + lot(i + 11) * 0.9;
      const wide = o.wide ?? 1;
      const u = (time / life + lot(i + 23)) % 1;
      const a = i * 2.399 + u * 0.7;
      const r = wide * (0.2 + 0.85 * lot(i + 31)) * (wide > 1 ? 0.85 + 0.45 * u : 1.2 - 0.65 * u);
      const x = at.x + cos(a) * r, z = at.z + sin(a) * r, y = at.y + (wide > 1 ? 0.55 : 0.1) + u ** 1.2 * o.tall * (0.35 + 0.95 * lot(i + 7));
      const size = (0.62 + u * (0.55 + o.tall * 0.2)) * (o.low ? 0.62 : 1);
      // So low, the ground would cut them off in a straight line: they lie on it instead.
      return { x, y: o.low ? max(y, at.y + size * 0.8) : y, z, r: size, solid: min(1, u * 6) * min(1, (1 - u) * 1.9) * min(1, o.fume * 1.3), i, d: -Math.hypot(x - eye.x, y - eye.y, z - eye.z) };
    }).sort((p, q) => p.d - q.d);
    list.forEach((p, n) => {
      this.smoke.setMatrixAt(n, M.compose(P.set(p.x, p.y, p.z), Q.identity(), S.setScalar(p.r)));
      this.smoke.setColorAt(n, BROWN[p.i % BROWN.length]);
      this.state.setXY(n, p.solid, p.i);
    });
    this.state.needsUpdate = this.smoke.instanceColor!.needsUpdate = this.smoke.instanceMatrix.needsUpdate = true;
  }
}

export class Maw {
  readonly root = new THREE.Group();
  /** How much the ground shakes under whoever looks, 0 to 1. */
  quake = 0;
  private holes = [new Hole(), new Hole()];
  private t = 0;
  private said = 0;
  private since = [99, 99];
  private there = false;
  private fume = 0;
  private body?: Player;
  /** Then no hands, and no smoke before its mouth: the earth only stirs, low, once it has shut and sinks. */
  private fed = false;
  /** Somebody fed him to the totem: the hole opens under that, not under him (gulp.ts). */
  mouth?: { x: number; y: number; z: number };

  constructor() {
    this.root.add(...this.holes.map((h) => h.root));
  }

  clear(): void {
    this.t = this.said = this.quake = this.fume = 0;
    this.since = [99, 99];
    this.there = false;
    for (const h of this.holes) h.root.visible = false;
  }

  /** `own`: he looks out of his own eyes, so hands and smoke keep clear of them. */
  update(k: Player | undefined, mine: boolean, own: boolean, cam: THREE.Camera, dt: number, time: number): void {
    this.quake = 0;
    if (!k) return;
    const told = k.under ?? 0;
    const [a, b] = this.holes;
    // The host tells it 20 times a second. In between our own clock runs, and it never goes back.
    if (told <= 0) this.t = 0;
    else if (this.said <= 0) {
      this.t = told;
      this.there = told >= MOVED;
      const { x, y, z } = (!this.there && this.mouth) || k;
      (this.there ? b : a).open(x, y, z, k.aim);
      this.fed = false;
      this.since[this.there ? 1 : 0] = 0;
    } else this.t = Math.abs(told - this.t) > 0.3 ? told : this.t + dt + (told - this.t) * 0.06;
    this.said = told;
    const { t } = this;
    if (t > 0 && !this.there && (Math.hypot(k.x - a.at.x, k.z - a.at.z) > 4 || t > MOVED + 0.3)) {
      this.there = true;
      b.open(k.x, k.y, k.z, k.aim);
      this.since[1] = 0;
    }
    if (t <= 0) this.there = false;
    // Where it swallows him is known a picture later than that it does.
    if (t > 0 && !this.there && this.mouth && !this.fed) {
      this.fed = true;
      a.open(this.mouth.x, this.mouth.y, this.mouth.z, k.aim);
    }
    this.since = this.since.map((s) => s + dt);

    // Before: the ground under him begins to smoke, for him alone.
    const sulk = mine && t <= 0 ? max(0, ((k.bored ?? 0) - 0.45) / 0.55) : 0;
    this.fume += (sulk - this.fume) * (1 - Math.exp(-(sulk > this.fume ? 3 : 7) * dt));
    if (t <= 0 && this.fume > 0.02 && this.since[0] > HEALS) {
      if (Math.hypot(k.x - a.at.x, k.z - a.at.z) > 0.5 || !a.root.visible) a.open(k.x, k.y, k.z, k.aim);
      a.draw({ reach: 0, shut: 0, torn: this.fume * 0.75, hop: this.fume * 0.25, fume: this.fume * 0.5, tall: own ? 0.8 : 1.2, glow: this.fume, wide: 3.1 }, cam, time);
      this.quake = this.fume * 0.32;
    } else {
      const s = this.since[0];
      a.root.visible = s < HEALS;
      if (a.root.visible && this.fed) {
        const s = this.since[0] - SHUTS;
        a.draw({ reach: 0, shut: 0, torn: step(0, 0.25, s) * (1 - step(HEALS - 3, HEALS, s)), hop: step(0, 0.15, s) * (1 - step(0.7, 1.2, s)), fume: 0.7 * step(0, 0.25, s) * (1 - step(0.7, 1.9, s)), tall: 0.4, glow: 0, low: true }, cam, time);
      } else if (a.root.visible) a.draw({ reach: step(0, 0.26, s) - 1.25 * step(0.5, 1.25, s), shut: step(0.2, 0.42, s), torn: 1 - step(HEALS - 3, HEALS, s), hop: step(0, 0.15, s) * (1 - step(1, 1.5, s)), fume: (own ? 0.45 : 1) * step(0, 0.2, s) * (1 - step(1.1, 2.6, s)), tall: own ? 0.7 : 1.1, room: own ? 1.65 : 1, wide: own ? 2.6 : 1, glow: step(0, 0.3, s) * (1 - step(1.1, 2.4, s)) }, cam, time);
    }
    const s = this.since[1];
    b.root.visible = s < HEALS;
    const opens = OPENS - MOVED;
    const stands = STANDS - MOVED;
    // The column stands high, so it is seen over bushes from afar.
    if (b.root.visible) b.draw({ reach: step(opens - 0.45, opens + 0.05, s) - 1.25 * step(opens + 0.75, stands + 0.35, s), shut: 0.2 + 0.35 * step(opens, opens + 0.5, s), torn: step(0, opens, s) * (1 - step(HEALS - 3, HEALS, s)), hop: 0.5 * step(0, 0.3, s) + 0.5 * step(opens - 0.2, opens, s) - step(stands - 0.3, stands + 0.2, s), fume: (own ? 0.3 : mine ? 0.6 : 1) * step(0, 0.35, s) * (1 - step(stands, stands + 1.8, s)), tall: own ? 0.7 : mine ? 1.9 : 3.1, room: own ? 1.8 : 1.25, wide: own ? 2.4 : 1, glow: step(0, 0.5, s) * (1 - step(stands, stands + 1.6, s)) }, cam, time);
    const live = t > 0 && t < STANDS ? 1 : 0;
    const where = this.there ? b.at : a.at;
    if (live) this.quake = 0.62 * max(0, 1 - Math.hypot(cam.position.x - where.x, cam.position.z - where.z) / 26);
  }

  /** How his body is drawn: down with straight arms, and up over the edge as over a wall. */
  pose(p: Player): Player {
    const deep = p.role === 'killer' && this.t > 0 ? sunk(this.t) : 0;
    if (!deep) return p;
    const up = this.t >= OPENS;
    this.body = Object.assign(this.body ?? ({} as Player), p, { y: p.y - deep * DEEP, vy: 0, stun: 0, windup: 0 });
    if (up) Object.assign(this.body, { pose: Pose.climb, ledge: p.y, grounded: false });
    return this.body;
  }
  /** All of him is below. */
  get gone(): boolean {
    return this.t > 0 && this.t < STANDS && sunk(this.t) > 0.985;
  }
}
