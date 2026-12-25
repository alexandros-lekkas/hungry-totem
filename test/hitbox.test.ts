/** What stands on the island is as wide and as high as it is drawn: nobody stops in the air, walks into a picture or stands above it. */
import { beforeAll, describe, expect, test, vi } from 'vitest';
import type * as THREE from 'three';
import { SOLIDS, SPOTS, buildIsland, floorHeight, gapTo, landHeight, sizeFor, type DecorKind } from '../src/sim/island';
import { addDecor } from '../src/sim/site';
import { HIGH, LOW, NEAR, compare, trisOf } from './drawnsolid';

const node = 'node:fs';
/** 8 cm, and what a picture in cells of 4 cm cannot tell. */
const FAR = NEAR + 0.05;
/** Leaves give way. The boards on a tree are climbed. Tent and wreck get their walls where they stand, in landmarks.ts. */
const NONE: DecorKind[] = ['bush', 'fern', 'flower', 'reeds', 'perch', 'bigtop', 'wreck'];
/** More than that only with a reason: metres in the air, metres into the picture, metres above or below the top. */
const MORE: Partial<Record<DecorKind, [air: number, through: number, top: number, why: string]>> = {
  dead: [0.16, 2.2, 1.8, 'twigs hang down, and break'],
  tree: [0.18, 0.35, 0.2, 'the tips of its roots'],
  jungle: [0.35, 0.3, 0.2, 'the tips of its roots, and the hollows between them'],
  bonfire: [0.35, 0.13, 0.5, 'the fire itself'],
  boulder: [0.25, 0.18, 0.27, 'a rough stone, round on top'],
  fallen: [0.3, 0.3, 0.2, 'between its roots'],
  tiki: [0.4, 0.3, 0.2, 'the round corners of his feet'],
  plane: [0.22, 0.2, 0.2, 'bent plates'],
  rowboat: [0.15, 0.13, 0.2, 'round at the bow'],
  umbrella: [FAR, FAR, 0.4, 'its cloth'],
  well: [FAR, FAR, 1.6, 'its roof'],
  mast: [0.5, 0.2, 0.2, 'open inside, but nobody gets in'],
  lighthouse: [0.13, 1, 0.2, 'rocks round its foot'],
};

let near: Record<string, () => THREE.BufferGeometry | THREE.Object3D>;
beforeAll(async () => {
  const { readFileSync } = (await import(/* @vite-ignore */ node)) as { readFileSync: (path: string) => Uint8Array };
  const any: unknown = new Proxy(function () { /* anything */ }, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : any), apply: () => any, construct: () => any as object, set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => any, width: 64, height: 64, style: {} }), addEventListener() { /* no */ }, documentElement: any, body: any });
  vi.stubGlobal('fetch', async (u: string) => ({ ok: true, arrayBuffer: async () => new Uint8Array(readFileSync('.' + u.replace(/^.*?\/src/, '/src').split('?')[0])).buffer }));
  const { SCENERY, thingsReady } = await import('../src/render/models');
  await thingsReady;
  near = Object.fromEntries(Object.entries(SCENERY).map(([kind, s]) => [kind, () => s.near()]));
  buildIsland(2, sizeFor(5));
}, 60000);

describe('what is drawn is what one bumps into', () => {
  test('every kind of thing', () => {
    const wrong: string[] = [];
    for (const kind of Object.keys(near) as DecorKind[]) {
      if (NONE.includes(kind)) continue;
      const before = SOLIDS.length;
      addDecor(kind, 0, 0, 1, 0, 0);
      const solids = SOLIDS.splice(before);
      const tris = trisOf(near[kind]());
      let r = 0.6;
      for (let i = 0; i < tris.length; i += 3) if (tris[i + 1] < 2.5) r = Math.max(r, Math.abs(tris[i]), Math.abs(tris[i + 2]));
      r += 0.3;
      const f = compare(tris, solids, 0, [-r, -r, r, r]);
      const [air, through, top] = MORE[kind] ?? [FAR, FAR, 0.2];
      const say = (what: string, m: number, at?: number[]) => wrong.push(`${kind}: ${what} ${m.toFixed(2)} m${at ? ` at ${at.map((v) => v.toFixed(1)).join(', ')}` : ''}`);
      if (f.air > air) say('stops in the air', f.air, f.airAt);
      if (f.through > through) say('walks into the picture', f.through, f.throughAt);
      if (Math.abs(f.top) > top) say('feet beside the top by', f.top);
    }
    expect(wrong).toEqual([]);
  }, 60000);

  test('every block of the houses', () => {
    const wrong = new Set<string>();
    for (const map of [2, 5]) {
      buildIsland(map, sizeFor(8));
      for (const s of SPOTS) {
        const round = SOLIDS.filter((o) => Math.hypot(o.x - s.x, o.z - s.z) < 40);
        const [ss, sc] = [Math.sin(s.turn), Math.cos(s.turn)];
        for (const b of s.blocks) {
          // Ropes, bottles and handles: too thin to stop anybody.
          if (Math.max(b.hx, b.hz) < 0.15 || Math.min(b.hx, b.hz) < 0.04 || b.hy < 0.06) continue;
          const [bs, bc] = [Math.sin(b.turn), Math.cos(b.turn)];
          const [nx, nz] = [Math.ceil(b.hx / 0.12), Math.ceil(b.hz / 0.12)];
          const [low, top] = [s.y + b.y - b.hy, s.y + b.y + b.hy];
          let [worst, bad, all] = [0, 0, 0];
          for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
            const [lx, lz] = [((i / nx) * 2 - 1) * b.hx, ((j / nz) * 2 - 1) * b.hz];
            const [x, z] = [b.x + lx * bc + lz * bs, b.z - lx * bs + lz * bc];
            const [wx, wz] = [s.x + x * sc + z * ss, s.z - x * ss + z * sc];
            const floor = Math.max(landHeight(wx, wz), floorHeight(wx, wz, low + 0.05, 0.05));
            all++;
            if (top < floor + LOW + NEAR || low > floor + HIGH - 0.1 || floor < -0.5) continue;
            let gap = 9;
            for (const o of round) if (o.y1 > floor + LOW && o.y0 < floor + HIGH) gap = Math.min(gap, gapTo(o, wx, wz));
            worst = Math.max(worst, gap);
            if (gap > FAR + 0.05) bad++;
          }
          if (bad > all * 0.2) wrong.add(`${s.kind}: one walks ${worst.toFixed(2)} m into the block at ${[b.x, b.y, b.z].map((v) => v.toFixed(1)).join(', ')} (${[b.hx, b.hy, b.hz].map((v) => (v * 2).toFixed(2)).join(' x ')}, ${b.color})`);
        }
      }
    }
    expect([...wrong]).toEqual([]);
  }, 60000);
});
