/** The ear is gone, so the first match as the killer has to show what the mist is: one friend's steps alone, and "Stand still". Always, and once. */
import * as THREE from 'three';
import { beforeEach, expect, it, vi } from 'vitest';
import './measure';
import { Bots } from '../src/sim/bots';
import { Game, KILLER_WAIT, TICK, idleInput, type Input } from '../src/sim/game';

const thing = (): any => new Proxy(Object.assign(() => undefined, { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, hidden: false }), {
  get: (t: any, k) => (k in t ? t[k] : typeof k === 'symbol' ? undefined : (t[k] = thing())),
  apply: () => thing(),
});
Object.assign(document, { createElement: thing, getElementById: thing });
Object.assign(globalThis, { addEventListener() {}, innerWidth: 1600, innerHeight: 900 });

/** What this browser has kept. */
let kept: Record<string, string> = {};
beforeEach(() => {
  kept = {};
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v), removeItem: (k: string) => void delete kept[k] });
});

/** One match from its first second, the friends played by the computer. What he is shown: whose steps, for how long alone, and the words. */
async function match(seed: number, him: (t: number) => Partial<Input>, long = KILLER_WAIT + 2) {
  // As after opening the page: what is kept is read anew.
  vi.resetModules();
  const { Hunter } = await import('../src/render/hunter');
  const game = new Game([{ name: 'K', bot: false, look: 0, wants: 'killer' }, ...[1, 2, 3, 4].map((look) => ({ name: `B${look}`, bot: true, look, wants: 'survivor' as const }))], seed);
  const bots = new Bots(game, seed), w = game.world, me = w.players.findIndex((p) => p.role === 'killer');
  w.phase = 'play';
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 300);
  const hunter = new Hunter({ above: new THREE.Scene(), camera, talkers: new Set() }, false);
  const el: Record<string, any> = {};
  Object.assign(hunter, { part: (n: string) => (el[n] ??= thing()) });
  hunter.begin(w, me);
  const seen: { t: number; who: number }[] = [];
  const trod = hunter.trod.bind(hunter);
  hunter.trod = (i, run) => { if ((hunter as any).folk[i]?.shown >= 0.05) seen.push({ t: at, who: i }); trod(i, run); };
  let at = 0, words = 0, times = 0, was = false;
  for (let n = 0; n < long / TICK; n++) {
    at = n * TICK;
    for (const p of w.players) game.drive(p, p === w.players[me] ? { ...idleInput(p.aim), ...him(at) } : bots.think(p));
    game.step();
    game.events.length = 0;
    if (n % 2) continue;
    const k = w.players[me];
    camera.position.set(k.x, k.y + 2, k.z);
    camera.updateMatrixWorld();
    hunter.update(w, me, TICK * 2, at, true);
    const on = el.hush?.dataset.word === 'true';
    if (on) words += TICK * 2;
    if (on && !was) times++;
    was = on;
  }
  game.physics.free();
  // How long it was one at a time: until steps of two friends mingle, his, theirs and his again. The example may pass to another friend.
  const two = seen.find((a, i) => { const other = seen.findIndex((b, j) => j > i && b.who !== a.who); return other > 0 && seen.some((c, j) => j > other && c.who === a.who && c.t - a.t < 2); })?.t ?? long;
  return { steps: seen.filter((s) => s.t < two).length, alone: seen.length ? two - seen[0].t : 0, first: seen[0]?.t ?? Infinity, words, times, two };
}
const walks: Partial<Input> = { mz: 1 };

// Of 16 matches, two friends mingle within 5 s in 1: 3.
it.each([1, 2, 4, 13])('shows whoever stands by the fire one friend alone, and says how, match %i', async (seed) => {
  const m = await match(seed, () => ({}));
  expect(m.first).toBeLessThan(4);
  expect(m.steps).toBeGreaterThan(5);
  expect(m.alone).toBeGreaterThan(5);
  expect(m.words).toBeGreaterThan(3);
  expect(m.times).toBe(1);
});

// Of 16 matches, two friends mingle within 5 s in 2 since one of them may wake beside a prize: 1 and 5. In none before.
it.each([2, 4])('shows it as well to whoever walks all the while by the fire, match %i', async (seed) => {
  const m = await match(seed, () => walks);
  expect(m.first).toBeLessThan(10);
  expect(m.steps).toBeGreaterThan(5);
  expect(m.alone).toBeGreaterThan(5);
  expect(m.words).toBeGreaterThan(3);
});

it('comes too for who skipped the first night, and for who knows how hearing looked before', async () => {
  kept = { practised: '3', taught: '9', signs: JSON.stringify({ listen: 2 }) };
  const m = await match(13, () => ({}));
  expect(m.alone).toBeGreaterThan(5);
  expect(m.words).toBeGreaterThan(3);
});

it('comes once: the next match shows everybody at once and says nothing', async () => {
  await match(1, () => ({}));
  const m = await match(3, () => ({}));
  expect(m.words).toBe(0);
  expect(m.two).toBeLessThan(3);
});

it('comes again if he left before he saw it', async () => {
  await match(1, () => ({}), 2);
  expect((await match(2, () => ({}))).words).toBeGreaterThan(3);
});

it('takes a friend he can see, also when that one starts later', async () => {
  vi.resetModules();
  const { Hunter } = await import('../src/render/hunter');
  const game = new Game([0, 1, 2].map((look) => ({ name: `P${look}`, bot: false, look, wants: look ? 'survivor' as const : 'killer' as const })), 1), w = game.world, [k, aside, ahead] = w.players;
  w.phase = 'play';
  w.killerLook = 'fisherman';
  w.players.forEach((p) => (p.here = true));
  Object.assign(k, { x: 0, z: 0, speed: 0 });
  Object.assign(aside, { x: 20, z: 0, speed: 3 });
  Object.assign(ahead, { x: 2, z: -25, speed: 0 });
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 300);
  const hunter = new Hunter({ above: new THREE.Scene(), camera, talkers: new Set() }, false);
  hunter.begin(w, 0);
  const who: number[] = [];
  const trod = hunter.trod.bind(hunter);
  hunter.trod = (i, run) => { if ((hunter as any).folk[i]?.shown >= 0.05) who.push(i); trod(i, run); };
  for (let n = 0; n < 180; n++) {
    if (n === 60) ahead.speed = 3;
    for (const p of [aside, ahead]) if (p.speed) p.z -= 0.1;
    hunter.update(w, 0, 1 / 30, n / 30, true);
  }
  game.physics.free();
  expect(who[0]).toBe(1);
  expect(who.at(-1)).toBe(2);
  expect(new Set(who.slice(who.indexOf(2) + 2))).toEqual(new Set([2]));
});
