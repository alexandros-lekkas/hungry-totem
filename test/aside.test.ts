/** The totem cannot look you in the eye when it lies, and its eyes prove nothing about the traitor or a killer in disguise. Nor do the birds. */
import { expect, it } from 'vitest';
import { Game, TICK, isPart, type GameEvent, type KillerLook } from '../src/sim/game';
import { HIMSELF, SUNK, UNSEEN, lush, masked } from '../src/sim/gimmick';
import { BOAT, DECOR, PLACES, dist, landHeight, type Vec2 } from '../src/sim/island';
import { BEHIND, Story, placeOf } from '../src/story';
import { meadow, moveTo, started } from './play';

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

/** He goes on the spot at this pace by the real rules, with everybody far off. Where birds went up, and what he passed for all the while. */
function runs(look: KillerLook, at: Vec2, speed: number, seconds: number, before: (game: Game) => void = () => undefined): { up: Vec2[]; guises: Set<number> } {
  const game = started(3);
  const k = game.killer!;
  game.world.killerLook = look;
  const hold = () => {
    game.world.players.forEach((p) => { if (p !== k) moveTo(p, at.x > 0 ? at.x - 70 : at.x + 70, at.z); });
    moveTo(k, at.x, at.z);
    Object.assign(k, { speed, vx: speed, vz: 0 });
  };
  hold();
  before(game);
  const up: Vec2[] = [];
  const guises = new Set<number>();
  for (let t = 0; t < seconds; t += TICK) {
    hold();
    game.step();
    guises.add(k.guise ?? HIMSELF);
    up.push(...game.events.splice(0).flatMap((e) => (e.type === 'sound' && e.name === 'flock' ? [{ x: e.x, z: e.z }] : [])));
  }
  return { up, guises };
}

it('leaves it to the birds to tell where he is, and they tell where he ran', () => {
  expect([80, 5].flatMap((belly) => heard(belly)).filter((t) => t.about === 'hunter' && t.place)).toEqual([]);
  const at = meadow();
  for (const look of ['fisherman', 'clown', 'hermit', 'junkman'] as const) {
    const { up } = runs(look, at, 6.6, 6);
    expect(up.length, look).toBe(1);
    expect(dist(up[0], at), look).toBeLessThan(10);
  }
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
  // Running with a friend's face on: that friend would be found out by the birds.
  const face = runs('clown', meadow(), 6.6, 6, (game) => game['gimmick'].wear(game.world, game.killer!));
  expect([...face.guises].every((guise) => masked({ guise }))).toBe(true);
  expect(face.up).toEqual([]);
  // Under water.
  let sea = { x: 0, z: 0 };
  for (let r = 100; !sea.x; r += 2) if (landHeight(r, 0) < -2) sea = { x: r, z: 0 };
  const sunk = runs('fisherman', sea, 6.6, 6);
  expect(sunk.guises).toContain(SUNK);
  expect(sunk.up).toEqual([]);
  // Gone among the plants, also when he has only just run in there.
  const plants = DECOR.find((d) => d.kind === 'bush' && landHeight(d.x, d.z) > 1.4 && lush(d))!;
  const gone = runs('hermit', plants, 0, 6);
  expect(gone.guises).toContain(UNSEEN);
  expect(gone.up).toEqual([]);
  // Close by it says so with a straight face, but not when nobody there looks like him.
  const behind = (guise: number) => heard(80, guise, true).filter((t) => BEHIND.includes(t.text)).map((t) => !!t.aside);
  expect(behind(HIMSELF)).toContain(false);
  expect(new Set(behind(3))).toEqual(new Set([true]));
});
