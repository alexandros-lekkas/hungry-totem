/** Which way an arm goes with a small thing in its hand. Only numbers: nothing here draws, so whatever only moves bodies may load it. */
import { GADGETS } from '../sim/gadgets';
import type { Player } from '../sim/game';
import { C, type Motion } from './motion';
import { HOLDS, type Hold } from './toyholds';

const NAMES = new Map<number, string>();
const kindOf = (n: number): string | undefined => {
  if (!NAMES.size) for (const [k, i] of Object.entries(GADGETS as Record<string, number>)) NAMES.set(i, k);
  return NAMES.get(n);
};
export const holdOf = (n: number): Hold | undefined => HOLDS[kindOf(n) ?? ''];

/** 0 is the left hand, 1 the right one, which has the lantern when it is out. */
export const toySide = (p: { lantern: boolean }): number => (p.lantern ? 0 : 1);
export const throws = (n: number): boolean => !!holdOf(n)?.throws;

const began = new Map<number, { n: number; at: number }>();
/** Seconds since it was switched on. Asked every picture, so that it notices. */
export function since(p: { id: number; using: number }, time: number): number {
  let b = began.get(p.id);
  if (!b || b.n !== p.using || b.at > time) began.set(p.id, (b = { n: p.using, at: time }));
  return time - b.at;
}

/** The arm others see. False for what has a way of its own. */
export function toyArm(m: Motion, p: Player, neck: number, time: number, beat: number): boolean {
  const how = holdOf(p.using);
  if (!how) return false;
  const s = toySide(p);
  const [x, y, z] = typeof how.hand === 'function' ? how.hand(p, time, since(p, time)) : how.hand;
  m.hand(s, (s ? -1 : 1) * x, neck + y + beat * 0.012, z);
  m.want[s ? C.er : C.el] = how.elbow ?? 0.7;
  return true;
}
