/** The riddles for whoever walks alone. Only the story runs here, so it is quick. */
import { expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import { nearestPlace } from '../src/sim/island';
import { RIDDLE, Story } from '../src/story';

const game = new Game(['Ann', 'Bob', 'Cat'].map((name, look) => ({ name, bot: false, look, wants: look ? 'survivor' as const : 'killer' as const })), 1, 1);
const { world } = game;
// Bob is alone, and a hungry totem lies often.
Object.assign(world, { phase: 'play', killerWait: 99, belly: 25 });
world.players[2].status = 'escaped';

/** What Bob hears about parts in five minutes. `free`: the help everybody gets when they are stuck, as the rules give it. */
function heard(seed: number, free: boolean) {
  world.time = 0;
  const story = new Story(game, seed);
  const all: { time: number; part: string; place: string; text: string }[] = [];
  for (let t = 0; t < 300; t += 0.25) {
    world.time += 0.25;
    if (free && t >= 60 && (t - 60) % 40 === 0) story.mercy(game.parts[0]);
    story.step(0.25);
    for (const e of game.events.splice(0)) {
      const part = e.type === 'tip' && e.to === 1 && !e.by && game.parts.find((i) => e.text.toLowerCase().includes(i.kind));
      if (!part) continue;
      const place = Object.keys(RIDDLE).find((name) => e.text.includes(RIDDLE[name])) ?? nearestPlace(part).name;
      all.push({ time: world.time, part: part.kind, place, text: e.text });
    }
  }
  return all;
}
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

it('never go against what everybody was told for free', () => {
  const [part] = game.parts;
  for (const seed of SEEDS) {
    const after = heard(seed, true).filter((e) => e.part === part.kind && e.time >= 62);
    expect(after.length, `story ${seed}`).toBeGreaterThan(0);
    expect(after.filter((e) => e.place !== nearestPlace(part).name).map((e) => e.text), `story ${seed}`).toEqual([]);
  }
});

it('are not told twice in other words, nor name two places for one part within a minute, and still may lie', () => {
  let [right, wrong] = [0, 0];
  for (const seed of SEEDS) {
    const all = heard(seed, false);
    const said = all.map((e) => `${e.part}: ${e.place}`);
    expect(new Set(said).size, said.join(' | ')).toBe(said.length);
    for (const [i, e] of all.entries()) for (const f of all.slice(0, i)) if (f.part === e.part) expect(e.time - f.time, `${f.text} ${e.text}`).toBeGreaterThanOrEqual(60);
    for (const e of all) nearestPlace(game.parts.find((i) => i.kind === e.part)!).name === e.place ? right++ : wrong++;
  }
  expect([right > 0, wrong > 0]).toEqual([true, true]);
});
