/** Whoever told on a friend hears it when that friend goes down soon after, and nobody else does. */
import { beforeAll, expect, it } from 'vitest';
import { mayHear } from '../src/net/wire';
import { TICK, type Game, type GameEvent, type Player } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, run, started } from './play';

beforeAll(() => physicsReady);
type Tip = Extract<GameEvent, { type: 'tip' }>;
const OURS = /That was you\.|You said where\.|still pick/;

/** P1 told him where P2 was, `ago` seconds before P`falls` goes down. */
function fall({ ago = 20, falls = 2, change = (_g: Game, _p: Player) => undefined as unknown } = {}) {
  const game = started(5);
  const m = meadow();
  const { world } = game;
  Object.assign(world, { killerWait: 999, time: 200 });
  world.players.forEach((p, i) => moveTo(p, m.x + (i ? i * 2 : 70 * (m.x > 0 ? -1 : 1)), m.z));
  world.players[0].stun = 999;
  world.players[1].role = 'traitor';
  game.weight.acts.push({ what: 'told', by: 1, to: 2, at: world.time - ago });
  // What it says to somebody who has just signed is out of the way.
  run(game, 1);
  change(game, world.players[1]);
  Object.assign(world.players[falls], { status: 'down', hp: 0, bleed: 60 });
  const all: Tip[] = [];
  for (let t = 0; t < 12 / TICK; t++) {
    game.events = [];
    run(game, TICK);
    for (const e of game.events) if (e.type === 'tip' && OURS.test(e.text)) all.push(e);
  }
  return { game, all };
}

it('is told to the seller alone, once, with the name', () => {
  const { game, all } = fall();
  expect(all).toHaveLength(1);
  expect(all[0].text).toContain('P2');
  // Without it the screen takes it for small talk, and leaves it out while the killer is close (hud.ts).
  expect(all[0].about).toBe('deal');
  expect(game.world.players.map((p) => mayHear(all[0], p, game.world))).toEqual([false, true, false, false, false]);
});

it('is not told of somebody else, of long ago, or to whoever has confessed or lies there too', () => {
  expect(fall({ falls: 3 }).all).toEqual([]);
  expect(fall({ ago: 100 }).all).toEqual([]);
  expect(fall({ change: (_g, p) => (p.role = 'survivor') }).all).toEqual([]);
  expect(fall({ change: (_g, p) => Object.assign(p, { status: 'down', bleed: 60 }) }).all).toEqual([]);
});

it('a seller who is helped up hears by whom, also with the killer near', () => {
  const game = started(5);
  const m = meadow();
  const { world } = game;
  Object.assign(world, { killerWait: 999, time: 200 });
  world.players.forEach((p, i) => moveTo(p, m.x + (i ? i * 2.5 : 70 * (m.x > 0 ? -1 : 1)), m.z));
  const [killer, a, , c] = world.players;
  killer.stun = 999;
  a.role = 'traitor';
  moveTo(c, a.x + 0.8, a.z);
  c.aim = c.yaw = -Math.PI / 2;
  Object.assign(a, { status: 'down', hp: 0, bleed: 60 });
  const all: Tip[] = [];
  for (let t = 0; t < 14 / TICK; t++) {
    game.events = [];
    run(game, TICK, (id) => (id === 3 && a.status === 'down' ? { use: true, tapUse: t === 0 } : {}));
    for (const e of game.events) if (e.type === 'tip' && e.to === 1 && /P3/.test(e.text)) all.push(e);
  }
  expect(a.status).toBe('up');
  expect(all.map((e) => e.about)).toEqual(['deal']);
});

it('whoever went back for the one they had sold reads that at the end, whichever came first', () => {
  const line = (back: number) => {
    const { game } = fall();
    const { acts } = game.weight;
    acts.push({ what: 'back', by: 1, to: 2, at: back });
    return (game as unknown as { story: { fate(p: Player): [string, unknown, string][] } }).story.fate(game.world.players[1]).find(([, ok]) => ok)![2];
  };
  expect(line(210)).toBe('Sold P2. Then went back for P2. Awkward.');
  expect(line(100)).not.toContain('Awkward');
});
