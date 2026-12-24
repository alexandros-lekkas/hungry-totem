/** What is thrown at somebody hits them, also when it bounces off their front: the crate, the barrel, the log. */
import { beforeAll, expect, it } from 'vitest';
import { Game, TICK, type Player } from '../src/sim/game';
import { landHeight } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, people, run } from './play';

beforeAll(() => physicsReady);

/** P1 picks this up and throws it, with a click, at whoever stands `far` before them, or `beside` the way. */
function thrown(kind: 'crate' | 'keg', who: number, far: number, beside = 0): { fell: boolean; at: Player; close: number } {
  const game = new Game(people(4), 1);
  Object.assign(game.world, { phase: 'play', killerWait: 0 });
  run(game, 0.5);
  game.world.time = 25;
  const m = meadow();
  const { players, props } = game.world;
  players.forEach((p, i) => moveTo(p, m.x + 50 + i * 2, m.z));
  const [a, at] = [players[1], players[who]];
  moveTo(at, m.x + beside, m.z);
  moveTo(a, m.x, m.z - far);
  a.aim = a.yaw = 0;
  const n = props.findIndex((o) => o.kind === kind);
  const o = { x: m.x, y: landHeight(m.x, m.z - far + 1.1) + 0.5, z: m.z - far + 1.1 };
  const bodies = game.physics.where();
  bodies[n] = [1, o.x, o.y, o.z, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0];
  game.physics.put(props.map((p, i) => (i === n ? { ...p, ...o } : { ...p })), game.world.items, bodies);
  Object.assign(props[n], o);
  run(game, 0.5, (id) => (id === 1 ? { grab: true } : {}));
  expect(a.grip).toBe(n);
  let [fell, close] = [false, 9];
  for (let i = 0; i < 80 && !fell; i++) {
    run(game, TICK, (id) => (id === 1 ? { act: i < 3, grab: i < 1, pitch: 0.1 } : {}));
    fell = at.limp > 0;
    close = Math.min(close, Math.hypot(props[n].x - at.x, props[n].z - at.z));
  }
  game.physics.free();
  return { fell, at, close };
}

it('a crate or a barrel in the face floors the killer, and takes no heart', () => {
  for (const kind of ['crate', 'keg'] as const) for (const far of [2.6, 4, 6]) {
    const { fell, at } = thrown(kind, 0, far);
    expect([kind, far, fell, at.hp]).toEqual([kind, far, true, 3]);
  }
});

it('a friend it hits falls too, and one that goes past hits nobody', () => {
  expect(thrown('crate', 2, 4).fell).toBe(true);
  for (const who of [0, 2]) {
    const { fell, close } = thrown('crate', who, 4, 1.7);
    expect([who, fell, close > 1.4 && close < 2.4]).toEqual([who, false, true]);
  }
});

it('one that comes down on a head floors him, one that comes down beside him does not', () => {
  for (const [who, off, falls] of [[0, 0, true], [0, 0.3, true], [2, 0, true], [0, 1.8, false], [2, 1.5, false]] as const) {
    const game = new Game(people(4), 1);
    Object.assign(game.world, { phase: 'play', killerWait: 0 });
    run(game, 0.5);
    game.world.time = 25;
    const m = meadow();
    game.world.players.forEach((p, i) => moveTo(p, m.x + 50 + i * 2, m.z));
    const at = game.world.players[who];
    moveTo(at, m.x, m.z);
    const n = game.world.props.findIndex((o) => o.kind === 'crate');
    const o = { x: m.x + off, y: landHeight(m.x, m.z) + 5, z: m.z };
    const bodies = game.physics.where();
    bodies[n] = [1, o.x, o.y, o.z, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0];
    game.physics.put(game.world.props.map((p, i) => (i === n ? { ...p, ...o } : { ...p })), game.world.items, bodies);
    Object.assign(game.world.props[n], o);
    game.fling(n, 0, -4, 0, 1);
    let fell = false;
    for (let i = 0; i < 90; i++) {
      run(game, TICK);
      fell ||= at.limp > 0;
    }
    expect([who, off, fell]).toEqual([who, off, falls]);
    game.physics.free();
  }
});
