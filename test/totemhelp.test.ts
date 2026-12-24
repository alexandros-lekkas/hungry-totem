/** The screen shows words that point at nothing only now and then (`say` in hud.ts). What helps must not look like that. Only the story runs here, so it is quick. */
import { expect, it } from 'vitest';
import { Game, type GameEvent } from '../src/sim/game';
import { nearestPlace } from '../src/sim/island';
import { Story } from '../src/story';

type Tip = Extract<GameEvent, { type: 'tip' }>;
const game = new Game(['Ann', 'Bob', 'Cat', 'Dan', 'Eve'].map((name, look) => ({ name, bot: false, look, wants: look ? 'survivor' as const : 'killer' as const })), 1, 1);
const { world } = game;
const [part] = game.parts;
Object.assign(world, { phase: 'play', killerWait: 99, belly: 90 });

/** What one person hears of a new story in so many seconds. */
function heard(to: number, seconds: number, story: Story, meddle: (time: number) => void = () => undefined): Tip[] {
  const tips: Tip[] = [];
  for (let t = 0; t < seconds; t += 0.25) {
    world.time += 0.25;
    meddle(t);
    story.step(0.25);
    tips.push(...game.events.splice(0).filter((e): e is Tip => e.type === 'tip' && e.to === to && !e.by));
  }
  return tips;
}

it('says what its free help is about, and the place once it names it', () => {
  world.time = 0;
  const story = new Story(game, 1);
  // Everybody else is next to Bob, so nothing but the free help is about a part.
  for (const p of world.players.slice(2)) Object.assign(p, { x: world.players[1].x + 1, z: world.players[1].z });
  const place = nearestPlace(part).name;
  const [riddle, name, ...more] = heard(1, 120, story, (t) => { if (t === 60 || t === 100) story.mercy(part); }).filter((e) => e.text.toLowerCase().includes(part.kind));
  expect(more).toEqual([]);
  expect(riddle).toMatchObject({ about: part.kind });
  // Half a hint does not carry the answer with it.
  expect(riddle).not.toHaveProperty('place');
  expect(name).toMatchObject({ about: part.kind, place });
});

it('says that the cough is about him, and that trust is about the deal', () => {
  world.time = 0;
  const bob = world.players[1];
  bob.hiding = 0;
  const cough = heard(1, 20, new Story(game, 1), (t) => { if (t === 10) game.events.push({ type: 'sound', name: 'fit', x: bob.x, z: bob.z }); }).filter((e) => /heard that/.test(e.text));
  expect(cough.map((e) => e.about)).toEqual(['hunter']);
  bob.hiding = -1;

  game.totem.holder = 2;
  world.players[2].carry = game.totem.id;
  const trust = [1, 3, 5, 7].flatMap((seed) => { world.time = 0; return heard(2, 300, new Story(game, seed)); }).filter((e) => /is fine\. Dull|said no\.$|^You can trust|would never\. I was/.test(e.text));
  expect(trust.length).toBeGreaterThan(0);
  expect(trust.map((e) => e.about)).toEqual(trust.map(() => 'snake'));
});
