/** Computer friends do not give a disguised killer away. */
import { beforeAll, expect, it } from 'vitest';
import { Emote } from '../src/sim/emotes';
import { idleInput, type World } from '../src/sim/game';
import { HIMSELF, SUNK, UNSEEN } from '../src/sim/gimmick';
import { Manners } from '../src/sim/manners';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, run, started } from './play';

beforeAll(() => physicsReady);

/** What a computer friend says without words in two minutes, with him so far away and looking like that. `wave`: he waves at it. */
function said(guise: number, away: number, wave = false): number[] {
  const game = started(4);
  const spot = meadow();
  const [killer, , bot] = game.world.players;
  game.world.players.forEach((q, i) => moveTo(q, spot.x + (i ? 80 + i * 5 : 0), spot.z + away));
  moveTo(bot, spot.x, spot.z);
  killer.stun = 1e5;
  killer.aim = killer.yaw = Math.PI;
  const manners = new Manners(5);
  const list: number[] = [];
  let t = 0;
  run(game, wave ? 6 : 120, (id) => {
    if (id !== 2) return {};
    const world: World = { ...game.world, players: game.world.players.map((q) => (q === killer ? { ...q, guise, emote: wave && t++ < 60 ? Emote.wave : 0 } : q === bot ? bot : q)) };
    const input = manners.add(world, bot, idleInput(bot.aim));
    list.push(input.emote);
    return input;
  });
  return list;
}

it('nobody shivers at a killer whose heart nobody hears', () => {
  const afraid = (guise: number) => said(guise, 15).filter((n) => n === Emote.shiver || n === Emote.hush).length;
  expect(afraid(HIMSELF)).toBeGreaterThan(0);
  for (const guise of [1, SUNK, UNSEEN]) expect(afraid(guise), String(guise)).toBe(0);
});

it('a clown with a friend\'s face is waved back at like a friend', () => {
  expect(said(1, 5, true)).toContain(Emote.wave);
  expect(said(HIMSELF, 5, true)).not.toContain(Emote.wave);
});
