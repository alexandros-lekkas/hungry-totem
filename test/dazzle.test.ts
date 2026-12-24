/** The Hermit among plants and other people's light: who finds him, what it costs him, and who walks past in the dark. */
import { beforeAll, expect, it } from 'vitest';
import { GONE, isFood, type Input, type Player } from '../src/sim/game';
import { UNSEEN, lush } from '../src/sim/gimmick';
import { DECOR, clearLine, dist, landHeight } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { moveTo, run, started } from './play';

beforeAll(() => physicsReady);

/** He is gone in a bush, and somebody stands so far away from him. */
function near(far: number, how: (a: Player, give: () => void, coconut: () => void) => void, keys: Partial<Input> = {}) {
  const g = started(3), w = g.world;
  w.killerLook = 'hermit';
  const [k, a, b] = w.players;
  const bush = DECOR.find((d) => d.kind === 'bush' && landHeight(d.x, d.z) > 1 && lush({ x: d.x + 1.3, z: d.z }) && w.props.every((p) => dist(p, d) > 6)
    && landHeight(d.x + 5.3, d.z) > 0.6 && clearLine({ x: d.x + 5.3, z: d.z }, { x: d.x + 1.3, z: d.z }))!;
  moveTo(b, bush.x + 60, bush.z);
  moveTo(a, bush.x + 40, bush.z);
  moveTo(k, bush.x + 1.3, bush.z);
  a.lantern = b.lantern = false;
  run(g, 1.5);
  expect(k.guise).toBe(UNSEEN);
  moveTo(a, k.x + far, k.z);
  how(a, () => {
    const part = g.parts[0];
    g.physics.takeItem(part.id);
    part.holder = a.id;
    a.carry = part.id;
  }, () => {
    // What is in the bag is out of the world.
    const c = w.items.find((i) => isFood(i) && !i.fake)!;
    g.physics.takeItem(c.id);
    c.holder = GONE;
  });
  a.aim = a.yaw = -Math.PI / 2;
  run(g, 0.1, (id) => (id === a.id ? keys : {}));
  const seen = { gone: k.guise === UNSEEN, stun: k.stun };
  const from = { x: k.x, z: k.z };
  let floored = false;
  if (keys.feed) for (let t = 0; t < 90; t++) {
    run(g, 1 / 60);
    floored ||= k.limp > 0;
  }
  run(g, 0.4, (id) => (id === 0 ? { mx: 1, sprint: true } : {}));
  const came = dist(k, from);
  g.physics.free();
  return { ...seen, came, floored };
}

it('is not found by somebody who carries a part: their lantern is put away', () => {
  expect(near(4, (a, give) => { a.lantern = true; give(); }).gone).toBe(true);
});

it('is not found in the dark, nor by a light further off', () => {
  expect(near(4, () => undefined).gone).toBe(true);
  expect(near(5.5, (a) => { a.lantern = true; }).gone).toBe(true);
});

it('is floored by a coconut thrown at his eyes', () => {
  expect(near(5.5, (a, _, coconut) => { a.food = 1; coconut(); }, { feed: true, yaw: -Math.PI / 2 }).floored).toBe(true);
});
