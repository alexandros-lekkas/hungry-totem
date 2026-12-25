/** Rope loops on the roads (sim/noose.ts). */
import { describe, expect, it } from 'vitest';
import { HANGS, HANGS_KILLER, TREE, nooseOf } from '../src/sim/noose';
import { TICK, type Game } from '../src/sim/game';
import { masked } from '../src/sim/gimmick';
import { dist, gapTo, isBlocked, landHeight, solidsAt } from '../src/sim/island';
import { mainOffer } from '../src/sim/offer';
import { cleanInfo, packInfo } from '../src/net/wire';
import { moveTo, run, started } from './play';

/** Everybody far from each other, and a loop nobody has stepped into. */
function laid(seed = 3) {
  const game = started(4, seed);
  game.nooses.lay();
  const [n] = game.world.nooses!;
  game.world.players.forEach((p, i) => moveTo(p, n.x + 45 + i * 4, n.z));
  return { game, n, killer: game.world.players[0], a: game.world.players[1], b: game.world.players[2] };
}
const step = (game: Game, who: number) => { const [n] = game.world.nooses!; moveTo(game.world.players[who], n.x + 0.2, n.z, n.y + 0.05); run(game, 0.2); };

describe('a loop on the road', () => {
  it('lies where it can be walked round, by a tree that has room', () => {
    let all = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const game = started(5, seed);
      const before = JSON.stringify(game.world);
      game.nooses.lay();
      const list = game.world.nooses!;
      all += list.length;
      for (const n of list) {
        expect(n.y).toBeCloseTo(landHeight(n.x, n.z), 6);
        const [dx, dz] = [Math.sin(n.turn), Math.cos(n.turn)];
        for (const d of [1.2, 1.8, 2.4]) expect(isBlocked(n.x - dx * d, n.z - dz * d)).toBe(false);
        const tree = { x: n.x + dx * TREE, z: n.z + dz * TREE };
        expect(solidsAt(tree.x, tree.z).every((o) => gapTo(o, tree.x, tree.z) >= 0.7)).toBe(true);
        for (const p of game.world.players) expect(dist(p, n)).toBeGreaterThan(20);
      }
      expect(JSON.stringify({ ...game.world, nooses: undefined })).toBe(before);
    }
    expect(all).toBeGreaterThanOrEqual(36);
  });

  it('takes one foot, once, and empties the hands', () => {
    const { game, n, a, b } = laid();
    const part = game.world.items.find((i) => i.kind === 'battery')!;
    a.carry = part.id;
    part.holder = a.id;
    step(game, 1);
    expect(nooseOf(game.world, a)).toBe(n);
    expect(a.carry).toBe(-1);
    expect(a.hp).toBe(3);
    expect(game.events.some((e) => e.type === 'sound' && e.name === 'whip')).toBe(true);
    const at = { x: a.x, z: a.z };
    run(game, 1, (id) => (id === 1 ? { mx: 1 } : {}));
    expect(dist(a, at)).toBeLessThan(0.05);
    a.snared = 0;
    run(game, TICK);
    moveTo(a, n.x + 40, n.z);
    step(game, 2);
    expect(b.snared).toBe(0);
  });

  it('gives after a while, sooner for whoever struggles, and at once by a friend', () => {
    const alone = (tap: boolean) => {
      const { game, a } = laid();
      step(game, 1);
      let t = 0;
      for (; a.snared > 0 && t < 20; t += TICK) run(game, TICK, (id) => (id === 1 && tap ? { jump: Math.floor(t * 10) % 2 === 0 } : {}));
      return t;
    };
    expect(alone(false)).toBeGreaterThan(HANGS - 0.5);
    expect(alone(true)).toBeLessThan(6);
    expect(alone(true)).toBeGreaterThan(3.5);
    const { game, n, a, b } = laid();
    step(game, 1);
    moveTo(b, n.x - 1, n.z, n.y + 0.05);
    b.yaw = b.aim = Math.PI / 2;
    run(game, 0.1);
    run(game, TICK, (id) => (id === 2 ? { tapUse: true, aim: Math.PI / 2 } : {}));
    run(game, TICK);
    expect(a.snared).toBe(0);
    expect(n.who).toBe(-1);
  });

  it('holds the killer too, not as long, and he cannot strike from there', () => {
    const { game, n, killer } = laid();
    step(game, 0);
    expect(nooseOf(game.world, killer)).toBe(n);
    expect(killer.snared).toBeLessThanOrEqual(HANGS_KILLER);
    const swings = killer.swings;
    run(game, 1, (id) => (id === 0 ? { act: true } : {}));
    expect(killer.swings).toBe(swings);
  });

  it('takes a borrowed face off, or the shorter time would tell who it is', () => {
    const { game, killer, a } = laid();
    Object.assign(game.world, { killerLook: 'clown' });
    killer.guise = a.look;
    expect(masked(killer)).toBe(true);
    step(game, 0);
    expect(killer.snared).toBeGreaterThan(0);
    expect(masked(killer)).toBe(false);
  });

  it('is jumped over', () => {
    const { game, n, a } = laid();
    moveTo(a, n.x, n.z, n.y + 0.7);
    a.vy = 3;
    a.grounded = false;
    run(game, TICK * 3);
    expect(n.off).toBe(0);
  });

  it('lets nobody drag them off, but a friend still frees them and the killer still hits', () => {
    for (const who of [2, 0]) {
      // By the rope, looking at whoever hangs.
      const by = () => {
        const { game, n, a } = laid();
        step(game, 1);
        const p = game.world.players[who];
        moveTo(p, n.x - 1, n.z, n.y + 0.05);
        p.yaw = p.aim = Math.PI / 2;
        run(game, 0.1);
        return { game, n, a, p };
      };
      const { game, n, a, p } = by();
      const at = { x: a.x, z: a.z };
      run(game, 0.3, (id) => (id === who ? { grab: true, aim: Math.PI / 2 } : {}));
      expect(p.grip).toBe(-1);
      run(game, 2, (id) => (id === who ? { grab: true, aim: Math.PI / 2, mx: -1 } : {}));
      expect(dist(p, n)).toBeGreaterThan(2);
      expect(dist(a, at)).toBeLessThan(0.05);
      expect(a.heldBy).toBe(-1);
      expect(nooseOf(game.world, a)).toBe(n);
      // The same hands do hold somebody who does not hang.
      const free = by();
      free.a.snared = 0;
      run(free.game, 1);
      run(free.game, 0.3, (id) => (id === who ? { grab: true, aim: Math.PI / 2 } : {}));
      expect(free.a.heldBy).toBe(who);

      const near = by();
      run(near.game, TICK, (id) => (id === who ? { aim: Math.PI / 2, ...(who ? { tapUse: true } : { act: true }) } : {}));
      run(near.game, who ? TICK : 1.2);
      expect(near.a.hp).toBe(who ? 3 : 2);
      expect(near.a.snared).toBe(0);
      expect(near.n.who).toBe(-1);
    }
  });

  it('a blow brings them down', () => {
    const { game, n, a } = laid();
    step(game, 1);
    game.topple(a, 1, 4, 3, 0);
    run(game, TICK * 2);
    expect(a.snared).toBe(0);
    expect(n.who).toBe(-1);
  });

  it('is told to guests as it is', () => {
    const { game } = laid();
    step(game, 1);
    const told = cleanInfo(JSON.parse(JSON.stringify(packInfo(game.world))));
    expect(told?.world.nooses).toEqual(game.world.nooses);
    expect(mainOffer(game.world, game.world.players[1])?.does).toBe('snare');
  });
});
