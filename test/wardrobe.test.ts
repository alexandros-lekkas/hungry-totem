import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import './measure';
import type { Player, World } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';
import { deedsOf, DEEDS } from '../src/deeds';
import type { Moment, Track } from '../src/reel/moments';
import { THINGS, Wardrobe, cleanLook, deedsFor, dressed, personOf, thingOf } from '../src/wardrobe';
import { makeThing } from '../src/render/wears';
import { makeGarland } from '../src/render/flowers';
import { HEAD } from '../src/render/mould';

// Cloth is woven elsewhere, and this test does not look at it.
vi.stubGlobal('Worker', class { postMessage() {} terminate() {} });
vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
const { Person, bodiesReady, inFront, makeBody } = await import('../src/render/person');
const { GLASSES, LOCK, heldBy } = await import('../src/render/locks');
const { twinOf } = await import('../src/sim/gimmick');
const { Guises } = await import('../src/render/guise');
const { Voice } = await import('../src/voice');
const { face } = await import('../src/hud-icons');
const { sheetOf } = await import('../src/sheets');
const { lookKey } = await import('../src/render/bodies');

const memory = (start: Record<string, string> = {}) => { const m = new Map(Object.entries(start)); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
const closet = (start?: Record<string, string>) => { const m = memory(start); return new Wardrobe(() => m); };

describe('the number of a look', () => {
  it('says who somebody is and what they have on, and an old page still sees who', () => {
    for (let who = 0; who < 8; who++) for (const thing of [undefined, ...THINGS]) {
      const look = dressed(who, thing);
      expect([personOf(look), thingOf(look), cleanLook(look), look % 8]).toEqual([who, thing, look, who]);
    }
    expect(dressed(5)).toBe(5);
  });
  it('is never anything but one of ours, whatever another browser says', () => {
    for (const odd of [-1, 8 * (THINGS.length + 1), 1e9, 1e300, NaN, Infinity, 'constructor', '', null, undefined, {}, [], 'x'.repeat(500)]) {
      const look = cleanLook(odd);
      expect(look, String(odd)).toBeGreaterThanOrEqual(0);
      expect(look).toBeLessThan(8);
      expect(thingOf(look)).toBe(undefined);
    }
  });
});

describe('the wardrobe', () => {
  it('gives one thing for a deed, puts it on, and never twice', () => {
    const w = closet();
    let told = 0;
    w.changed = () => told++;
    expect([w.own, w.on]).toEqual([[], undefined]);
    expect(w.earn(['floored'])).toBe('coconut');
    expect([w.own, w.on, told]).toEqual([['coconut'], 'coconut', 1]);
    expect(w.earn(['floored'])).toBe(undefined);
    w.wear(undefined);
    expect(w.on).toBe(undefined);
  });
  it('lets a second thing wait for the next match, also when nothing was done there', () => {
    const w = closet();
    expect(w.earn(['home', 'hooked'])).toBe('hook');
    expect(w.earn([])).toBe('cap');
    expect(w.earn([])).toBe(undefined);
    w.did(['floored']);
    expect(w.earn(['bush']), 'what has just happened comes first').toBe('leaves');
    expect(w.earn([])).toBe('coconut');
  });
  it('wears only what is its own, and does not mind broken notes or a browser that keeps nothing', () => {
    expect(closet({ wears: 'hook' }).on).toBe(undefined);
    for (const junk of ['', 'null', '7', '{"a', '[1,{}]', '["crown"]']) expect([closet({ things: junk, wears: 'crown' }).own, closet({ things: junk }).on]).toEqual([[], undefined]);
    const shut = new Wardrobe(() => { throw new Error('blocked'); });
    expect(() => { shut.earn(['home']); shut.wear('cap'); }).not.toThrow();
    expect(shut.on).toBe(undefined);
  });
  it('has a deed for every thing', () => {
    for (const t of THINGS) for (const d of deedsFor(t)) expect(DEEDS).toContain(d);
    for (const t of THINGS) expect(deedsFor(t).length).toBeGreaterThan(0);
  });
});

describe('deeds', () => {
  const line = (role: string, last: string, more = {}) => ({ role, since: 0, x: Array(200).fill(0), z: Array(200).fill(0), hp: Array(200).fill(3), status: [...Array(150).fill('up'), ...Array(50).fill(last)], ...more });
  const track = (people: unknown[], more = {}) => ({ over: 150, length: 200, people, items: [], held: [], hooks: [], killer: 0, time: (k: number) => k / 10, ...more }) as unknown as Track;
  const moment = (kind: string, ...who: number[]) => ({ kind, who, at: 5, from: 4, to: 6, score: 5 }) as Moment;
  const four = (a: string, b: string, c: string) => [line('killer', 'up'), line('survivor', a), line('survivor', b), line('survivor', c)];
  it('are only your own', () => {
    const all = [moment('floored', 0, 1), moment('hidden', 2, 0), moment('risen', 3), moment('rescue', 3, 2, 0)];
    const of = (me: number) => deedsOf(track(four('ghost', 'escaped', 'up')), all, me, false, 'clown');
    expect(of(1)).toEqual(['floored']);
    expect(of(2)).toEqual(['alone', 'rescue', 'bush']);
    expect(of(3)).toEqual(['back']);
  });
  it('count from when you came in', () => {
    const people = four('up', 'up', 'up');
    people[1].since = 80;
    expect(deedsOf(track(people), [moment('floored', 0, 1)], 1, false, 'clown')).toEqual([]);
  });
  it('off the hook: only if you still stand a while later', () => {
    const hooks = [{ k: 20, hit: 1 }, { k: 20, hit: 2 }];
    const people = four('up', 'up', 'up');
    people[2].status = people[2].status.map((s, k) => (k > 60 ? 'down' : s));
    expect(deedsOf(track(people, { hooks }), [], 1, false, 'fisherman')).toEqual(['hooked']);
    expect(deedsOf(track(people, { hooks }), [], 2, false, 'fisherman')).toEqual([]);
  });
  it('the killer: only winning, and nothing before the end of a match', () => {
    const people = four('ghost', 'ghost', 'ghost');
    expect(deedsOf(track(people), [moment('floored', 1, 0)], 0, true, 'hermit')).toEqual(['hermit']);
    expect(deedsOf(track(people), [], 0, false, 'hermit')).toEqual([]);
    expect(deedsOf(track(people, { over: -1 }), [moment('floored', 0, 1)], 1, true, 'hermit')).toEqual([]);
  });
});

describe('the things themselves', () => {
  const body = new THREE.CylinderGeometry(0.16, 0.16, 0.6, 40, 40).translate(0, 1.1, 0);
  const n = body.attributes.position.count;
  body.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : HEAD)), 4));
  body.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
  it.each([...THINGS])('%s: on the head, off the face, small enough for a weak computer, and no paler than a straw hat', (thing) => {
    const mesh = makeThing(thing, body, 0.85, new THREE.Vector3(0, 1.1, 0));
    const { position, color } = mesh.geometry.attributes;
    expect(position.count / 3).toBeLessThan(900);
    expect(mesh.castShadow).toBe(false);
    expect(color.itemSize).toBe(4);
    mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox!;
    expect(max.y).toBeGreaterThan(1.42);
    expect(min.y).toBeGreaterThan(1.05);
    for (let i = 0; i < position.count; i++) expect(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i))).toBe(true);
    expect(makeThing(thing, body, 0.85, new THREE.Vector3()).geometry, 'made once').toBe(mesh.geometry);
  });
});

describe('in a room', () => {
  beforeAll(() => physicsReady);
  beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
  afterEach(() => void vi.useRealTimers());
  const [hook, leaves] = [dressed(5, 'hook'), dressed(2, 'leaves')];

  it('everybody sees what you wear, also who comes late, and no computer friend is a double or wears a thing', () => {
    const net = new FakeNet({ delay: 40 });
    const all = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'Bob')];
    run(all, 1);
    all[0].lobby.change({ name: 'Host', look: leaves });
    all[1].lobby.change({ name: 'Bob', look: hook });
    run(all, 0.5);
    for (const b of all) expect(b.members.map((m) => m.look)).toEqual([leaves, hook]);
    all[0].lobby.start(5);
    run(all, 1);
    all.push(new Browser(net, 'ABCDE', false, 'Late'));
    run(all, 3);
    for (const b of all) {
      const looks = b.session!.world.players.map((p) => p.look);
      expect(looks.slice(0, 2), b.name).toEqual([leaves, hook]);
      expect(new Set(looks.map(personOf)).size).toBe(5);
      expect(looks.slice(2).map(thingOf)).toEqual([undefined, undefined, undefined]);
    }
    // Another thing in the middle of a match is for the next one.
    all[1].lobby.change({ name: 'Bob', look: leaves });
    run(all, 0.5);
    for (const b of all) expect(b.session!.world.players[1].look, b.name).toBe(hook);
  });
});

it('the Clown in the face of a friend wears what that friend wears, on every screen', () => {
  const at = (id: number, look: number, role: string, guise = -1) => ({ id, look, role, guise, x: id * 3, y: 0, z: 0, aim: 0, yaw: 0, vx: 0, vz: 0, status: 'up' }) as unknown as Player;
  for (const thing of [undefined, ...THINGS]) for (const me of [0, 1, 2]) {
    // He has something of his own: that must not show either.
    const real = { phase: 'play', killerLook: 'clown', players: [at(0, dressed(3, 'cap'), 'killer', 6), at(1, dressed(6, thing), 'survivor'), at(2, dressed(1, 'coconut'), 'survivor')] } as unknown as World;
    const seen = { ...real, players: [{ ...real.players[0], role: 'survivor', look: 6 }, ...real.players.slice(1)] } as World;
    const people = real.players.map(() => ({ root: new THREE.Object3D(), dispose() {} })) as unknown as Parameters<InstanceType<typeof Guises>['update']>[3];
    const guises = new Guises();
    for (let t = 0; t < 90; t++) guises.update(seen, real, me, people, new THREE.Group(), new THREE.PerspectiveCamera(), false, 1 / 60, t / 60);
    expect((people[0] as unknown as { hat?: string }).hat, `${thing} on screen ${me}`).toBe(thing);
  }
  // Two friends in the same clothes: the thing is of the one whose name he is told.
  for (const [a, b] of [['hook', 'leaves'], [undefined, 'cap'], ['cap', undefined]] as const) {
    const players = [at(0, 3, 'killer', 6), at(1, dressed(6, a), 'survivor'), at(2, dressed(6, b), 'survivor')];
    const real = { phase: 'play', killerLook: 'clown', players } as unknown as World;
    const people = players.map(() => ({ root: new THREE.Object3D(), dispose() {} })) as unknown as Parameters<InstanceType<typeof Guises>['update']>[3];
    const guises = new Guises();
    for (let t = 0; t < 90; t++) guises.update({ ...real, players: [{ ...players[0], role: 'survivor' }, ...players.slice(1)] } as World, real, 1, people, new THREE.Group(), new THREE.PerspectiveCamera(), false, 1 / 60, t / 60);
    const twin = twinOf(players, players[0])!;
    expect([twin.id, (people[0] as unknown as { hat?: string }).hat]).toEqual([1, thingOf(twin.look)]);
    // The flowers go the same way, also when it is the other one who has them.
    for (const n of [1, 2]) {
      const some = players.map((_, i) => ({ root: new THREE.Object3D(), wears: i === n, dispose() {} })) as unknown as Parameters<InstanceType<typeof Guises>['update']>[3];
      const again = new Guises();
      for (let t = 0; t < 90; t++) again.update({ ...real, players: [{ ...players[0], role: 'survivor' }, ...players.slice(1)] } as World, real, 1, some, new THREE.Group(), new THREE.PerspectiveCamera(), false, 1 / 60, t / 60);
      expect(some[0].wears).toBe(n === 1);
    }
  }
});

it('a thing that takes the place of another on a card comes to the front like the rest of them', async () => {
  const body = makeBody('0');
  for (let i = 0; !bodiesReady(); i++) if (i > 500) throw new Error('no bodies'); else await new Promise((r) => setTimeout(r, 20));
  const p = { id: 0, role: 'survivor', look: 0, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 100, grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false } as unknown as Player;
  const person = new Person(body, false);
  // What drawing does to a part that is in front.
  const front = (name: string) => { const m = person.root.getObjectByName(name) as THREE.Mesh | undefined; return !!m?.userData.asMade && !m.frustumCulled; };
  person.hat = 'cap';
  person.update(p, 1 / 60, 0);
  inFront(person.root, true);
  expect(front('cap')).toBe(true);
  person.receive('coconut');
  person.update(p, 1 / 60, 0.02);
  inFront(person.root, true);
  expect([person.root.getObjectByName('cap'), front('coconut')]).toEqual([undefined, true]);
  // One head, one thing.
  expect(person.root.getObjectByName('coconut')!.visible).toBe(true);
  person.wears = true;
  person.update(p, 1 / 60, 0.04);
  expect(person.root.getObjectByName('coconut')!.visible).toBe(false);
});

it('whatever they have on, their face is a picture that is there', async () => {
  const node = 'node:fs';
  const { readFileSync, readdirSync } = await import(/* @vite-ignore */ node) as { readFileSync(f: string, as: string): string; readdirSync(d: string, how?: object): string[] };
  const there = readdirSync('public/art');
  const friend = { id: 'B', look: 0 };
  const voice = Object.assign(Object.create(Voice.prototype), { friends: new Map([['B', friend]]), silencedNames: new Set() });
  for (let look = 0; look < 8 * (THINGS.length + 1); look++) {
    voice.meet({ who: [{ peer: 'B', name: 'Bob', seat: 1, look }] });
    const who = { role: 'survivor', look };
    expect([`face-${friend.look}`, `face-${sheetOf(who as Player, 'clown')}`, `face-${lookKey(who, 'clown')}`], `${look}`).toEqual(Array(3).fill(face(look)));
    expect(there).toContain(`${face(look)}.webp`);
    expect(there).toContain(`emotes-${sheetOf(who as Player, 'clown')}.webp`);
  }
  // Nobody writes the whole number into a name. The one in voice.ts is the person already.
  const names = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.ts')).flatMap((f) => [...readFileSync(`src/${f}`, 'utf8').matchAll(/(?:face|emotes)-\$\{([^}]*\blook\b[^}]*)\}/g)].map((m) => `${f}: ${m[1]}`));
  expect(names.length).toBeGreaterThan(2);
  expect(names.filter((n) => !/%|personOf/.test(n))).toEqual(['voice.ts: f.look']);
});

describe('on hair that swings', () => {
  const LOOKS = [0, 1, 2, 3, 4, 5, 6, 7];
  beforeAll(async () => {
    for (const k of LOOKS) makeBody(String(k));
    for (let i = 0; !bodiesReady(); i++) if (i > 500) throw new Error('no bodies'); else await new Promise((r) => setTimeout(r, 20));
  });

  it('sits where it would if the hair were part of the head', () => {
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
      for (const thing of THINGS) {
        const [on, want] = [body, stiff].map((g) => makeThing(thing, g, 0.85, new THREE.Vector3()).geometry.getAttribute('position').array);
        expect(on, `${thing} on ${k}`).toEqual(want);
      }
      const [on, want] = [body, stiff].map((g) => makeGarland(g, 0.85, new THREE.Vector3()).geometry.getAttribute('position').array);
      expect(on, `flowers on ${k}`).toEqual(want);
    }
    expect(loose).toBeGreaterThan(1000);
  });

  it('goes over glasses that are pushed up, and they are back without it', () => {
    const glassy = LOOKS.filter((k) => { const b = makeBody(String(k)).geometry.getAttribute('skinIndex'); return Array.from({ length: b.count }, (_, i) => b.getX(i)).includes(GLASSES); });
    expect(glassy).toEqual([1, 5]);
    const p = { id: 0, role: 'survivor', look: 1, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 100, grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false } as unknown as Player;
    const person = new Person(makeBody('1'), false);
    const { bones } = person as unknown as { bones: THREE.Bone[] };
    const shown = () => { person.update(p, 1 / 60, 0); return bones[GLASSES].scale.x > 0.5; };
    expect(shown()).toBe(true);
    for (const [thing, glasses] of [['cap', false], ['hook', true], ['coconut', false], ['leaves', true], ['cap', false], [undefined, true]] as const) { person.hat = thing; expect(shown(), `${thing}`).toBe(glasses); }
    // Flowers lie round them. And while a coconut is still in the air they are there.
    person.hat = 'coconut';
    person.wears = true;
    expect(shown()).toBe(true);
    person.wears = false;
    person.receive('coconut');
    expect(shown()).toBe(true);
    for (let i = 0; i < 40; i++) shown();
    expect(shown()).toBe(false);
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
    const held = run((q) => (q.hat = 'coconut'));
    expect(free[0]).toBeGreaterThan(0.01);
    expect(held[0]).toBeLessThan(1e-6);
    expect(held[1]).toBeCloseTo(free[1] / 10, 5);
    expect(held[1]).toBeGreaterThan(0);
    // Flowers hold it as well. When they are hidden because their light is out, nothing may tell that they are there.
    expect(run((q) => { q.hat = 'coconut'; q.wears = true; })).toEqual(held);
    expect(run((q) => { q.wears = q.dark = true; })).toEqual(free);
  });
});
