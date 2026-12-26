/** The flare: the tube, and the red star it sends up (sim/flare.ts). */
import * as THREE from 'three';
import { HANGS, burns, shut, starOf } from '../sim/flare';
import type { Item } from '../sim/game';
import type { OnBelt } from './belt';
import { Shape, look } from './particles';
import { solid } from './things';
import { PLAIN } from './surface';

const { max, min, random, sin } = Math;
const rnd = (a: number, b: number) => a + random() * (b - a);
const RED = new THREE.Color('#ff3b22');
const CORE = look(Shape.glow, '#ffd9b8', { bright: 2.4, life: [0.05, 0.08], size: [0.7, 0.9], grow: 0.7, glow: 1, lit: 0 });
const BLAZE = look(Shape.glow, '#ff3214', { bright: 1.8, life: [0.08, 0.12], size: [2.6, 3], grow: 0.8, glow: 1, lit: 0, haze: 0.5 });
const DRIP = look(Shape.line, '#ff9a5c', { bright: 1.7, life: [0.7, 1.5], size: [0.03, 0.055], drag: 0.6, gravity: 6, stretch: 0.3, glow: 1, lit: 0 });
const SMOKE = look(Shape.smoke, '#c9574a', { alpha: 0.2, life: [2.6, 4.2], size: [0.35, 0.6], grow: 4, drag: 0.4, gravity: -0.2, lit: 0.2, glow: 0.35 });

/** It bursts brighter than it stays, and gutters at the end. */
const heat = (left: number, inside: boolean): number => (inside ? min(1, left * 2) : min(1, left / 3 + 0.1) * (1 + max(0, 1 - (HANGS - left) * 2)));

let [smoke, drips] = [0, 0];
/** Twenty times a second is too few for something that shoots up: between them its clock runs on here. */
const clocks = new Map<number, number>();
const smooth = (i: Item): Item => ({ ...i, stuck: clocks.get(i.id) ?? i.stuck });
export const WORN: OnBelt = {
  make: () => solid('flare'),
  belt: 0.78,
  play(item, _thing, dots, camera, dt, time) {
    if (item.stuck <= 0) return void clocks.delete(item.id);
    const left = (clocks.get(item.id) ?? item.stuck) - dt;
    clocks.set(item.id, Math.abs(left - item.stuck) > 0.16 || left <= 0 ? item.stuck : left);
    const i = smooth(item);
    const s = starOf(i, time);
    const far = camera.position.distanceTo(s as THREE.Vector3);
    const climbs = !burns(i);
    const much = climbs ? 0.45 : heat(i.stuck, shut(i));
    // Far away it stays as large as a thing one notices.
    const size = (shut(i) ? 0.4 : 1) * (0.8 + min(6, far * 0.032));
    dots.pin(BLAZE, s.x, s.y, s.z, size * much * (0.9 + 0.1 * sin(time * 31)), min(1, much), rnd(0, 6));
    dots.pin(CORE, s.x, s.y, s.z, size * (0.7 + 0.3 * much), 1, rnd(0, 6));
    if (far > 130) return;
    const many = PLAIN ? 0.4 : 1;
    smoke += dt * (climbs || shut(i) ? 26 : 5) * many;
    for (; smoke > 1; smoke--) dots.spawn(SMOKE, s.x + rnd(-0.1, 0.1), s.y, s.z + rnd(-0.1, 0.1), rnd(-0.3, 0.3), climbs ? -1 : 0.6, rnd(-0.3, 0.3));
    drips += dt * (climbs ? 60 : 16) * many;
    for (; drips > 1; drips--) dots.spawn(DRIP, s.x, s.y, s.z, rnd(-1.4, 1.4), rnd(-1, 1.5), rnd(-1.4, 1.4));
  },
  light(item, time) {
    if (!burns(item)) return undefined;
    const i = smooth(item);
    const much = heat(i.stuck, shut(i)) * (0.9 + 0.06 * sin(time * 31) + 0.04 * sin(time * 47 + 1));
    const s = starOf(i, time);
    // What lights the ground hangs lower than what one sees, or it would be too far off for a lamp.
    const y = shut(i) ? s.y : min(s.y, i.y + 16);
    return { ...s, y, color: RED, power: (shut(i) ? 60 : 1300) * much, reach: shut(i) ? 14 : 44, mist: shut(i) ? 0 : 0.6 * much };
  },
};
