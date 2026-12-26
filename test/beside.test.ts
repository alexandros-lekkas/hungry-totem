/** One friend starts the night beside the bees' nest, or the umbrella where there is none. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ELBOW_ROOM, roomy, viewFrom } from '../src/sim/arrive';
import { Game } from '../src/sim/game';
import { CAMP, dist, makeRng } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { STANDS } from '../src/sim/prizes';
import { joined } from '../src/sim/stranded';
import { LONG, people } from './play';

type Inside = { leadToPrize(luck: number): void };
const inside = Game.prototype as unknown as Inside;
const lead = inside.leadToPrize;
const where = (g: Game) => g.world.players.map(({ x, y, z, yaw, aim }) => ({ x, y, z, yaw, aim }));
beforeAll(() => physicsReady);

describe('a start beside a prize', () => {
  it('each friend can have it, nobody else moves, and it is as far from him and the parts as any start', () => {
    let found = 0;
    const islands = LONG ? 60 : 8;
    for (let n = 0; n < islands; n++) {
      const spy = vi.spyOn(inside, 'leadToPrize').mockImplementation(() => undefined);
      const g = new Game(people(5), n + 1, n * 31 + 5);
      spy.mockRestore();
      const before = where(g);
      const friends = g.world.players.filter((p) => p.role !== 'killer');
      const stand = STANDS.find((s) => s.kind === 'hive') ?? STANDS.find((s) => s.kind === 'umbrella');
      friends.forEach((one, i) => {
        g.world.players.forEach((p, k) => Object.assign(p, before[k]));
        lead.call(g, (i + 0.5) / friends.length);
        const now = where(g);
        g.world.players.forEach((p, k) => p === one || expect(now[k]).toEqual(before[k]));
        if (now[one.id].x === before[one.id].x) return;
        found++;
        const far = Math.hypot(one.x - stand!.x, one.z - stand!.z);
        expect(far).toBeGreaterThan(1.9);
        expect(far).toBeLessThan(3.3);
        // Looking at it, but not so that one's own back covers it.
        expect(Math.sin(one.yaw) * (stand!.x - one.x) + Math.cos(one.yaw) * (stand!.z - one.z)).toBeCloseTo(far * Math.cos(0.3), 3);
        expect(one.aim).toBe(one.yaw);
        expect(dist(one, CAMP)).toBeGreaterThan(45);
        for (const o of g.parts) expect(dist(o, one)).toBeGreaterThan(38);
        for (const o of g.world.players) if (o !== one) expect(dist(o, one)).toBeGreaterThan(12);
        expect(roomy(one, 0.2) && joined(one.x, one.z)).toBe(true);
        // A lantern's post stood before their nose in the Palm Grove.
        expect(viewFrom(one, one.aim)).toBeGreaterThanOrEqual(ELBOW_ROOM);
      });
      g.physics.free();
    }
    // Four friends on each island where there is a place for it, which is about every second one.
    expect(found).toBeGreaterThan(islands * 4 * 0.25);
  });

  it('who it is comes from the secret numbers, where there are any, and not from the open ones', () => {
    const drawn: number[] = [];
    const spy = vi.spyOn(inside, 'leadToPrize').mockImplementation((luck) => void drawn.push(luck));
    for (const secret of [undefined, undefined, 1, 2]) new Game(people(5), 7, 5, secret === undefined ? undefined : makeRng(secret)).physics.free();
    spy.mockRestore();
    expect(drawn[0]).toBe(drawn[1]);
    expect(new Set(drawn).size).toBe(3);
  });
});
