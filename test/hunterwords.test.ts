/** Three things the killer has to be told, each once and as short as can be: that he cannot hit yet, what his one key does, and why his edge grows red. */
import * as THREE from 'three';
import { beforeEach, expect, it, vi } from 'vitest';
import { Game, IN_BOAT, idleInput, isPart } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { CAN } from '../src/who';

const thing = (): any => ({
  style: { setProperty() {}, removeProperty() {} }, dataset: {}, innerHTML: '', hidden: false, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  append() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, querySelector: () => thing(), querySelectorAll: () => [],
});
const page: Record<string, any> = {};
beforeEach(async () => {
  await physicsReady;
  vi.stubGlobal('document', { getElementById: (id: string) => (page[id] ??= Object.assign(thing(), { hidden: id === 'tip' })), createElement: thing, querySelector: thing, documentElement: thing(), head: thing(), body: thing(), createElementNS: thing });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
});

it('says why his edge grows, with every part, for a moment, and never over what is more urgent', async () => {
  const { Hunter } = await import('../src/render/hunter');
  const game = new Game([0, 1, 2].map((look) => ({ name: `P${look}`, bot: false, look, wants: look ? 'survivor' as const : 'killer' as const })), 1);
  const w = game.world, k = w.players[0];
  Object.assign(w, { phase: 'play', killerWait: 0 });
  const hunter = new Hunter({ above: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), talkers: new Set() }, false);
  let said = '', now = 0;
  Object.assign(hunter, { set: (n: string, html: string) => { if (n === 'tell') said = html; } });
  hunter.begin(w, 0);
  const wait = (s: number) => { for (let i = 0; i < s * 10; i++) hunter.update(w, 0, 0.1, (now += 0.1)); };
  wait(1);
  expect(said).toBe('');
  const parts = w.items.filter(isPart);
  for (const part of parts) {
    part.holder = IN_BOAT;
    // The news of it is read first.
    page.news.innerHTML = 'Somebody';
    wait(4);
    expect(said).toBe('');
    page.news.innerHTML = '';
    wait(1);
    expect(said).toContain('You run faster.');
    page.tip.hidden = false;
    wait(1);
    expect(said).toBe('');
    page.tip.hidden = true;
    wait(1);
    expect(said).toContain('You run faster.');
    wait(6);
    expect(said).toBe('');
  }
  // A part stolen from the boat makes him calmer: nothing to say.
  parts[0].holder = -1;
  wait(1);
  expect(said).toBe('');
  parts[0].holder = IN_BOAT;
  k.bored = 0.5;
  wait(0.5);
  expect(said).toContain('Leave the boat.');
  game.physics.free();
});

it('is true: the redder, the faster', () => {
  const pace = (fitted: boolean) => {
    const game = new Game([0, 1].map((look) => ({ name: `P${look}`, bot: false, look, wants: look ? 'survivor' as const : 'killer' as const })), 1);
    Object.assign(game.world, { phase: 'play', killerWait: 0 });
    if (fitted) for (const i of game.world.items.filter(isPart)) i.holder = IN_BOAT;
    game.drive(game.world.players[0], idleInput(0));
    game.step();
    const { load } = game.world.players[0];
    game.physics.free();
    return load ?? 1;
  };
  expect(pace(true)).toBeGreaterThan(pace(false));
});

it('says the same on his button on a phone', async () => {
  const { default: touch } = await import('../src/touch.ts?raw');
  expect(touch).not.toContain("clown: 'Trap'");
});

it('names the one key of the Clown once, with both things it does', () => {
  expect(CAN.clown.filter((c) => c.key === 'KeyF')).toEqual([{ key: 'KeyF', picture: 'mask', badge: 'gift', word: 'Disguise + trap' }]);
});


it('still teaches how to listen if the mist demonstration finished behind Walk and Look', async () => {
  const { Hunter } = await import('../src/render/hunter');
  const { did } = await import('../src/known');
  const { started, moveTo, meadow } = await import('./play');
  const game = started(2);
  const w = game.world;
  const [k, q] = w.players;
  const at = meadow();
  moveTo(k, at.x, at.z);
  moveTo(q, at.x + 50, at.z);
  w.killerWait = 10;
  const hunter = new Hunter({ above: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), talkers: new Set() }, false);
  const hush = thing();
  hunter.begin(w, 0);
  Object.assign(hunter, { part: (name: string) => name === 'hush' ? hush : thing() });
  did('mist', true);
  page.hud.classList.contains = (c: string) => c === 'starting';
  hunter.update(w, 0, 0.1, 1);
  expect(hush.dataset.word).toBe('false');
  page.hud.classList.contains = () => false;
  hunter.update(w, 0, 0.1, 2);
  expect(hush.dataset.word).toBe('true');
  game.physics.free();
});
