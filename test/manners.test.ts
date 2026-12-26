/** A killer who wears a face has its owner's manner, on every screen, and nobody is sent anything about it. */
import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Feeling } from '../src/render/faces';
import { mannerOf, words } from '../src/render/manners';
import type { Player, World } from '../src/sim/game';

vi.mock('../src/render/person', async () => {
  const { Group } = await import('three');
  class Person { root = new Group(); constructor(public body: { key: string }) { } dispose() {} }
  return { Person, makeBody: (key: string) => ({ key }), lookKey: (p: { role: string; look: number }, killer: string) => (p.role === 'killer' ? killer : String(p.look)) };
});
const still = vi.hoisted(() => async () => { const { Group } = await import('three'); return class { root = new Group(); clear() {} update() {} burst() {} dispose() {} }; });
vi.mock('../src/render/poof', async () => ({ Poof: await still() }));
vi.mock('../src/render/thicket', async () => ({ Thicket: await still() }));
vi.mock('../src/render/bored', async () => ({ Maw: await still() }));
const { Guises } = await import('../src/render/guise');
const { Person, makeBody } = await import('../src/render/person');
const node = 'node:fs';
const { readFileSync } = await import(/* @vite-ignore */ node) as { readFileSync(at: URL, how: string): string };

it('all eight have a manner of their own, and killers none', () => {
  const all = Array.from({ length: 8 }, (_, i) => JSON.stringify(mannerOf(String(i))));
  expect(new Set(all).size).toBe(8);
  for (const key of ['fisherman', 'clown', 'hermit', 'junkman']) expect(mannerOf(key)).toMatchObject({ free: '', legs: '', big: 1, quick: 1, counts: 1 });
});

it('the mouth opens where the voice belongs, and shuts again', () => {
  const world = { players: [], items: [], phase: 'play' } as unknown as World;
  for (const key of ['0', '1', '5']) for (const emote of [1, 2, 3, 5, 7]) {
    const f = new Feeling(false, 1, key);
    const p = { id: 0, role: 'survivor', status: 'up', hp: 100, carry: -1, grip: -1, heldBy: -1, hold: 0, limp: 0, windup: 0, stun: 0, grounded: true, pose: 0, vx: 0, vz: 0, x: 0, y: 0, z: 0, yaw: 0, aim: 0, tilt: 0, emote } as unknown as Player;
    const open: number[] = [];
    // The same person who stays silent: what the face does by itself.
    const mute = new Feeling(false, 1, 'mute');
    for (let i = 0; i < 240; i++) { const mood = { world, scared: 0 }; open.push(f.update(p, mood, 1 / 60, i / 60).down - mute.update({ ...p }, { ...mood }, 1 / 60, i / 60).down); }
    const all = words(key, emote);
    expect(all.length).toBeGreaterThan(0);
    for (const [from, to] of all) expect(Math.max(...open.slice(Math.round(from * 60), Math.round(to * 60) + 2)), `${key} ${emote}`).toBeGreaterThan(0.05);
    expect(Math.abs(open.at(-1)!), `${key} ${emote}`).toBeLessThan(0.02);
  }
  for (const killer of ['fisherman', 'clown', 'hermit', 'junkman']) expect(words(killer, 1)).toEqual([]);
});

it('everybody calls as often as they swing the arm, whichever way they say it', async () => {
  const { THROATS, VOICES, say } = await import('../src/audio/throats');
  const { RATE, seeded } = await import('../src/audio/dsp');
  const n = Math.round(RATE * 0.02);
  for (const who of Object.keys(VOICES)) for (let take = 0; take < 3; take++) {
    const x = THROATS[say('come', who)].make(seeded(3 + take), take);
    const loud = Array.from({ length: Math.floor(x.length / n) }, (_, i) => Math.hypot(...x.subarray(i * n, (i + 1) * n)));
    const top = Math.max(...loud);
    let [calls, quiet] = [0, 9];
    // A call begins after at least four quiet moments.
    for (const v of loud) if (v > 0.12 * top) { if (quiet >= 4) calls++; quiet = 0; } else quiet++;
    expect(calls, `${who}, take ${take}`).toBe(mannerOf(who).rounds);
  }
});

it('manner is asked for by the body alone, never by who somebody is', () => {
  const text = (name: string) => readFileSync(new URL(`../src/render/${name}.ts`, import.meta.url), 'utf8');
  expect(text('manners')).not.toMatch(/import |\brole\b|\blook\b/);
  expect(text('emotes').match(/mannerOf\([^)]*\)/g)).toEqual(['mannerOf(key)']);
});

it.each([0, 1, 2, 3, 4, 5, 6, 7])('whoever wears face %i gets the body, and so the manner, of its owner', (face) => {
  const k = { id: 1, role: 'killer', look: 3, guise: face, status: 'up', x: 0, y: 0, z: 0, aim: 0, yaw: 0 };
  const real = { phase: 'play', killerLook: 'clown', players: [{ id: 0, role: 'survivor', look: face, status: 'up', x: 3, y: 0, z: 0 }, k] } as unknown as World;
  const eyes = { ...real, players: [real.players[0], { ...k, role: 'survivor', look: face } as unknown as Player] } as World;
  const people = [String(face), 'clown'].map((key) => new Person(makeBody(key), key.length > 1));
  const guises = new Guises();
  for (let t = 0; t < 3; t += 0.05) guises.update(eyes, real, 0, people, new THREE.Group(), new THREE.PerspectiveCamera(), false, 0.05, t);
  const keys = people.map((p) => (p as unknown as { body: { key: string } }).body.key);
  expect(keys).toEqual([String(face), String(face)]);
  expect(mannerOf(keys[1])).toEqual(mannerOf(keys[0]));
});
