import { describe, expect, it } from 'vitest';
import { LONG } from './play';
import { buildIsland, dist, inRavine, isBlocked, landHeight, sizeFor, wayOut, type Vec2 } from '../src/sim/island';

/** Walks as somebody does who follows a sign: straight at it, a little aside where it is too steep or blocked, and back a few steps when stuck. */
function arrives(from: Vec2, to: Vec2, sign: (p: Vec2) => Vec2): boolean {
  let p = from;
  let [side, stuck, back] = [1, 0, 0];
  for (let n = 0; n < 900 && stuck < 60; n++) {
    if (dist(p, to) < 3) return true;
    const s = sign(p);
    const way = Math.atan2(s.x - p.x, s.z - p.z);
    const next = (back > 0 ? [1.2 * side, 1.8 * side, 2.4 * side] : [0, 0.5, -0.5, 1, -1])
      .map((a) => ({ x: p.x + Math.sin(way + a) * 0.5, z: p.z + Math.cos(way + a) * 0.5 }))
      .find((q) => landHeight(q.x, q.z) - landHeight(p.x, p.z) < 0.55 && !isBlocked(q.x, q.z));
    if (back > 0) back--;
    if (next) p = next;
    else [side, back, stuck] = [-side, 8, stuck + 1];
  }
  return false;
}

describe('a sign out of the ravine', () => {
  it('leads to somebody on the bank, where the straight line ends at the wall', () => {
    let [asked, straight, round] = [0, 0, 0];
    for (const map of LONG ? [3, 11, 24, 58, 77, 91, 105, 140, 200, 211] : [24, 58, 77]) {
      buildIsland(map, sizeFor(6));
      for (let i = 0, n = 0; i < 9000 && n < 30; i++) {
        const p = { x: ((i * 37) % 191) - 95, z: ((i * 71) % 187) - 93 };
        const to = { x: p.x + Math.sin(i * 2.4) * 19, z: p.z + Math.cos(i * 2.4) * 19 };
        if (!inRavine(p) || isBlocked(p.x, p.z) || isBlocked(to.x, to.z) || !wayOut(p, to)) continue;
        n++;
        asked++;
        if (arrives(p, to, () => to)) straight++;
        if (arrives(p, to, (q) => wayOut(q, to) ?? to)) round++;
      }
    }
    if (LONG) console.info(`asked ${asked}, straight ${straight}, by the sign ${round}`);
    expect(asked).toBeGreaterThan(30);
    expect(round).toBeGreaterThan(Math.max(asked * 0.3, straight * 2));
  });
});
