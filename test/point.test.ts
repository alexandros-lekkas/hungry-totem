/** The people of the camp, the character picker and the album are made up by stage.ts, not by a match: every emote must find all it reads, or one bad number blackens the whole picture. */
import { beforeAll, expect, it, vi } from 'vitest';
import type * as THREE from 'three';
import { EMOTES } from '../src/sim/emotes';
import { bodies } from './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
Object.assign(globalThis, { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) });
const { Actor } = await import('../src/render/stage');
const { makeBody, bodiesReady } = await import('../src/render/person');

const ALL = ['0', '1', '2', '3', '4', '5', '6', '7', 'fisherman', 'clown', 'hermit', 'junkman'];
const PLACE = { turn: 0.4, out: (x: number, y: number, z: number, to: THREE.Vector3) => to.set(x, y, z) };

beforeAll(async () => {
  await bodies();
  ALL.forEach((k) => makeBody(k));
  for (let i = 0; !bodiesReady(); i++) if (i > 500) throw new Error('no bodies'); else await new Promise((r) => setTimeout(r, 20));
});

it('whatever somebody in the camp does, every bone stays somewhere', () => {
  const wrong: string[] = [];
  for (const key of ALL) for (const lantern of [true, false]) {
    const a = new Actor(PLACE as never, key, [1, 0], 0, lantern, 3);
    const { bones } = a.person as unknown as { bones: THREE.Bone[] };
    let time = 0;
    EMOTES.forEach((name, n) => {
      a.act(n + 1, time);
      let lost = false;
      for (let i = 0; i < 40; i++) {
        a.update(1 / 20, (time += 1 / 20), []);
        a.person.root.updateMatrixWorld(true);
        lost ||= bones.some((b) => !b.matrixWorld.elements.every(Number.isFinite));
      }
      if (lost) wrong.push(`${key}${lantern ? ' with a lantern' : ''}: ${name}`);
    });
  }
  expect(wrong).toEqual([]);
});
