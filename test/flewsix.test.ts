/** Whoever flew counts, once the boat takes somebody too: at the end, beside the number, and for a computer traitor at the helm. */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { madeUpPage } from './page';
import { moveTo, people } from './play';

const at = madeUpPage();
afterAll(() => void vi.unstubAllGlobals());
vi.mock('../src/hud-icons', async (real) => ({ ...(await real<object>()), fetchIcons: () => undefined }));
vi.mock('../src/hud-map', async (real) => ({ ...(await real<object>()), drawMap: () => undefined, paintIsland: () => ({ next: () => ({ done: true, value: {} }) }) }));
const { Hud } = await import('../src/hud');
const { NIGHT } = await import('../src/nightwords');
const { tooFew, saysTonight } = await import('../src/story');
const { Bots } = await import('../src/sim/bots');
const { seatsFor } = await import('../src/sim/balloon');
const { Game, didWin } = await import('../src/sim/game');
const land = await import('../src/sim/island');
const { SurvivorBrain } = await import('../src/sim/survivorbot');
const { physicsReady } = await import('../src/sim/physics');
type Player = import('../src/sim/game').Player;
beforeAll(() => physicsReady);

/** Six players: `air` flew, `boat` sailed, the rest stayed. The killer is the first, a traitor the last. */
const six = (air: number, boat: number, traitor?: 'air' | 'boat') => Array.from({ length: 6 }, (_, id) => ({
  id, role: !id ? 'killer' : traitor && id === 5 ? 'traitor' : 'survivor', seat: (traitor === 'air' && id === 5) || (id > 0 && id <= air) ? 1 : 0,
  status: (traitor && id === 5) || (id > 0 && id <= air + boat) ? 'escaped' : 'ghost',
})) as Player[];

it('with six it does not matter how three get away, as long as the boat takes one of them', () => {
  const end = (...who: Parameters<typeof six>) => { const players = six(...who); return [didWin(players[0], players) ? 'killer' : 'crew', tooFew({ players, twist: undefined })]; };
  const few = 'Three had to escape.', sold = 'Three had to escape, not counting the traitor.';
  expect(end(0, 0)).toEqual(['killer', '']);
  expect(end(1, 2)).toEqual(['crew', '']);
  expect(end(0, 3)).toEqual(['crew', '']);
  expect(end(1, 1)).toEqual(['killer', few]);
  expect(end(1, 0)).toEqual(['killer', few]);
  expect(end(0, 2, 'air')).toEqual(['killer', sold]);
  expect(end(1, 1, 'boat')).toEqual(['killer', sold]);
  expect(end(1, 0, 'boat')).toEqual(['killer', sold]);
  expect(end(1, 2, 'boat')).toEqual(['crew', '']);
});

it('a computer traitor who casts off counts whoever flew', () => {
  const casts = (flown: number, aboard: number) => {
    const g = new Game(people(6).map((s, i) => ({ ...s, bot: true, wants: i === 0 ? 'killer' : i === 1 ? 'traitor' : 'survivor' })), 5, 7);
    const { world } = g, [, traitor, ...crew] = world.players;
    expect(traitor.role).toBe('traitor');
    Object.assign(world, { phase: 'play', time: 400, sailing: 20 });
    moveTo(traitor, land.BOAT.x, land.BOAT.z);
    crew.forEach((p, i) => (i < flown ? Object.assign(p, { status: 'escaped', seat: 1 }) : i < flown + aboard ? moveTo(p, land.BOAT.x, land.BOAT.z) : moveTo(p, 0, 0)));
    return (new SurvivorBrain(new Bots(g, 1), traitor) as unknown as { leaveNow(): boolean }).leaveNow();
  };
  expect([casts(0, 2), casts(1, 1), casts(1, 0)]).toEqual([true, true, true]);
  expect([casts(0, 3), casts(1, 2)]).toEqual([false, false]);
});

it('gives whoever flew a seat beside "3 must escape", and leaves the row to the boat where there is no number', () => {
  for (const [n, seats] of [[6, 5], [5, 3]]) {
    const { world } = new Game(people(n), 7, 3, undefined, undefined, 'balloon');
    Object.assign(world, { phase: 'play', killerWait: 0, time: 300, engine: 1, sailing: 20 });
    const [me, flew, ...rest] = world.players.filter((p) => p.role !== 'killer');
    moveTo(me, land.BOAT.x, land.BOAT.z);
    Object.assign(flew, { status: 'escaped', seat: 1 });
    for (const p of rest) moveTo(p, 0, 0);
    const hud = new Hud();
    hud.begin(me, world.killerLook);
    for (let t = 50; t < 52; t += 0.1) hud.update(world, me.id, t, 0.1, false, true);
    const html = at('state').innerHTML;
    expect(html).toContain('20s');
    expect(html.includes('3 must escape'), `${n}`).toBe(n === 6);
    expect(html.split('role="img"').length - 1, `${n}`).toBe(seats);
    expect(html.split('class="in"').length - 1, `${n}`).toBe(n === 6 ? 2 : 1);
  }
});

it('promises as many seats as there are, whoever says it', () => {
  // The board does not know how many will play, so it names no number.
  expect(NIGHT.balloon[2]).not.toMatch(/one|two/);
  for (const n of [5, 6, 7, 8]) expect(saysTonight(`Use the radio to call a balloon for ${['', 'one', 'two'][seatsFor(n)]}.`), `${n}`).toBe(true);
});

it('pairs each pocket picture with its key and a short explanation', async () => {
  const { GADGETS } = await import('../src/sim/gadgets');
  const { world } = new Game(people(5), 7, 3);
  const me = world.players.find((p) => p.role === 'survivor')!;
  Object.assign(world, { phase: 'play', time: 100, killerWait: 0 });
  const hud = new Hud();
  hud.begin(me, world.killerLook);
  const captions = new Set<string>();
  for (const kind of Object.keys(GADGETS)) {
    me.gadget = world.items.length;
    world.items.push({ ...world.items[0], id: me.gadget, kind: kind as keyof typeof GADGETS });
    hud.update(world, me.id, 100 + me.gadget, 0.1, false, true);
    const html = at('pocket').innerHTML;
    expect(html).toContain('<kbd>R</kbd>');
    const hint = html.match(/<span>([^<]+)<\/span>/)?.[1] ?? '';
    expect(hint).toBeTruthy();
    expect(hint.split(' ').length).toBeLessThanOrEqual(3);
    if (kind === 'umbrella') expect(hint).toBe('Block or glide');
    captions.add(hint);
  }
  expect(captions.size).toBe(Object.keys(GADGETS).length);
});
