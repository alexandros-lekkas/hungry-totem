/**
 * Your own hand while you emote, seen from the eye: up to wave, out to point, round to beckon. The arms themselves are
 * ownarms.ts, places are as there: +x right, +y up, -z ahead. The rest of the emotes are seen from outside (view.ts).
 */
import * as THREE from 'three';
import { EMOTE_TIME, Emote } from '../sim/emotes';
import type { Player } from '../sim/game';
import { step } from './motion';
import type { Reach } from './ownarms';
import type { SignKind } from './signs';

const { sin, cos, max, min, exp } = Math;
const FORE = new THREE.Vector3();
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Up from `a`, and down again until `b`. */
const pulse = (t: number, a: number, b: number) => step(a, lerp(a, b, 0.45), t) * (1 - step(lerp(a, b, 0.5), b, t));

export class OwnSigns {
  private emote = 0;
  private t = 0;
  /** 0: below the picture. 1: there. */
  private up = 0;

  /** Every frame. False when there is nothing to show. */
  update(p: Player, dt: number): boolean {
    const now = p.emote ?? 0;
    const hands = now >= Emote.wave && now <= Emote.thumb;
    if (hands && now !== this.emote) { this.emote = now; this.t = 0; }
    this.t += dt;
    const on = hands && this.t < EMOTE_TIME[now] - 0.22;
    this.up += ((on ? 1 : 0) - this.up) * (1 - exp(-(on ? 15 : 12) * dt));
    if (!hands && this.up < 0.03) this.emote = 0;
    return this.emote > 0;
  }

  /** Where the hand of this side is, or false when it has nothing to say. The lantern and the weapon stay where they are. */
  place(p: Player, side: number, to: Reach, near: number, five = 0): boolean {
    if (!this.emote || side !== (p.role === 'killer' || p.lantern ? 0 : 1)) return false;
    const k = side ? 1 : -1;
    const { t } = this;
    const low = (1 - this.up) * 0.55;
    const put = (x: number, y: number, ahead: number, way: [number, number, number], back: [number, number, number], sign: SignKind, fore?: [number, number, number], curl = 0) => {
      to.at.set(k * x * near, y - low, -ahead);
      to.ahead.set(k * way[0], way[1], -way[2]);
      to.back.set(k * back[0], back[1], -back[2]);
      to.sign = sign;
      to.curl = curl;
      to.fore = fore && FORE.set(k * fore[0], fore[1], -fore[2]);
    };
    const big = p.role === 'killer' ? 2 : 1;
    // Nobody holds a hand quite still. The beats are those that everybody else sees (emotes.ts).
    const breath = sin(t * 2.6) * step(0.3, 0.7, t);
    switch (this.emote) {
      case Emote.wave: {
        // From the elbow, and the hand follows a little late.
        const wag = (t: number) => sin(max(0, t - 0.3) * 7.4) * min(1, max(0, t - 0.22) * 5) * (1 - 0.6 * step(1.3, 2, t));
        const [swing, late] = [wag(t), wag(t - 0.05)];
        // Somebody close waves back: palm on palm, under the other's chin.
        put(lerp(0.25 + 0.06 * swing, -0.04, five), lerp(-0.115, -0.295, five), 0.5 * big, [(-0.1 + 0.3 * late) * (1 - five), 1, 0.12], [0, 0.12, -1], 'open', [lerp(-0.24 + 0.22 * swing, -0.3, five), 1, lerp(0.5, 0.9, five)]);
        break;
      }
      case Emote.point: {
        // Out, the wrist cocks, and once more: there!
        const cock = pulse(t, 0.92, 1.3);
        const out = 1 - exp(-9 * t) * cos(11 * t) - 0.6 * cock + 0.12 * pulse(t, 1.18, 1.6);
        put(0.17 + 0.004 * breath, -0.18 + 0.03 * cock + 0.005 * breath, (0.36 + 0.14 * out) * big, [-0.14, 0.16 + 0.5 * cock + 0.05 * breath, 1], [0.2, 1, -0.1], 'point', [-0.2, 0.55, 1]);
        break;
      }
      case Emote.come: {
        const n = min(2.999, max(0, t - 0.25) / 0.6);
        const pull = step(0.05, 0.5, n % 1) * (1 - step(0.62, 1, n % 1));
        // The palm is up, and only the hand and its fingers call.
        put(0.2, lerp(-0.2, -0.17, pull), lerp(0.5, 0.45, pull) * big, [-0.1, lerp(0.3, 0.75, pull), lerp(1, 0.6, pull)], [0.1, lerp(-1, -0.6, pull), lerp(0.3, 0.75, pull)], 'open', [-0.16, 0.6, 1], 0.1 + 0.5 * pull);
        break;
      }
      case Emote.hush: {
        // Twice towards the lips, never from side to side: that would be a no.
        const tap = pulse(t, 0.45, 0.85) + pulse(t, 0.95, 1.45);
        put(0.015, -0.2 + 0.014 * tap + 0.004 * breath, (0.37 - 0.04 * tap) * big, [-0.02, 1, -0.05 - 0.3 * tap - 0.04 * breath], [0.25, 0, 1], 'point', [-0.35, 1, 0.3]);
        break;
      }
      default: {
        const out = 1 - exp(-9 * max(0, t - 0.1)) * cos(11 * max(0, t - 0.1));
        const nod = pulse(t, 0.5, 0.92) + pulse(t, 1, 1.42);
        put(0.17, -0.15 + 0.035 * nod + 0.005 * breath, (0.36 + 0.1 * out) * big, [-0.4, 0.2 + 0.38 * nod + 0.05 * breath, 1], [1, 0.05, 0.4], 'thumb', [-0.3, 0.6, 1]);
      }
    }
    return true;
  }
}
