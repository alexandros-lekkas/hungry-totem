/** What somebody who has never played needs on the screen in the first minute, and nothing on top of it. */
import { describe, expect, it, vi } from 'vitest';
import { BOAT, HIDING_SPOTS, dist } from '../src/sim/island';
import { mainOffer } from '../src/sim/offer';
import { madeUpPage, Box } from './page';
import { started } from './play';

const box = madeUpPage();
const { Hud } = await import('../src/hud');

/** `met`: who this browser has played before. */
function match(who: number, met: string[] = []) {
  localStorage.setItem('met', JSON.stringify(met));
  localStorage.setItem('learned', '[]');
  const game = started(3);
  const { world } = game;
  const p = world.players[who];
  const hud = new Hud();
  hud.begin(p, 'clown');
  return { game, world, p, hud };
}

describe('what to look for', () => {
  /** Seconds in which the three parts can be seen, of the first thirty, far from the boat. */
  const seconds = (met: string[]) => {
    const { world, p, hud } = match(1, met);
    // Far from the boat, from everybody and from everything that has a key.
    const spot = HIDING_SPOTS.map((s) => ({ x: s.x + 6, z: s.z + 6 })).find((s) => {
      Object.assign(p, s);
      return dist(s, BOAT) > 60 && world.players.every((q) => q === p || dist(q, s) > 30) && !mainOffer(world, p);
    })!;
    expect(spot).toBeTruthy();
    let seen = 0;
    for (let t = 1; t < 31; t += 0.1) {
      hud.update(world, p.id, t, 0.1, false, true);
      if (!box('goal').classList.contains('quiet')) seen += 0.1;
    }
    return seen;
  };
  it('stays in view in the first match', () => expect(seconds([])).toBeGreaterThan(29));
  it('makes room for whoever knows it', () => expect(seconds(['survivor'])).toBeLessThan(15));
});

it('is shown large at the start, also to whoever wakes up beside a bush', () => {
  const { world, p, hud } = match(1, ['survivor']);
  const spot = HIDING_SPOTS.find((s) => {
    Object.assign(p, { x: s.x, y: s.y, z: s.z });
    return world.players.every((q) => q === p || dist(q, s) > 30) && !!mainOffer(world, p);
  });
  expect(spot).toBeTruthy();
  for (let t = 1; t < 3; t += 0.1) hud.update(world, p.id, t, 0.1, false, true);
  expect(box('hud').classList.contains('opening')).toBe(true);
});

it('no eye lies on the keys a new killer is reading', () => {
  const made: (Box & { style: { transform?: string } })[] = [];
  vi.stubGlobal('document', { ...document, createElement: () => { const b = new Box(); made.push(b as never); return b; } });
  const { game, world, p, hud } = match(0);
  world.killerWait = 10;
  // He can walk and look already: newer versions teach that first.
  const { learned } = hud as unknown as { learned: Set<string> };
  learned.add('look').add('move');
  // Behind him: such a mark waits at the lower edge.
  hud.see = () => ({ x: 640, y: 380, behind: true });
  hud.event({ type: 'ping', x: p.x + 40, z: p.z, why: 'reveal' }, 1);
  void game;
  for (let t = 1; t < 3; t += 0.1) hud.update(world, p.id, t, 0.1, false, true);
  expect(box('hud').classList.contains('telling')).toBe(true);
  const y = made.map((b) => Number(/, (-?\d+)px/.exec(b.style.transform ?? '')?.[1])).filter(Number.isFinite);
  expect(y.length).toBeGreaterThan(0);
  // The row begins 150 px above the lower edge of 720.
  for (const at of y) expect(at).toBeLessThan(720 - 150 - 40);
});
