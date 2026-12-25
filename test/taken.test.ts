/** A theft: what the overlay tells about it, and to whom. */
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import story from '../src/story.ts?raw';
import { madeUpPage } from './page';

const at = madeUpPage();
afterAll(() => void vi.unstubAllGlobals());
vi.mock('../src/hud-map', () => ({ drawMap: () => undefined, placeIcon: () => '', paintIsland: () => ({ next: () => ({ done: true, value: {} }) }) }));
vi.mock('../src/hud-icons', async (real) => ({ ...(await real<object>()), fetchIcons: () => undefined }));

const { Hud } = await import('../src/hud');
const { Game, IN_BOAT, ON_GROUND, isPart } = await import('../src/sim/game');
const { fillWithBots } = await import('../src/net/lobby');
const { KNOWN, OUT, Taken } = await import('../src/taken');
const { face } = await import('../src/hud-icons');

/** Open ground, so that nothing stands between two people. */
vi.mock('../src/sim/island', async (real) => {
  // Read anew each time: where the boat lies is only known once there is an island.
  const all = await real<Record<string, unknown>>();
  return Object.defineProperties({}, Object.fromEntries(Object.keys(all).map((k) => [k, { enumerable: true, get: () => (k === 'clearLine' ? () => clear : all[k]) }])));
});
let clear = true;
beforeEach(() => {
  clear = true;
  // Somebody who knows the keys: a newcomer's signs hold the news back until they have walked.
  localStorage.setItem('learned', '["look","move","run","map","throw","heavy"]');
});

function match() {
  const { world } = new Game(fillWithBots([{ name: 'Ann', look: 0, bot: false, wants: 'survivor' }], 5), 7, 3);
  Object.assign(world, { phase: 'play', killerWait: 0, time: 100 });
  const me = world.players[0];
  const thief = world.players.find((p) => p !== me && p.role !== 'killer')!;
  const other = world.players.find((p) => p !== me && p !== thief && p.role !== 'killer')!;
  const killer = world.players.find((p) => p.role === 'killer')!;
  const part = world.items.find(isPart)!;
  Object.assign(me, { x: 0, y: 1, z: 0, aim: 0 });
  // Behind me and far off.
  Object.assign(thief, { x: 0, y: 1, z: -80 });
  Object.assign(other, { x: 60, y: 1, z: 60 });
  Object.assign(killer, { x: 200, y: 1, z: 200 });
  part.holder = IN_BOAT;
  return { world, me, thief, other, killer, part };
}

it('nobody far away is told who has it', () => {
  const { world, me, thief, part } = match();
  const taken = new Taken();
  taken.update(world, me);
  part.holder = thief.id;
  taken.update(world, me);
  expect(taken.secret.has(part.id)).toBe(true);
  // Near, but behind my back, or behind a wall.
  thief.z = -(KNOWN - 5);
  taken.update(world, me);
  expect(taken.secret.has(part.id)).toBe(true);
  thief.z = KNOWN - 5;
  clear = false;
  taken.update(world, me);
  expect(taken.secret.has(part.id)).toBe(true);
  // Before my eyes. And what I saw I know, however far they run.
  clear = true;
  taken.update(world, me);
  expect(taken.secret.has(part.id)).toBe(false);
  thief.z = -90;
  taken.update(world, me);
  expect(taken.secret.has(part.id)).toBe(false);
});

it('the thief may put it down and lift it again, and is still not named', () => {
  const { world, me, thief, other, part } = match();
  const taken = new Taken();
  for (const holder of [IN_BOAT, thief.id, ON_GROUND, thief.id]) {
    part.holder = holder;
    taken.update(world, me);
  }
  expect(taken.secret.has(part.id)).toBe(true);
  // Whoever finds it lying is no thief.
  for (const holder of [ON_GROUND, other.id]) {
    part.holder = holder;
    taken.update(world, me);
  }
  expect(taken.secret.size).toBe(0);
});

it('it does not stay a secret for ever, and a part that was found never is one', () => {
  const { world, me, thief, other, part } = match();
  const taken = new Taken();
  taken.update(world, me);
  part.holder = thief.id;
  taken.update(world, me);
  world.time += OUT + 1;
  taken.update(world, me);
  expect(taken.secret.size).toBe(0);
  const found = world.items.filter(isPart)[1];
  found.holder = other.id;
  taken.update(world, me);
  expect(taken.secret.size).toBe(0);
});

it('the corner shows a question mark instead of the thief', () => {
  const { world, me, thief, part } = match();
  const hud = new Hud();
  hud.begin(me, world.killerLook);
  let t = 50;
  const run = (seconds: number) => { for (const end = t + seconds; t < end; t += 0.1) hud.update(world, 0, t, 0.1, false, true); };
  run(8);
  part.holder = thief.id;
  thief.carry = part.id;
  run(1);
  const html = at('goal').innerHTML;
  expect(html).toContain('unknown');
  expect(html).not.toContain(face(thief.look));
  // In front of me.
  thief.z = 8;
  run(1);
  expect(at('goal').innerHTML).not.toContain('unknown');
});

it('whoever is chased meanwhile is told when it is over', () => {
  const { world, me, thief, killer, part } = match();
  const hud = new Hud();
  hud.begin(me, world.killerLook);
  let t = 50;
  const run = (seconds: number) => { for (const end = t + seconds; t < end; t += 0.1) hud.update(world, 0, t, 0.1, false, true); };
  run(8);
  killer.x = 0;
  killer.z = 6;
  run(1);
  expect(at('hud').classList.contains('chased')).toBe(true);
  part.holder = thief.id;
  thief.carry = part.id;
  hud.event({ type: 'news', text: `Somebody took the ${part.kind} out of the boat` }, t);
  run(12);
  expect(at('news').innerHTML).toBe('');
  killer.x = 200;
  killer.z = 200;
  run(3);
  expect(at('news').innerHTML).toContain('Somebody took');
  expect(at('goal').classList.contains('quiet')).toBe(false);
  run(12);
  expect(at('news').innerHTML).toBe('');
  expect(at('goal').classList.contains('quiet')).toBe(true);
});

it('a traitor caught while I ran is told as well, and before a theft', () => {
  const { world, me, thief, killer, part } = match();
  const hud = new Hud();
  hud.begin(me, world.killerLook);
  let t = 50;
  const run = (seconds: number) => { for (const end = t + seconds; t < end; t += 0.1) hud.update(world, 0, t, 0.1, false, true); };
  run(8);
  Object.assign(killer, { x: 0, z: 6 });
  run(1);
  // Word for word as the story says it.
  expect(story).toContain("this.news('A traitor was caught')");
  hud.event({ type: 'news', text: 'A traitor was caught' }, t);
  run(1);
  part.holder = thief.id;
  hud.event({ type: 'news', text: `Somebody took the ${part.kind} out of the boat` }, t);
  run(10);
  expect(at('news').innerHTML).toBe('');
  Object.assign(killer, { x: 200, z: 200 });
  run(3);
  expect(at('news').innerHTML).toContain('A traitor was caught');
  run(12);
  expect(at('news').innerHTML).toBe('');
});

it('nor is it told any more once the part is back', () => {
  const { world, me, thief, killer, part } = match();
  const hud = new Hud();
  hud.begin(me, world.killerLook);
  let t = 50;
  const run = (seconds: number) => { for (const end = t + seconds; t < end; t += 0.1) hud.update(world, 0, t, 0.1, false, true); };
  run(8);
  Object.assign(killer, { x: 0, z: 6 });
  run(1);
  part.holder = thief.id;
  hud.event({ type: 'news', text: `Somebody took the ${part.kind} out of the boat` }, t);
  run(2);
  part.holder = IN_BOAT;
  Object.assign(killer, { x: 200, z: 200 });
  run(4);
  expect(at('news').innerHTML).toBe('');
});

it('a leaving boat that is stopped says so', () => {
  const { world, me } = match();
  const hud = new Hud();
  hud.begin(me, world.killerLook);
  let t = 50;
  const run = (seconds: number) => { for (const end = t + seconds; t < end; t += 0.1) hud.update(world, 0, t, 0.1, false, true); };
  run(8);
  world.engine = 1;
  world.sailing = 30;
  run(2);
  expect(at('state').className).toContain('sail');
  world.engine = world.sailing = 0;
  run(1);
  expect(at('state').className).toBe('stopped');
  expect(at('state').innerHTML).not.toBe('');
  run(8);
  expect(at('state').innerHTML).toBe('');
});

it('a friend who died while I ran is still shown when it is over', () => {
  const { world, me, other, killer } = match();
  const hud = new Hud();
  hud.begin(me, world.killerLook);
  let t = 50;
  const run = (seconds: number) => { for (const end = t + seconds; t < end; t += 0.1) hud.update(world, 0, t, 0.1, false, true); };
  run(8);
  Object.assign(killer, { x: 0, z: 6 });
  run(1);
  other.status = 'ghost';
  run(12);
  Object.assign(killer, { x: 200, z: 200 });
  run(3);
  expect(at('hud').classList.contains('chased')).toBe(false);
  expect(at('crew').classList.contains('quiet')).toBe(false);
  run(8);
  expect(at('crew').classList.contains('quiet')).toBe(true);
});
