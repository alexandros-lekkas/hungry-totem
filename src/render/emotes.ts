/**
 * What a body does while it emotes. Like everything in motion.ts it only writes the wanted pose: the blending in and
 * out, the planted feet and the limbs that keep their length are motion.ts and person.ts.
 * Heights and reaches are measured in this body's own arm, so the same words work for a child and for the hermit.
 */
import * as THREE from 'three';
import { Emote } from '../sim/emotes';
import { clamp } from '../sim/island';
import { angleBetween } from '../sim/move';
import type { Player } from '../sim/game';
import type { Frame } from './outfits';
import type { Sign, SignKind } from './signs';
import { C, step } from './motion';

const { sin, cos, max, min, abs, hypot, PI } = Math;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 outside, 1 between, with soft ends. */
const within = (t: number, a: number, b: number, soft: number) => step(a, a + soft, t) * (1 - step(b - soft, b, t));
/** Past the mark and back: the snap at the end of a gesture. */
const snap = (t: number) => (t <= 0 ? 0 : 1 - Math.exp(-9 * t) * cos(11 * t));

/** What Acting may ask of the body. */
export interface Stagehand {
  readonly want: Float32Array;
  /** Puts a hand somewhere measured from the ground under the body, whatever the chest does. */
  handTo(side: number, x: number, y: number, z: number): void;
  /** A place on a body standing straight, moved with the hips. */
  onHips(at: number, x: number, y: number, z: number): void;
}

const INV = new THREE.Quaternion();
const TURN = new THREE.Quaternion();
const E = new THREE.Euler();
const turnOf = (q: THREE.Quaternion, x: number, y: number, z: number) => q.setFromEuler(E.set(x, y, z, 'YXZ'));

/** From the middle of the fist to the tip of the finger, less what lies over the lips. */
const FINGER = 0.11;

export class Acting {
  /** Which one, and for how long. */
  now = 0;
  t = 0;
  /** What each hand says, left and right. Empty when nothing is going on. */
  readonly signs: (Sign | undefined)[] = [undefined, undefined];
  private spare: Sign[] = [];
  private arm: number;
  /** Where the mouth is, from the head's bone: on every body somewhere else (faces.ts). */
  mouth?: () => { y: number; z: number };
  private seed = Math.random() * 9;

  constructor(private f: Frame, private key: string, private killer: boolean) {
    this.arm = hypot(f.elbow[0] - f.shoulder[0], f.elbow[1] - f.shoulder[1], f.elbow[2] - f.shoulder[2]) + hypot(f.hand[0] - f.elbow[0], f.hand[1] - f.elbow[1], f.hand[2] - f.elbow[2]);
  }

  /** Those that use the feet too are a way of being, not something the arms do. */
  static whole(p: Player): '' | 'sit' | 'dance' {
    return p.emote === Emote.sit ? 'sit' : p.emote === Emote.dance ? 'dance' : '';
  }

  /** Call every frame. */
  follow(p: Player, dt: number): void {
    const emote = p.emote ?? 0;
    this.t = emote === this.now ? this.t + dt : 0;
    this.now = emote;
    if (this.signs[0] || this.signs[1]) this.signs.fill(undefined);
  }

  /** An open hand, palm up, whatever else they do. */
  palm(side: number, much: number): void {
    this.say(side, 'open', [0.8, 0.15, 0.6], [0, -1, 0.2], 0.1, much);
  }

  /** An open hand that shows its palm to whoever stands before them. */
  show(side: number, much: number): void {
    this.say(side, 'open', [0.1, 1, 0.05], [0, 0.05, -1], 0.05, much);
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
    const { t, f, arm: L, killer } = this;
    const w = b.want;
    const s = killer || p.lantern ? 0 : 1;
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
        // Up, three slow swings from the elbow, the last one smaller.
        const beat = max(0, t - 0.3) * 7.4;
        const wide = min(1, max(0, t - 0.22) * 5) * (1 - 0.6 * step(1.3, 2, t));
        const swing = sin(beat) * wide;
        hand(0.56 + 0.17 * swing, 0.8 - 0.07 * abs(swing), 0.22);
        w[EL] = 1.5;
        settle(1);
        w[C.cr] -= k * 0.03 * swing;
        w[C.nr] += k * (0.13 - 0.05 * swing);
        w[C.np] -= 0.05;
        this.say(s, 'open', [0.1 + 0.55 * swing, 1, 0.05], [0, 0.05, -1], 0.05);
        break;
      }
      case Emote.point: {
        const way = clamp(angleBetween(p.yaw, p.aim), -1.1, 1.1);
        const tip = p.tilt;
        // Out fast, held, and once more: there!
        const out = snap(t - 0.12) - 0.16 * within(t, 1.0, 1.45, 0.16);
        const flat = cos(tip);
        const [dx, dy, dz] = [sin(way) * flat, -sin(tip), cos(way) * flat];
        w[C.hw] += way * 0.25 + k * -0.12 * out;
        w[C.cw] += way * 0.3 - k * 0.34 * out;
        w[C.hz] += 0.05 * out;
        w[C.hp] += 0.07 * out;
        w[C.cp] -= 0.35 * tip * -1 * 0.4;
        w[C.nw] = way * 0.95;
        w[C.np] = tip * 0.7 + 0.05;
        const from = f.shoulder[1] + 0.02;
        b.handTo(s, k * f.shoulder[0] * 0.62 + dx * L * 0.98 * out, from + dy * L * 0.98 * out - 0.1 * (1 - out), 0.07 + dz * L * 1.02 * out);
        w[EL] = 0.7;
        turnOf(INV, w[C.hp], w[C.hw], w[C.hr]).multiply(turnOf(TURN, w[C.cp], w[C.cw], w[C.cr])).invert();
        this.say(s, 'point', [0, 0, 1], [0.35, 1, 0], 0, step(0.05, 0.2, t));
        this.signs[s]!.ahead.set(dx, dy, dz).applyQuaternion(INV);
        break;
      }
      case Emote.come: {
        // Three scoops with the whole arm, palm up.
        const round = max(0, t - 0.25) / 0.6;
        const n = min(2.999, round);
        const u = n - Math.floor(n);
        const pull = step(0.05, 0.5, u) * (1 - step(0.62, 1, u));
        hand(0.12 - 0.02 * pull, lerp(0.02, 0.16, pull), lerp(0.94, 0.5, pull));
        w[EL] = 0.55;
        w[C.hz] -= 0.03 * pull;
        w[C.hp] += 0.06 - 0.09 * pull;
        w[C.cw] -= k * (0.2 - 0.16 * pull);
        w[C.np] += 0.04 - 0.16 * pull;
        w[C.nr] -= k * 0.06;
        settle(0.5);
        this.say(s, 'open', [-0.1, lerp(0.35, 1, pull), lerp(1, -0.25, pull)], [0.1, lerp(-1, -0.1, pull), lerp(0.35, 1, pull)], lerp(0.1, 0.85, pull));
        break;
      }
      case Emote.hush: {
        // Down a little, a finger on the lips, and held quite still: a head that turns makes it a no.
        const lean = within(t, 0.7, 2.2, 0.5);
        w[C.hy] -= 0.045;
        w[C.hp] += 0.1 + 0.05 * lean;
        w[C.cp] += 0.12 + 0.05 * lean;
        w[C.nw] = 0;
        w[C.np] = 0.04;
        w[C.nr] += k * 0.05;
        this.lips(b, s, w[C.nw]);
        w[EL] = 1.1;
        this.say(s, 'point', [-0.1, 1, -0.06], [1, 0.1, 0.22], 0, step(0.04, 0.18, t));
        // The free arm pats the air: down, quiet.
        if (!killer && !p.lantern) hand(0.34, -0.72 - 0.06 * sin(t * 6), 0.5, 1 - s);
        break;
      }
      case Emote.thumb: {
        const out = snap(t - 0.1);
        const nod = within(t, 0.55, 1.05, 0.2);
        hand(0.5, -0.12 * out + 0.07 * nod - 0.2 * (1 - out), 0.76 * out);
        w[EL] = 1;
        w[C.cw] -= k * 0.2 * out;
        w[C.hp] += 0.03;
        w[C.np] += 0.2 * nod - 0.04;
        w[C.nr] += k * 0.12;
        settle(0.8);
        this.say(s, 'thumb', [-0.25, 0.08, 1], [1, 0.08, 0.2], 0, step(0.04, 0.18, t));
        break;
      }
      case Emote.shiver: {
        // Arms wrapped tight, knees together, shaking in fits, head pulled in.
        const fit = 0.55 + 0.45 * max(0, sin(t * 5.2));
        const shake = sin(t * 19) * fit;
        w[C.hy] -= 0.13 + 0.003 * shake;
        w[C.hx] += 0.006 * shake;
        w[C.hp] += 0.2;
        w[C.cp] += 0.3;
        w[C.cw] += 0.015 * sin(t * 17) * fit;
        w[C.fx] -= 0.03;
        w[C.gx] += 0.03;
        w[C.fw] = -0.2;
        w[C.gw] = 0.2;
        w[C.nw] = 0.015 * shake;
        w[C.np] = 0.2;
        w[C.nr] += 0.01 * shake;
        const rub = 0.06 * sin(t * 9);
        for (const side of killer ? [0] : p.lantern ? [0] : [0, 1]) {
          const h = side ? C.rx : C.lx;
          w[h] = (side ? -1 : 1) * (f.shoulder[0] * -0.8);
          w[h + 1] = f.shoulder[1] - L * (0.16 - (side ? -rub : rub) + (side ? 0.16 : 0));
          w[h + 2] = L * (side ? 0.5 : 0.56);
          w[side ? C.er : C.el] = 0.9;
        }
        if (p.lantern && !killer) { w[C.rx] = -(f.shoulder[0] + 0.03) + 0.006 * shake; w[C.ry] -= 0.02; w[C.rz] += 0.02 + 0.006 * shake; }
        break;
      }
      case Emote.sit: this.sit(b, p, time, breath); break;
      case Emote.dance: this.dance(b, p); break;
      case Emote.own: this.own(b); break;
    }
  }

  /** A fist under the mouth, its finger across the lips, wherever the head has gone. */
  private lips(b: Stagehand, s: number, turn: number): void {
    const { f, killer } = this;
    const w = b.want;
    const far = killer ? 0.32 : 0.3;
    turnOf(TURN, w[C.np], turn, w[C.nr]);
    const mouth = this.mouth?.();
    // The point below is an eighth of a metre over the bone the mouth is measured from.
    const at = new THREE.Vector3((s ? -1 : 1) * (mouth ? 0.015 : 0.035), killer ? -0.13 : mouth ? mouth.y - 0.12 - FINGER : -0.085, mouth ? mouth.z + 0.13 : far).applyQuaternion(TURN);
    // The neck, from the hips up.
    const up = f.neck - f.waist - 0.06;
    turnOf(INV, w[C.hp], w[C.hw], w[C.hr]);
    const neck = new THREE.Vector3(0, up, 0).applyQuaternion(turnOf(TURN, w[C.cp], w[C.cw], w[C.cr])).add(new THREE.Vector3(0, 0.12, 0)).applyQuaternion(INV);
    b.handTo(s, neck.x + w[C.hx] + at.x, neck.y + w[C.hy] + at.y, neck.z + w[C.hz] + at.z);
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
    const warm = step(0.45, 0.75, sin((t - 4.6) * 0.8)) * step(4, 4.6, t);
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
      w[s ? C.gp : C.fp] = -1.05 * down;
      w[s ? C.gw : C.fw] = k * 0.24;
      w[s ? C.er : C.el] = 0.8;
      const lamp = s === 1 && p.lantern;
      const weapon = s === 1 && killer;
      const rub = sin(time * 2.3 + s * 0.7) * 0.02;
      if (weapon) b.handTo(1, -(f.shoulder[0] + 0.14), 0.3, -leg * 0.42 + 0.26);
      else if (lamp) b.handTo(1, -(f.shoulder[0] + 0.15), 0.44, -leg * 0.42 + 0.24);
      else {
        // Hands flat on the ground beside and behind the hips, or palms to the fire.
        b.handTo(s, k * lerp(f.shoulder[0] + 0.16, 0.13 + rub * 0.5, warm), lerp(0.075, w[C.hy] + 0.3 + rub, warm), -leg * 0.42 + lerp(-0.12, L * 0.95, warm));
        this.say(s, 'open', [lerp(0.5, 0.1, warm), lerp(-0.1, 0.9, warm), lerp(0.7, 0.4, warm)], [0, lerp(1, 0.35, warm), lerp(0.3, -0.95, warm)], 0.12, down);
      }
    }
    if (killer) {
      w[C.wp] = 0.25;
      w[C.ww] = -0.35;
      w[C.wr] = 0;
    }
  }

  /** Two steps to a side and back, a hip, a tired little shuffle. Eight counts, then the other way. */
  private dance(b: Stagehand, p: Player): void {
    const { f, t, arm: L, killer } = this;
    const w = b.want;
    const count = t / 0.52;
    const n = Math.floor(count);
    const u = count - n;
    // Four counts to the left, four back: step, together, step, tap.
    const wide = killer ? 0.13 : 0.12;
    const place = (c: number, s: number) => {
      const bar = Math.floor(c / 4);
      const beat = ((c % 4) + 4) % 4;
      const way = bar % 2 ? -1 : 1;
      const base = way > 0 ? -1 : 1;
      const lead = way > 0 ? 0 : 1;
      const mine = s === lead ? (beat >= 2 ? 2 : beat >= 0 ? 1 : 0) : beat >= 3 ? 2 : beat >= 1 ? 1 : 0;
      return (base + way * mine) * wide;
    };
    const from = [0, 1].map((s) => (n === 0 ? 0 : place(n - 1, s)));
    const to = [0, 1].map((s) => place(n, s));
    if (n === 0) { from[0] = from[1] = 0; }
    const go = step(0, 0.62, u);
    const at = [0, 1].map((s) => lerp(from[s], to[s], go));
    const mid = (at[0] + at[1]) / 2;
    const way = Math.floor(count / 4) % 2 ? -1 : 1;
    const bob = cos(u * PI * 2);
    const groove = sin(count * PI);
    w[C.hx] = mid + 0.05 * groove;
    w[C.hy] = f.waist - 0.06 - 0.06 + 0.03 * bob;
    w[C.hp] = 0.04;
    w[C.hr] = 0.17 * groove;
    w[C.hw] = 0.2 * way * step(0, 1, min(1, count % 4)) + 0.1 * sin(count * PI * 0.5);
    w[C.cr] = -0.26 * groove;
    w[C.cw] = -0.26 * sin(count * PI * 0.5);
    w[C.cp] = 0.09 + 0.05 * bob;
    w[C.nr] = 0.13 * sin(count * PI + 0.7);
    w[C.np] = 0.05 + 0.08 * cos(u * PI * 2 - 0.6);
    w[C.nw] = 0.16 * way;
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const a = s ? C.gx : C.fx;
      const moves = abs(to[s] - from[s]) > 0.01;
      w[a] = k * f.ankle[0] * 1.05 + at[s];
      w[a + 1] = f.ankle[1] + (moves ? sin(min(1, u / 0.62) * PI) * 0.05 : 0);
      w[a + 2] = 0;
      w[s ? C.gp : C.fp] = moves ? 0.3 * sin(min(1, u / 0.62) * PI) : max(0, 0.18 * -groove * k);
      w[s ? C.gw : C.fw] = k * 0.22;
      if ((s === 1 && p.lantern) || (s === 1 && killer)) continue;
      // Elbows bent, one hand up as the other goes down.
      const swing = sin(count * PI + (s ? PI : 0));
      const h = s ? C.rx : C.lx;
      w[h] = k * (f.shoulder[0] + L * (0.42 + 0.1 * swing));
      w[h + 1] = f.shoulder[1] + L * (0.16 + 0.5 * swing);
      w[h + 2] = L * (0.42 - 0.08 * swing);
      w[s ? C.er : C.el] = 1.5;
      this.say(s, 'open', [0.25, 1, 0.1], [0.2, 0.05, -1], 0.35);
    }
  }

  /** One for each killer, slow enough to be unpleasant. */
  private own(b: Stagehand): void {
    const { f, t, key } = this;
    const w = b.want;
    const n = f.neck;
    const on = within(t, 0, 3.4, 0.45);
    if (key === 'fisherman') {
      // The hook comes up and goes slowly across, at the height of a throat.
      const drag = step(0.75, 2.35, t);
      const flick = within(t, 2.3, 2.75, 0.18);
      w[C.hp] += 0.04 * on;
      w[C.cp] += 0.08 * on;
      w[C.cw] = lerp(0.12, -0.2, drag) * on;
      w[C.np] = lerp(0.12, -0.14, drag) * on;
      w[C.nr] = lerp(-0.2, 0.22, drag) * on;
      w[C.nw] = 0;
      w[C.rx] = lerp(w[C.rx], lerp(0.12, -0.42, drag) - 0.1 * flick, on);
      w[C.ry] = lerp(w[C.ry], n + 0.03 - 0.05 * sin(drag * PI) - 0.1 * flick, on);
      w[C.rz] = lerp(w[C.rz], 0.42 + 0.04 * sin(drag * PI), on);
      w[C.er] = 1.6;
      w[C.wp] = lerp(w[C.wp], -0.12, on);
      w[C.ww] = lerp(w[C.ww], lerp(1.5, 0.85, drag), on);
      w[C.wr] = lerp(w[C.wr], -1.45, on);
    } else if (key === 'clown') {
      // A deep bow, the free hand sweeping out from the heart, and he keeps looking at you.
      const bow = step(0.45, 1.1, t) * (1 - step(2.15, 2.85, t));
      const heart = step(0, 0.35, t) * (1 - step(0.5, 1.05, t));
      w[C.hp] += 0.72 * bow - 0.05 * heart;
      w[C.cp] += 0.36 * bow - 0.08 * heart;
      w[C.hz] -= 0.12 * bow;
      w[C.hy] -= 0.05 * bow;
      w[C.np] = 0.3 * bow - 0.12 * heart;
      w[C.nw] = 0;
      w[C.nr] = 0.16 * bow;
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
      const thump = (at: number) => ({ lift: step(at - 0.75, at - 0.22, t) * (1 - step(at - 0.12, at, t)), hit: t > at ? Math.exp(-(t - at) * 7) : 0 });
      const [a, c] = [thump(1.05), thump(2.35)];
      const [lift, hit] = [a.lift + c.lift, max(a.hit, c.hit)];
      w[C.hy] += (0.03 * lift - 0.05 * hit - 0.07 * (1 - lift)) * on;
      w[C.hp] += (0.2 - 0.26 * lift + 0.08 * hit) * on;
      w[C.cp] += (0.22 - 0.36 * lift + 0.08 * hit) * on;
      w[C.np] = (-0.12 + 0.1 * lift + 0.18 * hit) * on;
      w[C.nr] = 0.1 * on;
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
