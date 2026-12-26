/**
 * What a body does while it emotes. Like everything in motion.ts it only writes the wanted pose: the blending in and
 * out, the planted feet and the limbs that keep their length are motion.ts and person.ts.
 * Heights and reaches are measured in this body's own arm, so the same words work for a child and for the hermit.
 */
import * as THREE from 'three';
import { EMOTE_TIME, Emote } from '../sim/emotes';
import { clamp } from '../sim/island';
import { angleBetween } from '../sim/move';
import type { Player, World } from '../sim/game';
import type { Frame } from './outfits';
import type { Sign, SignKind } from './signs';
import { mannerOf, type Manner } from './manners';
import { C, step } from './motion';

const { sin, cos, max, min, abs, hypot, PI } = Math;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 outside, 1 between, with soft ends. */
const within = (t: number, a: number, b: number, soft: number) => step(a, a + soft, t) * (1 - step(b - soft, b, t));
/** Past the mark and back: the snap at the end of a gesture. */
const snap = (t: number) => (t <= 0 ? 0 : 1 - Math.exp(-9 * t) * cos(11 * t));

/** 0 to 1 at an even pace, with a soft first and last bit. */
const softly = (t: number) => { const e = 0.14; return (t < e ? (t * t) / (2 * e) : t > 1 - e ? 1 - e - ((1 - t) ** 2) / (2 * e) : t - e / 2) / (1 - e); };

/** What Acting may ask of the body. */
export interface Stagehand {
  readonly want: Float32Array;
  /** Puts a hand somewhere measured from the ground under the body, whatever the chest does. */
  handTo(side: number, x: number, y: number, z: number): void;
  /** How high the ground is at a place beside the body, from the ground under it. */
  floor(x: number, z: number): number;
  /** A place on a body standing straight, moved with the hips. */
  onHips(at: number, x: number, y: number, z: number): void;
}

const INV = new THREE.Quaternion();
const TURN = new THREE.Quaternion();
const E = new THREE.Euler();
const turnOf = (q: THREE.Quaternion, x: number, y: number, z: number) => q.setFromEuler(E.set(x, y, z, 'YXZ'));

/** From the middle of the fist to the tip of the finger, less what lies over the lips. */
const FINGER = 0.11;

/** Seconds for one count of the dance; the sound of the steps (audio/foley.ts) has the same. */
const BEAT = 0.52;
/** Hops from foot to foot, both feet each, while somebody is cold. */
const HOPS = 6;
/** As far as two people reach each other's hand. */
const FIVE = 1.6;

export class Acting {
  /** Everybody in the match, by their number. */
  private static all = new Map<number, Acting>();
  /** Meeting somebody's raised hand: 0 not at all, 1 palm on palm. ownsigns.ts asks too. */
  five = 0;
  private met = { way: 0, half: 0, high: 0, t: 0 };
  /** Which one, and for how long. */
  now = 0;
  t = 0;
  /** Where in the dance. */
  private beat = 0;
  /** What each hand says, left and right. Empty when nothing is going on. */
  readonly signs: (Sign | undefined)[] = [undefined, undefined];
  private spare: Sign[] = [];
  private arm: number;
  /** Where the mouth is, from the head's bone: on every body somewhere else (faces.ts). */
  mouth?: () => { y: number; z: number };
  private seed = Math.random() * 9;
  private way: Manner;

  constructor(private f: Frame, private key: string, private killer: boolean) {
    this.way = mannerOf(key);
    this.arm = hypot(f.elbow[0] - f.shoulder[0], f.elbow[1] - f.shoulder[1], f.elbow[2] - f.shoulder[2]) + hypot(f.hand[0] - f.elbow[0], f.hand[1] - f.elbow[1], f.hand[2] - f.elbow[2]);
  }

  /** Those that use the feet too are a way of being, not something the arms do. */
  static whole(p: Player): '' | 'sit' | 'dance' {
    return p.emote === Emote.sit ? 'sit' : p.emote === Emote.dance ? 'dance' : '';
  }

  /** The left hand speaks, though the right one is free. */
  left = false;

  /** Call every frame. */
  follow(p: Player, dt: number, world?: World): void {
    const emote = p.emote ?? 0;
    this.t = emote === this.now ? this.t + dt : 0;
    this.now = emote;
    this.beat = this.t ? this.beat + dt : 0;
    if (world) {
      Acting.all.set(p.id, this);
      // Whoever joins a dance falls in with it. audio/foley.ts does the same for the steps.
      if (emote === Emote.dance && !this.t) {
        const q = world.players.find((o) => o !== p && o.emote === Emote.dance && hypot(o.x - p.x, o.z - p.z) < 8);
        this.beat = (q && Acting.all.get(q.id)?.beat) || 0;
      }
    }
    this.five = 0;
    if (emote === Emote.wave && !this.killer && world) this.meet(p, world);
    if (this.signs[0] || this.signs[1]) this.signs.fill(undefined);
  }

  /** An open hand, palm up, whatever else they do. */
  palm(side: number, much: number): void {
    this.say(side, 'open', [0.8, 0.15, 0.6], [0, -1, 0.2], 0.1, much);
  }

  /** An open hand on edge, its palm to the other one. */
  edge(side: number, much: number): void {
    this.say(side, 'open', [-0.05, 0.3, 1], [1, 0.05, 0.1], 0, much);
  }

  /** An open hand that shows its palm to whoever stands before them. */
  show(side: number, much: number): void {
    this.say(side, 'open', [0.1, 1, 0.05], [0, 0.05, -1], 0.05, much);
  }

  /** Two who wave at each other from close by clap hands. Everybody sees both wave, so every browser finds the same. */
  private meet(p: Player, world: World): void {
    for (const q of world.players) {
      if (q === p || q.role === 'killer' || q.emote !== Emote.wave) continue;
      const [x, z] = [q.x - p.x, q.z - p.z];
      const d = hypot(x, z);
      if (d > FIVE || d < 0.3 || abs(q.y - p.y) > 0.4) continue;
      const way = angleBetween(p.yaw, Math.atan2(x, z));
      const other = Acting.all.get(q.id);
      if (!other || abs(way) > 0.8 || abs(angleBetween(q.yaw, Math.atan2(-x, -z))) > 0.8) continue;
      // The later one of the two leads. When the first is nearly done it is only two waves.
      const t = min(this.t, other.t);
      if (max(this.t, other.t) - t > 0.75) continue;
      // Under the chin, or the hands hide the laugh of whoever stands there.
      const high = min(this.f.shoulder[1], other.f.shoulder[1]) + 0.04;
      this.met = { way, half: d / 2, high: clamp(high, this.f.shoulder[1] - 0.15, this.f.shoulder[1] + this.arm * 0.85), t };
      this.five = step(0.28, 0.56, t) * (1 - step(0.8, 1.05, t));
      return;
    }
  }

  /** What the hands say in the first counts of a dance: the one that points, then the free one. */
  dances(p: Player): [kind: SignKind, side: number][] {
    if (this.killer || p.lantern) return [['point', 0]];
    const { free } = this.way;
    return [['point', 1], ...(free === 'flex' || free === 'both' ? [[free === 'flex' ? 'thumb' : 'open', 0] as [SignKind, number]] : [])];
  }

  private say(side: number, kind: SignKind, ahead: [number, number, number], back: [number, number, number], curl = 0, much = 1): void {
    const s = (this.spare[side] ??= { kind, ahead: new THREE.Vector3(), back: new THREE.Vector3(), curl: 0, much: 0 });
    const k = side ? -1 : 1;
    s.kind = kind;
    s.ahead.set(ahead[0] * k, ahead[1], ahead[2]);
    s.back.set(back[0] * k, back[1], back[2]);
    s.curl = curl;
    s.much = much;
    this.signs[side] = s;
  }

  /** Writes the pose on top of standing. The lantern stays in the right hand, so then the left one speaks. */
  pose(b: Stagehand, p: Player, time: number): void {
    const { t, f, arm: L, killer, way: mine } = this;
    const w = b.want;
    const s = killer || p.lantern || this.left ? 0 : 1;
    const k = s ? -1 : 1;
    const EL = s ? C.er : C.el;
    /** From the shoulder, in arms: out to the side, up, ahead. */
    const hand = (out: number, up: number, ahead: number, side = s) => {
      const h = side ? C.rx : C.lx;
      w[h] = (side ? -1 : 1) * (f.shoulder[0] + out * L);
      w[h + 1] = f.shoulder[1] + up * L;
      w[h + 2] = f.shoulder[2] + ahead * L;
    };
    /** Weight on the leg of the speaking side, a little crooked. */
    const settle = (much: number) => {
      w[C.hx] += k * 0.03 * much;
      w[C.hr] += k * 0.05 * much;
      w[C.cr] -= k * 0.09 * much;
    };
    const breath = sin(time * 1.9 + this.seed);
    switch (this.now) {
      case Emote.wave: {
        // A dip, then up on the toes with the whole arm over the head: three wide swings and a last small one.
        const dip = within(t, 0, 0.26, 0.12);
        const up = snap(t - 0.13);
        const beat = max(0, t - 0.34) * 7.4 * mine.quick;
        const wide = min(1, max(0, t - 0.26) * 5) * (1 - 0.65 * step(1.5, 2.2, t));
        const swing = sin(beat) * wide * mine.big;
        const five = this.five;
        hand(0.46 + 0.28 * swing, lerp(0.1, 0.82 * mine.high, up) - 0.09 * abs(swing), 0.24);
        w[EL] = 1.5;
        settle(1 - five);
        w[C.hy] += 0.03 * up * (1 - five) - 0.06 * dip;
        w[C.cr] -= k * (0.05 * up + 0.07 * swing) * (1 - five);
        w[C.nr] += k * (0.16 - 0.07 * swing) * (1 - five);
        w[C.np] -= 0.08;
        this.say(s, 'open', [0.1 + 0.65 * swing, 1, 0.05], [0, 0.05, -1], 0.05);
        this.carry(b, p, 1 - five, swing);
        if (five > 0) {
          // Palm on palm in the middle, a little past it and back.
          const { way, half, high, t: both } = this.met;
          const far = min(half - 0.02, L * 1.15);
          const hit = both > 0.56 ? 0.03 * Math.exp(-(both - 0.56) * 12) * cos((both - 0.56) * 30) : 0;
          const lean = clamp(far - L * 0.62, 0, 0.3) * five;
          w[C.hz] += lean * 0.5 * cos(way);
          w[C.hx] += lean * 0.5 * sin(way);
          w[C.hp] += lean * 0.6;
          w[C.cw] -= k * 0.22 * five;
          w[C.nw] = lerp(w[C.nw], way, five);
          const at = [w[s ? C.rx : C.lx], w[s ? C.ry : C.ly], w[s ? C.rz : C.lz]];
          b.handTo(s, sin(way) * (far + hit), high, cos(way) * (far + hit));
          [s ? C.rx : C.lx, s ? C.ry : C.ly, s ? C.rz : C.lz].forEach((h, i) => (w[h] = lerp(at[i], w[h], five)));
          this.say(s, 'open', [0, 1, 0.12], [sin(-way) * 0.4, 0.1, -1], 0);
        }
        break;
      }
      case Emote.point: {
        const way = clamp(angleBetween(p.yaw, p.aim), -1.1, 1.1);
        const tip = p.tilt;
        // Out fast, held, and once more: there!
        const out = snap(t - 0.2) - 0.24 * within(t, 1.0, 1.42, 0.16) - 0.12 * within(t, 0, 0.24, 0.1);
        // And a look back at the others: did you see?
        const back = within(t, 1.5, 2.15, 0.16);
        const flat = cos(tip);
        const [dx, dy, dz] = [sin(way) * flat, -sin(tip), cos(way) * flat];
        w[C.hw] += way * 0.25 + k * -0.12 * out;
        w[C.cw] += way * 0.3 - k * 0.34 * out;
        w[C.hz] += 0.1 * out;
        w[C.hy] -= 0.035 * out;
        w[C.hp] += 0.12 * out;
        w[C.cp] -= 0.35 * tip * -1 * 0.4;
        w[C.nw] = way * 0.95 + k * 0.95 * back;
        w[C.np] = lerp(tip * 0.7 + 0.05, 0, back);
        if (!killer && !p.lantern) hand(0.24, -0.8, -0.34, 1 - s);
        const from = f.shoulder[1] + 0.02;
        b.handTo(s, k * f.shoulder[0] * 0.62 + dx * L * 0.98 * out, from + dy * L * 0.98 * out - 0.1 * (1 - out), 0.07 + dz * L * 1.02 * out);
        w[EL] = 0.7;
        turnOf(INV, w[C.hp], w[C.hw], w[C.hr]).multiply(turnOf(TURN, w[C.cp], w[C.cw], w[C.cr])).invert();
        this.say(s, 'point', [0, 0, 1], [0.35, 1, 0], 0, step(0.05, 0.2, t));
        this.signs[s]!.ahead.set(dx, dy, dz).applyQuaternion(INV);
        break;
      }
      case Emote.come: {
        // The whole arm goes round three times: out in front, over the head and down at the side. This way, all of you!
        const turn = mine.rounds * softly(clamp((t - 0.08) / 2.2, 0, 1));
        const a = -PI / 2 + 2 * PI * turn;
        const [up, fore] = [sin(a), cos(a)];
        const on = step(0, 0.2, t) * (1 - step(2.2, 2.45, t));
        hand(0.4 + (mine.free === 'both' ? 0.25 : 0) + 0.2 * ((1 - fore) / 2) ** 2, 0.06 + 0.9 * (up > 0 ? mine.high : 1) * up, 0.22 + 0.49 * fore + 0.2 * fore * fore);
        w[EL] = 1.2;
        w[C.hz] += 0.045 * fore * on;
        w[C.hy] += 0.03 * up * on - 0.03 * on;
        w[C.hp] += 0.09 * fore * on;
        w[C.cp] += 0.12 * fore * on;
        w[C.cw] -= k * 0.2 * fore * on;
        w[C.cr] -= k * 0.13 * up * on;
        w[C.np] -= (0.08 + 0.14 * up) * on;
        w[C.nr] += k * 0.1 * up * on;
        // The other arm keeps the balance.
        if (!killer && !p.lantern) hand(0.3, -0.8, -0.3 * fore * on, 1 - s);
        this.say(s, 'open', [0.12, up, fore], [0, -fore, up], 0.12, step(0.05, 0.2, t) * (1 - step(2.25, 2.45, t)));
        this.carry(b, p, on, up);
        break;
      }
      case Emote.hush: {
        // Down a little, a finger on the lips, and held quite still: a head that turns makes it a no.
        const lean = within(t, 0.7, 2.2, 0.5);
        w[C.hy] -= 0.1;
        w[C.hp] += 0.16 + 0.07 * lean;
        w[C.cp] += 0.16 + 0.07 * lean;
        w[C.nw] = 0;
        w[C.np] = -0.1;
        w[C.nr] += k * 0.05;
        w[C.cp] += 0.5 * mine.stoop;
        this.lips(b, s, w[C.nw]);
        w[EL] = 1.1;
        this.say(s, 'point', [-0.1, 1, killer ? -0.2 : -0.06], [1, 0.1, 0.22], 0, step(0.04, 0.18, t));
        // The free arm pats the air: down, quiet.
        if (!killer && !p.lantern) {
          hand(0.62, -0.4 - 0.12 * sin(t * 6.5), 0.5, 1 - s);
          this.say(1 - s, 'open', [0.25, 0.12 - 0.18 * sin(t * 6.5), 1], [0, 1, 0], 0);
        }
        break;
      }
      case Emote.thumb: {
        const out = snap(t - 0.1);
        const nod = within(t, 0.5, 0.92, 0.18) + within(t, 1.0, 1.42, 0.18);
        hand(lerp(0.1, 0.66, out), 0.12 * out + 0.12 * nod - 0.3 * (1 - out), lerp(0.4, 0.62, out));
        w[EL] = 1;
        w[C.cw] -= k * 0.2 * out;
        w[C.hz] += 0.05 * out;
        w[C.hp] += 0.05;
        w[C.cp] -= 0.08 * out;
        w[C.np] += 0.32 * nod - 0.08;
        w[C.nr] += k * 0.12;
        settle(0.8);
        this.say(s, 'thumb', [-0.25, 0.08, 1], [1, 0.08, 0.2], 0, step(0.04, 0.18, t));
        this.carry(b, p, 1 - step(1.7, 2, t), nod);
        break;
      }
      case Emote.shiver: this.freeze(b, p); break;
      case Emote.sit: this.sit(b, p, time, breath); break;
      case Emote.dance: this.dance(b, p); break;
      case Emote.own: this.own(b); break;
    }
  }

  /** What is their own in a gesture that is made standing: the back, the legs and the other arm. */
  private carry(b: Stagehand, p: Player, much: number, swing: number): void {
    const { way: mine, killer, t } = this;
    const w = b.want;
    if (killer || much <= 0) return;
    w[C.cp] += mine.stoop * much;
    w[C.np] -= 0.7 * mine.stoop * much;
    const count = (t / BEAT) * 1.25;
    const on = much * step(0, 0.3, t);
    if (mine.legs === 'run') {
      for (const s of [0, 1]) {
        const up = max(0, sin(PI * (count * 1.4 + s))) * on;
        w[(s ? C.gx : C.fx) + 1] += 0.13 * up;
        w[s ? C.gp : C.fp] += 0.5 * up;
      }
      w[C.hy] += 0.02 * abs(sin(PI * count * 1.4)) * on;
    } else if (mine.legs === 'roll') {
      w[C.hx] += 0.05 * sin(PI * count * 0.6) * on;
      w[C.hr] += 0.06 * sin(PI * count * 0.6) * on;
      w[C.cr] -= 0.1 * sin(PI * count * 0.6 - 0.4) * on;
    } else if (mine.legs === 'bob') w[C.hy] -= 0.03 * sin(PI * count) ** 2 * on;
    this.jump(b, count, on);
    // Where the left one speaks for the picture's sake, the right one keeps out of it.
    if (!p.lantern && !this.left) this.other(b, 0, this.now === Emote.wave && mine.free === 'flex' ? 0.24 * much : much, count, swing);
  }

  /** Both feet off the ground, once a count. */
  private jump(b: Stagehand, count: number, much: number): void {
    if (this.way.legs !== 'jump') return;
    const w = b.want;
    const u = count % 1;
    const air = max(0, sin(PI * clamp((u - 0.25) / 0.6, 0, 1))) * much;
    // Down before it, and again when they land.
    w[C.hy] += 0.1 * air - 0.045 * (1 - step(0, 0.25, u) * (1 - step(0.8, 1, u))) * much;
    for (const s of [0, 1]) {
      w[(s ? C.gx : C.fx) + 1] += 0.1 * air;
      w[s ? C.gp : C.fp] += 0.5 * air;
    }
  }

  /** The arm that has nothing to say, in their own way. */
  private other(b: Stagehand, s: number, much: number, count: number, swing = 0): void {
    const { f, arm: L, way: mine } = this;
    if (!mine.free || much <= 0) return;
    const w = b.want;
    const k = s ? -1 : 1;
    const [h, EL] = [s ? C.rx : C.lx, s ? C.er : C.el];
    const was = [w[h], w[h + 1], w[h + 2]];
    let elbow = 1.2;
    const at = (out: number, up: number, ahead: number) => { w[h] = k * (f.shoulder[0] + out * L); w[h + 1] = f.shoulder[1] + up * L; w[h + 2] = f.shoulder[2] + ahead * L; };
    switch (mine.free) {
      case 'run': at(0.05, -0.42 + 0.12 * sin(PI * count), 0.34 + 0.26 * sin(PI * count)); elbow = 0.6; break;
      // The upper arm level, the fist beside the ear.
      case 'flex': at(0.36, 0.44 + 0.05 * sin(PI * count * 2), 0.06); elbow = 3; break;
      case 'hat': at(0.3, 0.42, 0.16); elbow = 1.6; break;
      case 'hip': b.handTo(s, k * (f.hip[0] + 0.13), f.waist - 0.02 + w[C.hy] - (f.waist - 0.06), 0.03); elbow = 3; break;
      case 'elbow': at(0.12, -0.42 + 0.14 * sin(2 * PI * count), 0.42); elbow = 0.9; break;
      case 'back': b.handTo(s, k * 0.07, f.waist + 0.03 + w[C.hy] - (f.waist - 0.06), -0.2); elbow = 2.4; break;
      // Two thumbs are better than one.
      case 'both':
        if (this.now === Emote.thumb) at(0.62, 0.1, 0.6);
        // All of you! The same round with this arm.
        else if (this.now === Emote.come) { const o = s ? C.lx : C.rx; w[h] = -w[o]; w[h + 1] = w[o + 1]; w[h + 2] = w[o + 2]; }
        else at(0.42 - 0.34 * swing, 0.86 + 0.06 * sin(2 * PI * count), 0.18); elbow = 1.5; break;
      case 'pocket': b.handTo(s, k * (f.hip[0] + 0.09), f.waist - 0.1 + w[C.hy] - (f.waist - 0.06), 0.1); elbow = 1.6; break;
    }
    was.forEach((v, i) => (w[h + i] = lerp(v, w[h + i], much)));
    w[EL] = lerp(w[EL], elbow, much);
    // A fist, with the thumb to the back.
    if (mine.free === 'flex' && much > 0.5) this.say(s, 'thumb', [-0.35, 1, 0], [1, 0.35, 0], 0, step(0.5, 0.8, much));
    if (mine.free !== 'both' || much < 0.5) return;
    if (this.now === Emote.come) {
      const from = this.signs[1 - s];
      if (from) this.say(s, 'open', [abs(from.ahead.x), from.ahead.y, from.ahead.z], [0, from.back.y, from.back.z], from.curl, from.much);
    } else if (this.now === Emote.thumb) this.say(s, 'thumb', [-0.25, 0.08, 1], [1, 0.08, 0.2], 0, 1);
    else this.say(s, 'open', [0.1 - 0.6 * swing, 1, 0.05], [0, 0.05, -1], 0.05);
  }

  /** A fist under the mouth, its finger across the lips, wherever the head has gone. */
  private lips(b: Stagehand, s: number, turn: number): void {
    const { f, killer } = this;
    const w = b.want;
    // A killer's fist is as big as his chin: it stays under it, so that the finger alone is before the mouth.
    const far = killer ? 0.38 : 0.3;
    turnOf(TURN, w[C.np], turn, w[C.nr]);
    const mouth = this.mouth?.();
    // The point below is an eighth of a metre over the bone the mouth is measured from.
    const at = new THREE.Vector3((s ? -1 : 1) * (killer ? -0.13 : 0.004), killer ? -0.24 : mouth ? mouth.y - 0.12 - FINGER : -0.118, mouth ? mouth.z + 0.13 : far).applyQuaternion(TURN);
    // The neck, from the hips up.
    const up = f.neck - f.waist - 0.06;
    turnOf(INV, w[C.hp], w[C.hw], w[C.hr]);
    const neck = new THREE.Vector3(0, up, 0).applyQuaternion(turnOf(TURN, w[C.cp], w[C.cw], w[C.cr])).add(new THREE.Vector3(0, 0.12, 0)).applyQuaternion(INV);
    b.handTo(s, neck.x + w[C.hx] + at.x, neck.y + w[C.hy] + at.y, neck.z + w[C.hz] + at.z);
  }

  /** Fists under the chin, hopping from one foot to the other, and at the end it is shaken off like a wet dog does. */
  private freeze(b: Stagehand, p: Player): void {
    const { f, t, arm: L, killer } = this;
    const w = b.want;
    const long = EMOTE_TIME[Emote.shiver];
    const on = step(0, 0.35, t) * (1 - step(long - 0.3, long, t));
    // Whole hops, so the last foot is down when it is over.
    const hop = (t / long) * HOPS * 2 * PI;
    const shed = within(t, 2.3, 3.2, 0.2);
    const cold = on * (1 - 0.6 * shed);
    const shake = sin(t * 19) * (0.55 + 0.45 * max(0, sin(t * 5.2))) * cold;
    const sway = sin(hop);
    const flap = sin((t - 2.3) * 21) * shed;
    w[C.hx] += -0.05 * sway * on + 0.004 * shake;
    w[C.hy] -= 0.12 * cold - 0.035 * abs(sway) * on;
    w[C.hr] -= 0.07 * sway * on;
    w[C.hp] += 0.2 * cold;
    w[C.cp] += 0.32 * cold;
    w[C.cr] += 0.1 * sway * cold;
    w[C.cw] += 0.3 * flap + 0.02 * shake;
    w[C.nw] = -0.42 * sin((t - 2.3) * 21 - 0.9) * shed + 0.02 * shake;
    w[C.np] = 0.06 * cold;
    w[C.nr] += 0.14 * flap - 0.05 * sway * cold;
    for (const s of [0, 1]) {
      const a = s ? C.gx : C.fx;
      const phase = hop - s * PI;
      const lift = max(0, sin(phase)) * step(0, 0.12, t) * (1 - step(long - 0.05, long, t));
      w[a + 1] += 0.13 * lift;
      w[s ? C.gp : C.fp] += 0.55 * lift;
      // Toes in: turned while that foot is in the air, and back in its last hop.
      const turned = step(0, PI, phase) * (1 - step(0, PI, phase - (HOPS - 1) * 2 * PI));
      w[s ? C.gw : C.fw] += (s ? 1 : -1) * 0.42 * turned;
    }
    const rub = 0.02 * sin(t * 15) * cold;
    for (const s of killer || p.lantern ? [0] : [0, 1]) {
      const h = s ? C.rx : C.lx;
      const to = [(s ? -1 : 1) * lerp(0.062, 0.2, shed), f.neck - 0.02 - 0.1 * shed + (s ? -rub : rub), L * (0.56 - 0.04 * shed)];
      to.forEach((v, i) => (w[h + i] = lerp(w[h + i], v, on)));
      w[s ? C.er : C.el] = lerp(0.7, 0.35, on);
    }
  }

  /** On the ground, legs stretched out, leaning back on the hands; now and then the palms go out to the warmth. */
  private sit(b: Stagehand, p: Player, time: number, breath: number): void {
    const { f, t, arm: L, killer } = this;
    const w = b.want;
    const leg = f.hip[1] - f.ankle[1];
    const down = step(0.05, 0.6, t);
    const under = f.waist - 0.06 - f.hip[1];
    w[C.hy] = 0.125 + under + (killer ? 0.05 : 0.035) + 0.12 * (1 - down);
    w[C.hz] = -leg * 0.42;
    const warm = step(0.45, 0.75, sin((t - 1.9) * 0.8)) * step(1.6, 2.2, t);
    w[C.hp] = lerp(-0.3, -0.12, warm) + 0.35 * (1 - down);
    w[C.hw] = 0.05;
    w[C.cp] = 0.42 + 0.02 * breath + 0.12 * (1 - down);
    w[C.cr] = 0.04 * sin(time * 0.5 + this.seed);
    // Into the flames, and now and then up at the others.
    const up = step(0.6, 0.8, sin(time * 0.45 + this.seed * 3));
    w[C.np] = lerp(0.2, -0.05, up) + 0.015 * breath;
    w[C.nw] = 0.5 * up * sin(time * 0.21 + this.seed);
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const a = s ? C.gx : C.fx;
      // Heels on the ground, toes up, one leg a little shorter than the other.
      w[a] = k * (f.ankle[0] + 0.03);
      w[a + 1] = lerp(f.ankle[1], 0.085, down);
      w[a + 2] = -leg * 0.42 + leg * lerp(0.6, s ? 0.97 : 0.9, down);
      // Lifted out in front of them, not pushed along the ground.
      w[a + 1] += this.rise(b, w[a], w[a + 2]) * down + 0.14 * (1 - step(0.4, 0.85, t));
      // Toes that cannot keep still.
      w[s ? C.gp : C.fp] = -1.05 * down + 0.13 * sin(time * 2.6 + s * 1.9) * step(-0.1, 0.5, sin(time * 0.7 + this.seed + s)) * down;
      w[s ? C.gw : C.fw] = k * 0.24;
      w[s ? C.er : C.el] = 0.8;
      const lamp = s === 1 && p.lantern;
      const weapon = s === 1 && killer;
      const rub = sin(time * 2.3 + s * 0.7) * 0.02;
      if (weapon) b.handTo(1, -(f.shoulder[0] + 0.14), 0.3, -leg * 0.42 + 0.26);
      else if (lamp) b.handTo(1, -(f.shoulder[0] + 0.15), 0.44, -leg * 0.42 + 0.24);
      else {
        // Hands flat on the ground beside and behind the hips, or palms to the fire.
        const [x, z] = [k * (f.shoulder[0] + 0.16), -leg * 0.42 - 0.12];
        b.handTo(s, k * lerp(f.shoulder[0] + 0.16, 0.13 + rub * 0.5, warm), lerp(0.075 + this.rise(b, x, z), w[C.hy] + 0.3 + rub, warm), -leg * 0.42 + lerp(-0.12, L * 0.95, warm));
        this.say(s, 'open', [lerp(0.5, 0.1, warm), lerp(-0.1, 0.9, warm), lerp(0.7, 0.4, warm)], [0, lerp(1, 0.35, warm), lerp(0.3, -0.95, warm)], 0.12, down);
      }
    }
    if (killer) {
      w[C.wp] = 0.25;
      w[C.ww] = -0.35;
      w[C.wr] = 0;
    }
  }

  /**
   * The one disco move everybody knows, done with great care: up to the stars, down to the other hip, eight times, then
   * the arms roll round each other for four, and the same with the other arm. Each count is a pose that is struck and held.
   */
  private dance(b: Stagehand, p: Player): void {
    const { f, t, arm: L, killer, way: mine } = this;
    const w = b.want;
    const count = this.beat / BEAT / mine.counts;
    const n = Math.floor(count);
    const u = count - n;
    const one = killer || p.lantern;
    // The slow dancers rest their free hand on the back or in a pocket.
    // Keep their wider arc clear of the hip as they swap sides.
    const lively = !killer && mine.counts === 1;
    const begun = step(0, 0.5, t);
    // Hits the pose before the middle of the count, a little past it and back.
    const hit = step(0, mine.counts > 1 ? 0.7 : 0.45, u) + 0.09 * sin(PI * clamp((u - 0.3) / 0.6, 0, 1)) ** 2;
    const rolls = (c: number) => (((c % 12) + 12) % 12 >= 8 ? 1 : 0);
    const sideOf = (c: number) => (one || Math.floor(c / 12) % 2 ? 0 : 1);
    const pose = (c: number) => {
      const k = sideOf(c) ? -1 : 1;
      if (rolls(c)) { const d = c % 2 ? 1 : -1; return [0.05 * d, -0.09 - 0.03 * ((c % 12) - 8 < 2 ? 1 : 0), 0.08 * d, -0.1 * d, 0.16 * d, 0.16, 0.12 * d, 0.12, 0]; }
      return c % 2
        ? [0.075 * k, -0.1, 0.14 * k, 0.12 * k, -0.42 * k, 0.24, -0.4 * k, 0.32, 0.1 * k]
        : [-0.075 * k, -0.045, -0.14 * k, -0.22 * k, 0.16 * k, -0.1, 0.42 * k, -0.24, -0.14 * k];
    };
    const [was, now] = [n ? pose(n - 1) : pose(0).map(() => 0), pose(n)];
    const [hx, hy, hr, cr, cw, cp, nw, np, nr] = now.map((v, i) => lerp(was[i], v, hit) * (i === 1 ? 1 : mine.big));
    const bob = 0.022 * sin(PI * u) ** 2 + (mine.legs === 'bob' ? 0.045 * sin(2 * PI * u) ** 2 : 0);
    w[C.hx] = hx * (lively ? 1.15 : 1);
    w[C.hy] = f.waist - 0.06 + hy * (f.waist / 0.65) * (lively ? 0.65 : 1) - bob;
    w[C.hp] = 0.04;
    w[C.hr] = hr;
    w[C.hw] = 0.35 * cw;
    w[C.cr] = cr * (lively ? 1.16 : 1);
    w[C.cw] = cw;
    w[C.cp] = cp + 0.05 + mine.stoop;
    w[C.nw] = nw;
    w[C.np] = np - 0.7 * mine.stoop + (mine.legs === 'bob' ? 0.16 * sin(2 * PI * u) : 0);
    w[C.nr] = nr;
    const rolling = lerp(n ? rolls(n - 1) : 0, rolls(n), step(0, 0.45, u));
    // A hop into the first pose, wherever the feet stood.
    const hop = 0.12 * (1 - step(0.14, 0.36, t));
    w[C.hy] += 0.4 * hop;
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const a = s ? C.gx : C.fx;
      // One foot after the other goes out to the side. From then on they stay there, and only the free heel comes up.
      const out = step(0.09 + 0.2 * s, 0.27 + 0.2 * s, t);
      const lifted = step(0.2 * s, 0.3 + 0.2 * s, t);
      const free = clamp(-hx * k * 13, 0, 1);
      const run = mine.legs === 'run' ? 1.5 * begun : 0;
      const march = max(rolling, run) * ((n + s) % 2 ? sin(PI * min(1, u / 0.7)) : 0);
      w[a] = k * (f.ankle[0] * 1.05 + (mine.legs === 'roll' ? 0.12 : 0.075 * mine.big) * out);
      w[a + 1] = f.ankle[1] + 0.1 * Math.sqrt(max(0, sin(PI * lifted))) + 0.07 * march + hop;
      w[a + 2] = 0;
      w[s ? C.gp : C.fp] = 0.42 * free * max(0, 1 - march) * begun + 0.3 * march;
      w[s ? C.gw : C.fw] = k * 0.3;
      if (s && one) continue;
      const EL = s ? C.er : C.el;
      const h = s ? C.rx : C.lx;
      const place = (c: number): [number, number, number] => {
        if (sideOf(c) !== s) return [0.1, -0.78, 0.04];
        // The Junkman's long arm would hit his barrel down there.
        return c % 2 ? (this.key === 'junkman' ? [-0.45, -0.5, 0.5] : lively ? [-0.48, -0.5, 0.53] : [-0.62, -0.72, 0.4]) : [0.5, 0.92 * mine.high, 0.16];
      };
      const [from, to] = [n ? place(n - 1) : [0.1, -0.9, 0.1], place(n)];
      const points = !rolls(n) && sideOf(n) === s;
      // In front of the body on its way across, never through it.
      const round = 0.3 * sin(PI * step(0, 0.45, u)) * (points ? 1 : 0);
      const at = to.map((v, i) => lerp(from[i], v, hit));
      const spin = count * 2 * PI * 1.5 + s * PI;
      const roll = [-(f.shoulder[0] - 0.05) / L, -0.32 + 0.2 * sin(spin), 0.62 + 0.16 * cos(spin)];
      [at[0], at[1], at[2] + round].forEach((v, i) => { at[i] = lerp(v, roll[i], rolling); });
      w[h] = k * (f.shoulder[0] + at[0] * L);
      w[h + 1] = f.shoulder[1] + at[1] * L;
      w[h + 2] = f.shoulder[2] + at[2] * L;
      w[EL] = lerp(points ? 0.9 : 2, 1.6, rolling);
      if (points && rolling < 0.5 && t > 0.12) {
        const down = n % 2 ? hit : 1 - hit;
        this.say(s, 'point', [lerp(0.5, -0.75, down), lerp(1, -1, down), 0.35 + 0.5 * sin(PI * clamp(down, 0, 1))], [0.2, 0.3, -1], 0, 1);
      }
    }
    if (!one && rolling < 1) this.other(b, sideOf(n) ? 0 : 1, begun * (1 - rolling), count);
    this.jump(b, count, begun);
    this.level(b);
  }

  /** How much higher the ground is there. Much higher or lower is no hill but an edge, or the sea under a boat. */
  private rise(b: Stagehand, x: number, z: number): number {
    const up = b.floor(x, z);
    return abs(up) > 0.35 ? 0 : up;
  }

  /** On a hill each foot stands as high as the ground is there, and the hips come down to the lower one. */
  private level(b: Stagehand): void {
    const w = b.want;
    const up = [C.fx, C.gx].map((a) => this.rise(b, w[a], w[a + 2]));
    [C.fx, C.gx].forEach((a, s) => (w[a + 1] += up[s]));
    w[C.hy] += min(0, up[0], up[1]);
  }

  /** One for each killer, slow enough to be unpleasant. The sounds in audio/acts.ts have the same beats. */
  private own(b: Stagehand): void {
    const { f, key } = this;
    const { t } = this;
    const long = EMOTE_TIME[Emote.own];
    const w = b.want;
    const n = f.neck;
    const on = within(t, 0, long, 0.5);
    if (key === 'fisherman') {
      // The hook comes up beside the hood and is looked at, goes slowly across at the height of a throat, and points at you.
      const drag = step(1.2, 2.6, t);
      const you = snap((t - 2.8) * 0.8);
      const show = 1 - step(0.8, 1.25, t);
      w[C.hp] += (0.04 + 0.06 * you) * on;
      w[C.hz] += 0.08 * you * on;
      w[C.cp] += 0.08 * on;
      w[C.cw] = lerp(lerp(0.12, -0.24, drag), 0.3, you) * on;
      w[C.np] = lerp(lerp(0.12, -0.18, drag), 0.1, you) * on;
      w[C.nr] = lerp(lerp(-0.24, 0.26, drag), 0.2, you) * on;
      w[C.nw] = -0.5 * show * on;
      const x = lerp(lerp(lerp(0.12, -0.42, drag), -0.52, show), -0.1, you);
      const y = lerp(lerp(n + 0.03 - 0.05 * sin(drag * PI), n + 0.24, show), n + 0.12, you);
      const z = lerp(lerp(0.42 + 0.04 * sin(drag * PI), 0.34, show), 0.72, you);
      w[C.rx] = lerp(w[C.rx], x, on);
      w[C.ry] = lerp(w[C.ry], y, on);
      w[C.rz] = lerp(w[C.rz], z, on);
      w[C.er] = lerp(1.6, 0.8, you);
      w[C.wp] = lerp(w[C.wp], lerp(lerp(-0.12, -1.35, show), -0.3, you), on);
      w[C.ww] = lerp(w[C.ww], lerp(lerp(lerp(1.5, 0.85, drag), 0.3, show), 0, you), on);
      w[C.wr] = lerp(w[C.wr], lerp(lerp(-1.45, 0, show), 0, you), on);
    } else if (key === 'clown') {
      // A deep bow, the free hand sweeping out from the heart, and he keeps looking at you.
      const bow = step(0.7, 1.4, t) * (1 - step(2.5, 3.5, t));
      const heart = step(0, 0.5, t) * (1 - step(0.7, 1.4, t));
      // At the bottom the head comes up and tips over, slowly.
      const stare = step(1.5, 2.0, t) * (1 - step(2.6, 3.5, t));
      w[C.hp] += 0.8 * bow - 0.07 * heart;
      w[C.cp] += 0.5 * bow - 0.1 * heart;
      w[C.hz] -= 0.12 * bow;
      w[C.hy] -= 0.05 * bow;
      w[C.np] = 0.42 * bow - 0.12 * heart - 0.95 * stare;
      w[C.nw] = 0;
      w[C.nr] = 0.1 * bow + 0.42 * stare;
      w[C.lx] = lerp(lerp(w[C.lx], -0.02, heart), 0.62, bow);
      w[C.ly] = lerp(lerp(w[C.ly], n - 0.24, heart), n - 0.3, bow);
      w[C.lz] = lerp(lerp(w[C.lz], 0.31, heart), 0.12, bow);
      w[C.el] = 1.1;
      w[C.rx] = lerp(w[C.rx], -0.5, bow);
      w[C.ry] = lerp(w[C.ry], n - 0.42, bow);
      w[C.rz] = lerp(w[C.rz], -0.02, bow);
      w[C.wp] = lerp(w[C.wp], -0.75, bow);
      w[C.ww] = lerp(w[C.ww], -2.5, bow);
      this.say(0, 'open', [1, lerp(0.1, -0.1, bow), 0.15], [0, lerp(0.2, -1, bow), lerp(1, 0.2, bow)], 0.15 + 0.2 * heart, on);
    } else {
      // The hammer goes up over his shoulder and comes down on the ground before him. Twice, slowly.
      const thump = (at: number) => ({ lift: step(at - 0.9, at - 0.35, t) * (1 - step(at - 0.13, at, t)), hit: t > at ? Math.exp(-(t - at) * 7) : 0 });
      const [a, c] = [thump(1.35), thump(2.35)];
      const [lift, hit] = [a.lift + c.lift, max(a.hit, c.hit)];
      w[C.hy] += (0.03 * lift - 0.05 * hit - 0.07 * (1 - lift)) * on;
      w[C.hp] += (0.2 - 0.26 * lift + 0.08 * hit) * on;
      w[C.cp] += (0.22 - 0.36 * lift + 0.08 * hit) * on;
      w[C.np] = (-0.12 + 0.1 * lift + 0.18 * hit) * on;
      w[C.nr] = (0.1 + 0.28 * step(2.7, 3.2, t)) * on;
      // One hand on the handle, beside him so the face stays free. The other hangs.
      const x = [w[C.rx], w[C.ry], w[C.rz]];
      b.handTo(1, lerp(-0.34, -0.5, lift), lerp(0.62, n + 0.12, lift), lerp(0.46, 0.2, lift));
      [C.rx, C.ry, C.rz].forEach((h, i) => (w[h] = lerp(x[i], w[h], on)));
      w[C.er] = 0.9;
      // Its head on the ground ahead, or up in the air, whatever the chest does.
      w[C.wp] = lerp(w[C.wp], lerp(0.62, -1.35, lift) - w[C.hp] - w[C.cp], on);
      w[C.ww] = lerp(w[C.ww], 0, on);
      w[C.wr] = lerp(w[C.wr], 0, on);
    }
  }
}
