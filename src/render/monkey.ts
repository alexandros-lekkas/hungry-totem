/** The wind-up monkey (sim/monkey.ts): it trembles while it ticks, then hops and claps. */
import type * as THREE from 'three';
import { BEAT, PLAYS, plays } from '../sim/monkey';
import type { OnBelt } from './belt';
import { solid } from './things';

const { exp, max, min, sin } = Math;
/** Where its arms begin. */
const SHOULDER = [0.088, 0.24, 0.015] as const;
/** Twenty times a second is too few for a clap: between them each has a clock that runs on. */
const clocks = new WeakMap<THREE.Object3D, number>();

export const WORN: OnBelt = {
  make() {
    const body = solid('monkey');
    for (const s of [1, -1]) {
      const arm = solid('cymbal');
      arm.position.set(s * SHOULDER[0], SHOULDER[1], SHOULDER[2]);
      arm.rotation.y = s * 0.42;
      // The other side is the mirror image.
      arm.scale.x = s;
      body.add(arm);
    }
    return body;
  },
  belt: 0.62,
  play(i, thing, _dots, _camera, dt) {
    if (i.stuck <= 0) return;
    let left = (clocks.get(thing) ?? i.stuck) - dt;
    if (Math.abs(left - i.stuck) > 0.16) left = i.stuck;
    clocks.set(thing, left);
    const on = plays(i);
    // The clash falls on the moment the count passes a whole beat, then they fly apart.
    const t = 1 - (((left / BEAT) % 1) + 1) % 1;
    const open = on ? 0.12 + 1.05 * min(1, t * 5) * (1 - max(0, (t - 0.72) / 0.28) ** 2) : 0.5 + 0.06 * sin(left * 40);
    thing.children.forEach((arm, n) => arm.rotation.set(on ? -0.25 * open : 0, (n ? -1 : 1) * open, 0));
    if (!on) {
      // The nearer the moment, the more it shakes.
      thing.rotation.z += 0.03 * sin(left * 47) * (1 - min(1, (i.stuck - PLAYS) / 6));
      return;
    }
    const hop = exp(-t * 9);
    thing.position.y += 0.05 * sin(min(1, t * 3.2) * Math.PI);
    thing.rotation.z += 0.07 * sin(left * 8.4);
    thing.scale.set(1 + 0.05 * hop, 1 - 0.09 * hop, 1 + 0.05 * hop);
  },
};
