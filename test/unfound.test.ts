/** The totem's free help: about a part nobody of the crew has seen yet, not about the one they all stand before. */
import { expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { Game, IN_BOAT, ON_GROUND, TICK, type GameEvent, type Item, type Player } from '../src/sim/game';
import { PLACES, dist, nearestPlace } from '../src/sim/island';
import { loadGame, saveGame } from '../src/sim/save';

type Tip = Extract<GameEvent, { type: 'tip' }> & { at: number };
type Inside = { found: Set<number>; sinceFind: number; sinceHit: number; tickStalls: (dt: number) => void; story: { step: (dt: number) => void } };
const inside = (game: Game) => game as unknown as Inside;

/** Four stand before the fuel can, which is locked. Only the clock of the help and the voice run, so it is quick. */
function atTheCan() {
  const game = new Game(['Ann', 'Bob', 'Cat', 'Dan', 'Eve'].map((name, look) => ({ name, bot: false, look, wants: look ? 'survivor' as const : 'killer' as const })), 1, 3041);
  const [can] = game.parts;
  Object.assign(game.world, { phase: 'play', killerWait: 999 });
  can.stuck = 3;
  for (const p of game.world.players) if (p.role !== 'killer') stand(p, can);
  return { game, can };
}
const stand = (p: Player, part: Item) => Object.assign(p, { x: part.x + 0.5, y: part.y, z: part.z });
function listen(game: Game, seconds: number): Tip[] {
  const tips: Tip[] = [];
  for (let t = 0; t < seconds; t += TICK) {
    game.world.time += TICK;
    // Somebody is always being hit.
    inside(game).sinceHit = 0;
    inside(game).tickStalls(TICK);
    inside(game).story.step(TICK);
    for (const e of game.events.splice(0)) if (e.type === 'tip' && game.parts.some((i) => i.kind === e.about)) tips.push({ ...e, at: game.world.time });
  }
  return tips;
}

it('tells everybody a riddle about a part nobody has seen, then its place, while the first is known and locked', () => {
  const { game, can } = atTheCan();
  const from = game.world.time;
  const tips = listen(game, 200);
  const next = game.parts.filter((i) => i !== can).sort((a, b) => dist(a, can) - dist(b, can))[0];
  // Before that everybody may get a riddle of their own, true or not. Never the killer.
  expect(tips.filter((e) => e.to === game.killer!.id)).toEqual([]);
  const helped = tips.filter((e) => e.about === next.kind && e.at > from + 74.9);
  for (const p of game.world.players) if (p !== game.killer) {
    const [riddle, name, ...more] = helped.filter((e) => e.to === p.id);
    expect(more).toEqual([]);
    expect(riddle.at - from).toBeCloseTo(75, 0);
    expect(riddle).not.toHaveProperty('place');
    expect(name.at - from).toBeCloseTo(120, 0);
    expect(name.place).toBe(nearestPlace(next).name);
  }
  expect(new Set(helped.map((e) => e.text)).size).toBe(2);
  expect(tips.filter((e) => e.about === can.kind)).toEqual([]);
});

it('begins again with every new part they see, also after the match was saved', () => {
  let { game, can } = atTheCan();
  listen(game, 60);
  const [a, b] = game.parts.filter((i) => i !== can);
  stand(game.world.players.find((p) => p.role !== 'killer')!, a);
  listen(game, 1);
  expect([...inside(game).found].sort()).toEqual([can.id, a.id].sort());
  game = loadGame(JSON.parse(JSON.stringify(saveGame(game))));
  expect([...inside(game).found].sort()).toEqual([can.id, a.id].sort());
  const from = game.world.time;
  const [first] = listen(game, 90).filter((e) => e.about === b.kind && e.at > from + 70);
  expect(first.at - from).toBeCloseTo(74, -1);
  expect(game.parts.find((i) => i.id === b.id)!.holder).toBe(ON_GROUND);
});

it('makes computer players set out for the place once everybody was told', () => {
  const { game, can } = atTheCan();
  const bots = new Bots(game, 1);
  const crew = game.world.players.filter((p) => p !== game.killer);
  for (const p of crew) p.bot = true;
  // The further one: a stroll would not lead there.
  const next = game.parts.filter((i) => i !== can).sort((a, b) => dist(b, can) - dist(a, can))[0];
  const place = PLACES.find((q) => q.name === nearestPlace(next).name)!;
  Object.assign(inside(game), { found: new Set([can.id]), sinceFind: 119.9, helping: next.id });
  can.holder = IN_BOAT;
  const going = new Set<number>();
  for (let t = 0; t < 15; t += TICK) {
    for (const p of game.world.players) if (p !== game.killer) game.drive(p, bots.think(p));
    game.step();
    for (const e of game.events.splice(0)) bots.hear(e);
    if (t > 1) for (const p of crew) {
      const job = (bots as unknown as { brains: Map<number, { job?: { do: string; haunt?: { x: number; z: number } } }> }).brains.get(p.id)?.job;
      if (job?.do === 'explore' && job.haunt && dist(job.haunt, place) < 3) going.add(p.id);
    }
  }
  expect(going.size).toBeGreaterThan(1);
});
