/** Nobody finds the crank of the post office: first it winds itself, and only much later the right plate glows. */
import { beforeAll, expect, it } from 'vitest';
import { Game, TICK, idleInput, type Input } from '../src/sim/game';
import { LOCKS, dist, withLock } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { BOARD, GATE, PROJECTOR, fromHouse, plateX } from '../src/sim/vaulthouse';
import { WOUND, gateAt, out, plateAt, projectorAt, worksAt } from '../src/sim/vaults';

beforeAll(() => physicsReady);

function begin() {
  let game = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i === 1 ? 'killer' as const : 'survivor' as const })), 7, withLock(7, 'slides'));
  Object.assign(game.world, { phase: 'play', killerWait: 9999, time: 25 });
  game.world.players.forEach((p) => (p.here = true));
  const l = LOCKS[0];
  const put = (x: number, z: number, look: { x: number; z: number }) => {
    const p = game.world.players[0];
    Object.assign(p, fromHouse(l, x, z), { y: l.y, vx: 0, vy: 0, vz: 0, stun: 0, limp: 0 });
    p.aim = p.yaw = Math.atan2(look.x - p.x, look.z - p.z);
  };
  const heard: { name: string; x: number; z: number }[] = [];
  const listen = () => {
    const sound = game.sound.bind(game);
    game.sound = ((name: string, at: { x: number; z: number }, ...rest: []) => { heard.push({ name, x: at.x, z: at.z }); return (sound as (...a: unknown[]) => void)(name, at, ...rest); }) as typeof game.sound;
  };
  listen();
  const run = (seconds: number, keys: Partial<Input> = {}) => {
    for (let t = 0; t < seconds - TICK / 2; t += TICK) {
      for (const p of game.world.players) game.drive(p, { ...idleInput(p.aim), ...(p.id === 0 ? keys : {}) });
      game.step();
    }
  };
  const again = () => { game = loadGame(JSON.parse(JSON.stringify(saveGame(game)))); listen(); };
  return { l, put, run, heard, again, get game() { return game; }, get v() { return game.world.vaults![0]; }, get now() { return game.world.time; } };
}
const atGate = (m: ReturnType<typeof begin>) => m.put(GATE.x, GATE.z + 1.3, gateAt(m.l));

it('one at the gate: the lamp after 75 s, heard in both rooms, and no plate glows for another 75', () => {
  const m = begin();
  atGate(m);
  m.run(73);
  // Since the glimmer for whoever comes in it has been dark.
  expect([m.v.lit! < m.now - 60, m.v.helps, out(m.v, m.now)]).toEqual([true, false, false]);
  m.heard.length = 0;
  m.run(8);
  expect([out(m.v, m.now), m.v.helps, m.v.got, m.v.open]).toEqual([true, false, 0, false]);
  // As long as after a full pull, and no longer.
  expect(m.v.lit! - m.now).toBeGreaterThan(9);
  expect(m.v.lit! - m.now).toBeLessThanOrEqual(WOUND);
  expect(m.heard.filter((s) => s.name === 'newslide' && dist(s, worksAt(m.l)) < 0.1)).toHaveLength(1);
  expect(m.heard.filter((s) => s.name === 'drum' && dist(s, projectorAt(m.l)) < 0.1)).toHaveLength(5);
  // Whoever takes over the match goes on from there.
  m.again();
  m.heard.length = 0;
  m.run(30);
  expect(out(m.v, m.now)).toBe(false);
  m.run(34);
  expect([m.v.helps, m.heard.some((s) => s.name === 'drum')]).toEqual([false, false]);
  m.run(8);
  expect(m.v.helps).toBe(true);
});

it('somebody who pushes a plate after that is not given the answer for it', () => {
  const m = begin();
  atGate(m);
  m.run(80);
  const wrong = [0, 1, 2].find((k) => k !== m.v.answer[0])!;
  m.put(plateX(wrong), BOARD.z + 1, plateAt(m.l, wrong));
  m.run(TICK, { tapUse: true, use: true });
  expect(m.v.push![0]).toBe(wrong);
  m.run(20);
  expect(m.v.helps).toBe(false);
});

it('whoever has pushed a plate gets the answer after 75 s, as before', () => {
  const m = begin();
  m.put(PROJECTOR.x + 1.3, PROJECTOR.z, projectorAt(m.l));
  m.run(5.5, { use: true });
  const wrong = [0, 1, 2].find((k) => k !== m.v.answer[0])!;
  m.put(plateX(wrong), BOARD.z + 1, plateAt(m.l, wrong));
  m.run(TICK, { tapUse: true, use: true });
  expect(m.v.push![0]).toBe(wrong);
  atGate(m);
  m.run(66);
  expect([m.v.helps, m.v.lit! < m.now]).toEqual([false, true]);
  m.run(6);
  expect([m.v.helps, m.v.lit! < m.now]).toEqual([true, true]);
});

it('nobody inside, or only somebody who hides: it stays dark', () => {
  const m = begin();
  m.put(0, 14, gateAt(m.l));
  m.run(90);
  expect([m.v.lit, m.v.helps]).toEqual([0, false]);
  const vaults = (m.game as unknown as { vaults: { step(dt: number): void } }).vaults;
  atGate(m);
  m.game.world.players[0].hiding = 0;
  for (let t = 0; t < 90; t += TICK) vaults.step(TICK);
  expect([m.v.lit, m.v.helps]).toEqual([0, false]);
  // The same without hiding, so that this proves something.
  m.game.world.players[0].hiding = -1;
  for (let t = 0; t < 90; t += TICK) vaults.step(TICK);
  expect(m.v.lit).toBeGreaterThan(0);
});
