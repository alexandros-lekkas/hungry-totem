/** The totem cannot look you in the eye when it lies, and its eyes prove nothing about the traitor or a killer in disguise. */
import { expect, it } from 'vitest';
import { Game, isPart, type GameEvent } from '../src/sim/game';
import { HIMSELF } from '../src/sim/gimmick';
import { BOAT, PLACES, nearestPlace } from '../src/sim/island';
import { BEHIND, Story, placeOf } from '../src/story';

type Tip = Extract<GameEvent, { type: 'tip' }>;
const game = new Game(['Ann', 'Bob', 'Cat', 'Dan', 'Eve'].map((name, look) => ({ name, bot: false, look, wants: look > 1 ? 'survivor' as const : look ? 'traitor' as const : 'killer' as const })), 1, 1);
const { world } = game;
const killer = game.killer!, holder = world.players.find((p) => p.role === 'survivor')!;

/** What it says in the arms of one friend. Everybody stands still and far away. */
function heard(belly: number, guise = HIMSELF, near = false, last: () => void = () => undefined): Tip[] {
  const tips: Tip[] = [];
  Object.assign(world, { phase: 'play', killerWait: 0, belly });
  Object.assign(killer, { guise });
  const camp = PLACES[0];
  world.players.forEach((p) => Object.assign(p, { x: camp.x, z: camp.z }));
  Object.assign(killer, near ? { x: camp.x + 9 } : { x: camp.x + 60, z: camp.z + 60 });
  last();
  game.totem.holder = holder.id;
  for (let match = 1; match <= 12; match++) {
    world.time = 0;
    const story = new Story(game, match);
    for (let t = 0; t < 240; t += 0.25) {
      world.time += 0.25;
      story.step(0.25);
      tips.push(...game.events.splice(0).filter((e): e is Tip => e.type === 'tip' && e.to === holder.id && !e.by));
    }
  }
  return tips;
}

it('looks away when it names the wrong place for a part, and only then', () => {
  let lies = 0, truths = 0;
  for (const belly of [80, 30, 5]) for (const tip of heard(belly)) {
    const part = world.items.find((i) => isPart(i) && i.kind === tip.about);
    if (!part || !tip.place) continue;
    const lie = tip.place !== placeOf(part).name;
    expect(!!tip.aside, tip.text).toBe(lie);
    if (lie) lies++; else truths++;
  }
  expect(lies).toBeGreaterThan(10);
  expect(truths).toBeGreaterThan(10);
});

it('does the same for where he is', () => {
  const him = [80, 5].flatMap((belly) => heard(belly)).filter((t) => t.about === 'hunter' && t.place);
  expect(new Set(him.map((t) => !!t.aside)).size).toBe(2);
  for (const t of him) expect(!!t.aside, t.text).toBe(t.place !== nearestPlace(killer).name);
});

it('never looks at you when it speaks of the traitor, true or not', () => {
  const all = [80, 30, 5].flatMap((belly) => heard(belly)).filter((t) => t.about === 'snake');
  expect(all.length).toBeGreaterThan(5);
  for (const t of all) expect(t.aside, t.text).toBe(true);
});

it('nor when it tells who has a part, right or wrong', () => {
  const bob = world.players.find((p) => p.role === 'survivor' && p !== holder)!;
  const part = world.items.find(isPart)!;
  const was = part.holder;
  const all: Tip[] = [];
  part.holder = bob.id;
  const far = (tip: Tip) => /\b(Ann|Bob|Cat|Dan|Eve)\b/.test(tip.text) && tip.about === part.kind;
  for (const belly of [80, 5]) all.push(...heard(belly, HIMSELF, false, () => {
    const away = Math.atan2(BOAT.x, BOAT.z) + Math.PI;
    Object.assign(bob, { x: BOAT.x + Math.sin(away) * 90, z: BOAT.z + Math.cos(away) * 90, vx: Math.sin(away) * 3, vz: Math.cos(away) * 3 });
  }).filter(far));
  Object.assign(bob, { vx: 0, vz: 0 });
  part.holder = was;
  expect(new Set(all.map((t) => t.text.includes(bob.name))).size, 'right and wrong names').toBe(2);
  for (const t of all) expect(t.aside, t.text).toBe(true);
});

it('does not give him away while he plays a trick', () => {
  const straight = (tips: Tip[]) => tips.filter((t) => t.about === 'hunter' && !t.aside).length;
  expect(straight(heard(80))).toBeGreaterThan(0);
  for (const guise of [3, 98, 99]) expect(straight(heard(80, guise))).toBe(0);
  // Close by it says so with a straight face, but not when nobody there looks like him.
  const behind = (guise: number) => heard(80, guise, true).filter((t) => BEHIND.includes(t.text)).map((t) => !!t.aside);
  expect(behind(HIMSELF)).toContain(false);
  expect(new Set(behind(3))).toEqual(new Set([true]));
});
