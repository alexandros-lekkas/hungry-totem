/** A saved match goes to a friend every few seconds (lobby.ts), so nothing may be in it that nobody needs. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { base64, squeeze } from '../src/net/heir';
import { Game, idleInput } from '../src/sim/game';
import { makeRng } from '../src/sim/island';
import { isKnot } from '../src/sim/knots';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { people, sameLuck } from './play';

beforeAll(() => physicsReady);
const rng = makeRng(3);
const line = (n: number) => `Line ${n}: ${Array.from({ length: 34 }, () => String.fromCharCode(97 + Math.floor(rng() * 26))).join('')}`;
/** What the host's browser remembers of five matches: some hundred lines of each. */
const EVENING = JSON.stringify(Array.from({ length: 5 }, (_, m) => Array.from({ length: 90 }, (_, i) => line(m * 100 + i))));
beforeEach(() => {
  sameLuck();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('localStorage', { getItem: (name: string) => (name === 'told' ? EVENING : null), setItem: () => undefined, removeItem: () => undefined });
});
afterEach(() => void (vi.unstubAllGlobals(), vi.restoreAllMocks()));

/** Eight people in a third match, everybody on their feet and everything thrown about. */
function third(): Game {
  const game = new Game(people(8), 4);
  const { world } = game;
  Object.assign(world, { phase: 'play', killerWait: 0 });
  game.killer!.stun = 1e5;
  const { props, items } = (game as any).physics as Record<string, { setLinvel(v: object, wake: boolean): void; setAngvel(v: object, wake: boolean): void }[]>;
  // Not what is tied down: nothing in the game throws that.
  for (const body of [...props, ...items.filter((_, i) => !isKnot(world.items[i]))]) for (const set of ['setLinvel', 'setAngvel'] as const) body[set]({ x: rng() * 4 - 2, y: rng() * 3, z: rng() * 4 - 2 }, true);
  for (let t = 0; t < 180; t++) {
    for (const p of world.players) game.drive(p, { ...idleInput(p.id), mx: Math.sin(p.id), mz: Math.cos(p.id) });
    game.step();
  }
  game.events = [];
  return game;
}

it('leaves room to spare with eight people late in the evening', async () => {
  const text = JSON.stringify(saveGame(third()));
  // Not what the totem said in other matches.
  expect(text).not.toContain('Line 1');
  const size = base64(await squeeze(text)).length;
  console.log('a third match of eight:', size, 'characters');
  // One message carries 32768 (link.ts).
  expect(size).toBeLessThan(26000);
});

it('and whoever loads it still knows what their own browser has heard, and where everything lies', () => {
  const game = third();
  const again = loadGame(JSON.parse(JSON.stringify(saveGame(game))));
  const age = (g: Game) => (g as any).story.age(JSON.parse(EVENING)[4][0]);
  expect([age(game), age(again)]).toEqual([1, 1]);
  const [a, b] = [game.physics.where(), again.physics.where()];
  a.forEach((row, i) => row.slice(0, 11).forEach((v, k) => expect(Math.abs(v - b[i][k])).toBeLessThan(2e-4)));
});
