import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import './measure';
import type { Player, World } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { cleanInfo, packInfo } from '../src/net/wire';
import { sameLuck } from './play';
import { makeGarland } from '../src/render/flowers';
import { cleanLook } from '../src/safe';
import { HEAD } from '../src/render/locks';

// Cloth is woven elsewhere, and this test does not look at it.
vi.stubGlobal('Worker', class { postMessage() {} terminate() {} });
vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
const { Person, bodiesReady, makeBody } = await import('../src/render/person');
const { LOCK, heldBy } = await import('../src/render/locks');
const { Guises } = await import('../src/render/guise');
const { Voice } = await import('../src/voice');
const { face } = await import('../src/hud-icons');
const { sheetOf } = await import('../src/sheets');
const { lookKey } = await import('../src/render/bodies');

describe('the number of a look', () => {
  it('keeps only the character from older clients', () => {
    for (let look = 0; look < 40; look++) expect(cleanLook(look)).toBe(look % 8);
  });
  it('is never anything but one of ours, whatever another browser says', () => {
    for (const odd of [-1, 40, 1e9, 1e300, NaN, Infinity, 'constructor', '', null, undefined, {}, [], 'x'.repeat(500)]) {
      const look = cleanLook(odd);
      expect(look, String(odd)).toBeGreaterThanOrEqual(0);
      expect(look).toBeLessThan(8);
    }
  });
});

const LOOKS = [0, 1, 2, 3, 4, 5, 6, 7];
const ready = async () => {
  for (const k of LOOKS) makeBody(String(k));
  for (let i = 0; !bodiesReady(); i++) if (i > 500) throw new Error('no bodies'); else await new Promise((r) => setTimeout(r, 20));
};

describe('in a room', () => {
  beforeAll(() => physicsReady);
  beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
  afterEach(() => void vi.useRealTimers());

  it('keeps only characters, including for late arrivals, and assigns distinct bots', () => {
    const net = new FakeNet({ delay: 40 });
    const all = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'Bob')];
    run(all, 1);
    all[0].lobby.change({ name: 'Host', look: 34 });
    all[1].lobby.change({ name: 'Bob', look: 29 });
    run(all, 0.5);
    for (const b of all) expect(b.members.map((m) => m.look)).toEqual([2, 5]);
    all[0].lobby.start(5);
    run(all, 1);
    all.push(new Browser(net, 'ABCDE', false, 'Late'));
    run(all, 3);
    for (const b of all) {
      const looks = b.session!.world.players.map((p) => p.look);
      expect(looks.slice(0, 2), b.name).toEqual([2, 5]);
      expect(new Set(looks).size).toBe(5);
    }
    // A restored host and a guest of an older host both discard the old pin.
    const world = all[0].host.game.world;
    const info = packInfo(world);
    const old = { ...world, players: world.players.map((p) => ({ ...p, look: p.look + 24 })) };
    expect(packInfo(old)).toEqual(info);
    const legacy = packInfo(world);
    legacy.players[0][1] = 26;
    expect(cleanInfo(legacy)).toEqual(info);
    // A new look in the middle of a match is for the next one.
    all[1].lobby.change({ name: 'Bob', look: 34 });
    run(all, 0.5);
    for (const b of all) expect(b.session!.world.players[1].look, b.name).toBe(5);
  });
});

it('the Clown in the face of a friend wears what that friend wears, on every screen', () => {
  const at = (id: number, look: number, role: string, guise = -1) => ({ id, look, role, guise, x: id * 3, y: 0, z: 0, aim: 0, yaw: 0, vx: 0, vz: 0, status: 'up' }) as unknown as Player;
  // Two friends have the same face. Only the flowers of the first should be copied.
  const players = [at(0, 3, 'killer', 6), at(1, 6, 'survivor'), at(2, 6, 'survivor')];
  const real = { phase: 'play', killerLook: 'clown', players } as unknown as World;
  const seen = { ...real, players: [{ ...players[0], role: 'survivor', look: 6 }, ...players.slice(1)] } as World;
  for (const me of [0, 1, 2]) for (const n of [1, 2]) {
    const people = players.map((_, i) => ({ root: new THREE.Object3D(), wears: i === n, dispose() {} })) as unknown as Parameters<InstanceType<typeof Guises>['update']>[3];
    const guises = new Guises();
    for (let t = 0; t < 90; t++) guises.update(seen, real, me, people, new THREE.Group(), new THREE.PerspectiveCamera(), false, 1 / 60, t / 60);
    expect(people[0].wears).toBe(n === 1);
  }
});

it('even for legacy looks, their face is a picture that is there', async () => {
  const node = 'node:fs';
  const { readFileSync, readdirSync } = await import(/* @vite-ignore */ node) as { readFileSync(f: string, as: string): string; readdirSync(d: string, how?: object): string[] };
  const there = readdirSync('public/art');
  const friend = { id: 'B', look: 0 };
  const voice = Object.assign(Object.create(Voice.prototype), { friends: new Map([['B', friend]]), silencedNames: new Set() });
  for (let look = 0; look < 40; look++) {
    voice.meet({ who: [{ peer: 'B', name: 'Bob', seat: 1, look }] });
    const who = { role: 'survivor', look };
    expect([`face-${friend.look}`, `face-${sheetOf(who as Player, 'clown')}`, `face-${lookKey(who, 'clown')}`], `${look}`).toEqual(Array(3).fill(face(look)));
    expect(there).toContain(`${face(look)}.webp`);
    expect(there).toContain(`emotes-${sheetOf(who as Player, 'clown')}.webp`);
  }
  // Nobody writes the whole number into a name. The one in voice.ts is the person already.
  const names = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.ts')).flatMap((f) => [...readFileSync(`src/${f}`, 'utf8').matchAll(/(?:face|emotes)-\$\{([^}]*\blook\b[^}]*)\}/g)].map((m) => `${f}: ${m[1]}`));
  expect(names.length).toBeGreaterThan(2);
  expect(names.filter((n) => !/%|cleanLook/.test(n))).toEqual(['voice.ts: f.look']);
});

describe('on hair that swings', () => {
  beforeAll(ready);

  it('flowers sit where they would if the hair were part of the head', () => {
    let loose = 0;
    for (const k of LOOKS) {
      const body = makeBody(String(k)).geometry.clone();
      const stiff = body.clone();
      const bone = stiff.getAttribute('skinIndex');
      for (let i = 0; i < bone.count; i++) for (let j = 0; j < 4; j++) {
        const b = bone.getComponent(i, j);
        if (b >= LOCK) loose++;
        bone.setComponent(i, j, heldBy(b));
      }
      const [on, want] = [body, stiff].map((g) => makeGarland(g, 0.85, new THREE.Vector3()).geometry.getAttribute('position').array);
      expect(on, `flowers on ${k}`).toEqual(want);
    }
    expect(loose).toBeGreaterThan(1000);
  });

  it('holds what is under it, and lets go when it is not worn', () => {
    /** How far the top and the sides of the big curls go while they run and jump. */
    const run = (dress: (person: InstanceType<typeof Person>) => void) => {
      const p = { id: 0, role: 'survivor', look: 5, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 6, yaw: 0, aim: 0, speed: 6, hp: 3, food: 0, stamina: 100, grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false } as unknown as Player;
      const person = new Person(makeBody('5'), false);
      dress(person);
      const { bones } = person as unknown as { bones: THREE.Bone[] };
      const most = [0, 0];
      for (let f = 0; f < 90; f++) {
        p.z += 0.1;
        person.update(p, 1 / 60, f / 60);
        for (let n = 0; n < 5; n++) most[n === 4 ? 0 : 1] = Math.max(most[n === 4 ? 0 : 1], bones[LOCK + n].position.distanceTo(bones[HEAD].position));
      }
      return most;
    };
    const free = run(() => {});
    const held = run((q) => (q.wears = true));
    expect(free[0]).toBeGreaterThan(0.01);
    expect(held[0]).toBeLessThan(1e-6);
    expect(held[1]).toBeCloseTo(free[1] / 10, 5);
    expect(held[1]).toBeGreaterThan(0);
    // When they are hidden because their light is out, nothing may tell that they are there.
    expect(run((q) => { q.wears = q.dark = true; })).toEqual(free);
  });
});
