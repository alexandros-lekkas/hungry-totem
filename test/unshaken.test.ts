/** Nothing shakes faster the longer a match lasts. */
import { beforeAll, expect, it, vi } from 'vitest';
import type { Player, World } from '../src/sim/game';
import { bodies } from './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, makeBody, lookKey } = await import('../src/render/person');
const { Motion, C } = await import('../src/render/motion');
const { NooseScene } = await import('../src/render/noose');
const { Effects } = await import('../src/render/effects');

beforeAll(async () => {
  makeBody('2');
  await bodies();
  Motion.ground = (_x, _z, y) => y;
});

const DT = 1 / 60;
const stands = () => ({ id: 1, role: 'survivor', look: 2, status: 'up', x: 0, y: 2, z: -3, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 100, tired: false, grounded: true,
  pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false } as unknown as Player);

/** How much these joints change their speed from one picture to the next, on the whole: a buzz does it all the time. */
function shaken(from: number, seconds: number, joints: number[], at: (p: Player, t: number, time: number) => Player): number {
  const person = new Person(makeBody(lookKey(stands(), 'fisherman')), false);
  const pose = (person as unknown as { motion: { pose: ArrayLike<number> } }).motion.pose;
  const rows: number[][] = [];
  for (let n = -90; n * DT < seconds; n++) {
    person.update(at(stands(), n * DT, from + n * DT), DT, from + n * DT, { scared: 0 });
    if (n > 3) rows.push(Array.from(pose));
  }
  let sum = 0;
  for (let n = 2; n < rows.length; n++) for (const i of joints) sum += (rows[n][i] - 2 * rows[n - 1][i] + rows[n - 2][i]) ** 2;
  return Math.sqrt(sum / (rows.length - 2));
}

const cases: [string, number, number[], (p: Player, t: number, time: number) => Player][] = [
  // The free leg and both hands.
  ['who hangs in a loop', 3.9, [C.gx, C.gy, C.gz, C.lx, C.rx], (p, t, time) => {
    if (t <= 0.05) return p;
    const scene = Object.create(NooseScene.prototype) as { pose(w: World, p: Player): Player };
    return scene.pose({ time, nooses: [{ off: time - t, who: 1 }], players: [] } as unknown as World, { ...p, snared: 5 } as Player);
  }],
];
it.each(cases)('%s moves as calmly after ten minutes as after twenty seconds', (_what, seconds, joints, at) => {
  const early = shaken(20, seconds, joints, at);
  expect(early).toBeGreaterThan(0);
  expect(shaken(600, seconds, joints, at)).toBeLessThan(early * 1.6);
});

it('beats over somebody who is down once or twice a second, however late it is', () => {
  const beats = (from: number) => {
    const sizes: number[] = [];
    const fx = Object.create(Effects.prototype) as { downed(p: Player, w: World, own: boolean): void };
    const dots = { now: from, pin: (...a: unknown[]) => { if (a.length > 6) sizes.push(a[4] as number); } };
    Object.assign(fx, { dots, dt: DT, beats: [], mine: 0, away: () => 6, often: () => false });
    // The heart comes first, then the ring on the ground.
    for (let n = 0; n < 600; n++) { dots.now += DT; fx.downed({ ...stands(), status: 'down', bleed: 30 - n * DT } as Player, { players: [] } as unknown as World, false); }
    const heart = sizes.filter((_, i) => i % 2 === 0);
    return heart.filter((v, i) => i && i < heart.length - 1 && v > 1.1 && v > heart[i - 1] && v >= heart[i + 1]).length;
  };
  for (const from of [20, 600]) {
    expect(beats(from)).toBeGreaterThan(8);
    expect(beats(from)).toBeLessThan(20);
  }
});
