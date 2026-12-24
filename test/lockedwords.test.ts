/** The totem knows where a part behind bars is. It used to name the nearest place on the map, a walk away, and send everybody there. */
import { expect, it } from 'vitest';
import { Game, type GameEvent } from '../src/sim/game';
import { LOCKED, PLACES } from '../src/sim/island';
import { RIDDLE, Story } from '../src/story';

type Tip = Extract<GameEvent, { type: 'tip' }>;

it('calls the locked house by its name, first as a riddle, and no other place', () => {
  const game = new Game(['Ann', 'Bob', 'Cat', 'Dan', 'Eve'].map((name, look) => ({ name, bot: false, look, wants: look ? 'survivor' as const : 'killer' as const })), 1, LOCKED + 1);
  const { world } = game;
  const part = world.items[world.vaults![0].item];
  Object.assign(world, { phase: 'play', killerWait: 99, belly: 90 });
  const story = new Story(game, 1);
  // Everybody else is next to Bob, so nothing but the free help is about a part.
  for (const p of world.players.slice(2)) Object.assign(p, { x: world.players[1].x + 1, z: world.players[1].z });
  const tips: Tip[] = [];
  for (let t = 0; t < 120; t += 0.25) {
    world.time += 0.25;
    if (t === 60 || t === 100) story.mercy(part);
    story.step(0.25);
    tips.push(...game.events.splice(0).filter((e): e is Tip => e.type === 'tip' && e.to === 1 && e.text.toLowerCase().includes(part.kind)));
  }
  expect(tips).toHaveLength(2);
  expect(tips[0].text).toContain(RIDDLE['locked house']);
  expect(tips[1].text.toLowerCase()).toContain('locked house');
  for (const { name } of PLACES) for (const { text } of tips) {
    expect(text).not.toContain(name);
    expect(text).not.toContain(RIDDLE[name]);
  }
});
