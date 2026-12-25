/** Through your own eyes: a blow, going down and pulling yourself up never throw the picture about. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Eye } from '../src/render/camera';
import type { Input, Player } from '../src/sim/game';
import { Pose } from '../src/sim/move';
import { SPOTS, buildIsland, fits, floorAt, sizeFor } from '../src/sim/island';
import { meadow, moveTo, run, started } from './play';

const DEG = 180 / Math.PI;
/** The first island from the fifth on with open ground: not each of them has it. */
let field = 5;
for (; ; field++) { buildIsland(field, sizeFor(3)); try { meadow(); break; } catch (e) { if (field > 40) throw e; } }

/** Every picture of a first-person player while `each` plays: height, pitch and roll. */
function watch(seconds: number, begin: (game: ReturnType<typeof started>, me: Player) => void, keys = {}, others: (id: number, t: number) => Partial<Input> = () => ({})) {
  const game = started(3, field), me = game.world.players[1], at = meadow();
  moveTo(me, at.x, at.z);
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150), eye = new Eye(camera);
  eye.begin();
  const seen: { y: number; feet: number; pitch: number; roll: number; inside: boolean; limp: number; held: boolean; x: number; z: number; px: number; pz: number; own: number }[] = [];
  const look = (n: number) => {
    eye.update(game.world, 1, { yaw: 0, pitch: 0, first: true }, undefined, 0, 1 / 60, n / 60);
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    seen.push({ y: camera.position.y, feet: me.y, pitch: e.x * DEG, roll: e.z * DEG, inside: eye.inside, limp: me.limp, held: me.heldBy >= 0, x: camera.position.x, z: camera.position.z, px: me.x, pz: me.z, own: Math.hypot(me.vx, me.vy, me.vz) });
  };
  for (let n = 0; n < 40; n++) look(n);
  seen.length = 0;
  begin(game, me);
  for (let n = 0; n < seconds * 60; n++) { run(game, 1 / 60, (id) => (id === 1 ? { yaw: 0, first: true, ...keys } : others(id, n / 60))); look(40 + n); }
  return { seen, me };
}
const most = (list: number[]) => Math.max(...list.map(Math.abs));
/** How much further the eye went in each picture than the body's own speed takes it. */
const leaps = (seen: ReturnType<typeof watch>['seen']) => seen.slice(1).map((s, i) => Math.max(0, Math.hypot(s.x - seen[i].x, s.y - seen[i].y, s.z - seen[i].z) - s.own / 60));
const steps = (list: number[]) => list.slice(1).map((v, i) => v - list[i]);

it.each([['back', 0, -8], ['on your face', 0, 8], ['aside', 8, 0], ['aslant', -6, -6]])('keeps your eyes in your head when a blow throws you %s', (_, vx, vz) => {
  const { seen, me } = watch(3, (game, p) => game.topple(p, 1.1, vx, 4, vz));
  expect(seen.every((s) => s.inside)).toBe(true);
  // Never sick: no more than a quarter of a right angle over, and level again soon.
  expect(most(seen.map((s) => s.roll))).toBeLessThan(23);
  expect(most(seen.map((s) => s.pitch))).toBeLessThan(26);
  expect(most(seen.slice(40, 60).map((s) => s.roll))).toBeLessThan(4);
  // No jump: neither the eye nor where it looks.
  expect(most(steps(seen.map((s) => s.y)))).toBeLessThan(0.16);
  expect(most(steps(seen.map((s) => s.roll)))).toBeLessThan(4);
  // Close to the ground, then up again.
  expect(Math.min(...seen.map((s) => s.y - s.feet))).toBeLessThan(0.7);
  expect(me.pose).toBe(Pose.stand);
  expect(seen.at(-1)!.y - me.y).toBeGreaterThan(1.4);
});

it('lies on the ground with you when you go down', () => {
  const { seen } = watch(2, (_, p) => Object.assign(p, { status: 'down', hp: 0, bleed: 30 }));
  expect(seen.every((s) => s.inside)).toBe(true);
  expect(seen.at(-1)!.y - seen.at(-1)!.feet).toBeLessThan(0.7);
  expect(most(steps(seen.map((s) => s.y)))).toBeLessThan(0.25);
});

it('goes up on a friend\'s shoulder and down again without a jump, and sees past their head', () => {
  let friend!: Player, mine!: Player;
  const { seen } = watch(3, (game, p) => {
    [mine, friend] = [p, game.world.players[2]];
    moveTo(friend, p.x, p.z + 1.2);
    Object.assign(friend, { yaw: Math.PI, aim: Math.PI });
    Object.assign(p, { status: 'down', hp: 0, bleed: 30 });
  }, {}, (id, t) => (id === 2 ? { yaw: 3.1, grab: t > 0.5 && t < 2.2 } : {}));
  expect(seen.every((s) => s.inside)).toBe(true);
  const up = seen.filter((s) => s.held);
  expect(up.length).toBeGreaterThan(60);
  // Behind their head: further than its hat is wide, near enough to touch it.
  const last = up.at(-1)!, away = Math.hypot(last.x - friend.x, last.z - friend.z);
  expect(away).toBeGreaterThan(0.5);
  expect(away).toBeLessThan(0.9);
  expect(most(leaps(seen))).toBeLessThan(0.19);
  expect(mine.status).toBe('down');
});

it('catches up without a jump when a running friend lets you fly', () => {
  const { seen } = watch(4, (game, p) => {
    const friend = game.world.players[2];
    moveTo(friend, p.x, p.z + 1.2);
    Object.assign(friend, { yaw: Math.PI, aim: Math.PI });
    Object.assign(p, { status: 'down', hp: 0, bleed: 30 });
  }, {}, (id, t) => (id === 2 ? { yaw: 3.1, mz: t > 1 ? 1 : 0, run: true, grab: t > 0.3 && t < 2.4 } : {}));
  const loose = seen.findIndex((s, i) => i > 0 && seen[i - 1].held && !s.held);
  expect(loose).toBeGreaterThan(60);
  expect(seen.at(-1)!.held).toBe(false);
  expect(most(leaps(seen))).toBeLessThan(0.19);
  expect(Math.hypot(seen.at(-1)!.x - seen.at(-1)!.px, seen.at(-1)!.z - seen.at(-1)!.pz)).toBeLessThan(0.5);
});

it('looks up to the face of whoever helps you, without a jerk', () => {
  let friend!: Player;
  const { seen, me } = watch(6.5, (game, p) => {
    friend = game.world.players[2];
    moveTo(friend, p.x, p.z + 1.2);
    Object.assign(friend, { yaw: Math.PI, aim: Math.PI });
    Object.assign(p, { status: 'down', hp: 0, bleed: 30 });
  }, {}, (id, t) => (id === 2 ? { yaw: Math.PI, use: t > 1 } : {}));
  expect(me.status).toBe('up');
  expect(Math.max(...seen.map((s) => s.pitch))).toBeGreaterThan(8);
  expect(most(steps(seen.map((s) => s.pitch)))).toBeLessThan(1.6);
  expect(Math.abs(seen.at(-1)!.pitch)).toBeLessThan(2);
});

it('never looks into the frame of a window, however you stand before it', () => {
  buildIsland(7, sizeFor(5));
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
  let seen = 0;
  for (const s of SPOTS) for (const g of s.gaps) {
    if (g.y0 < 0.5 || g.y0 > 1.5) continue;
    const [sn, cs] = [Math.sin(s.turn), Math.cos(s.turn)];
    for (const out of [-0.5, 0.5]) for (let along = -1.4; along <= 1.4; along += 0.2) {
      const [lx, lz] = g.side ? [g.x + out, g.z + along] : [g.x + along, g.z + out];
      const x = s.x + lx * cs + lz * sn, z = s.z - lx * sn + lz * cs;
      const y = floorAt(x, z, s.y + 0.4, 0.3).y;
      // Only where somebody can stand: on the floor of the room, or on the ground right outside.
      if (Math.abs(y - s.y) > 0.6 || !fits({ x, y: y + 0.05, z }, 0.33, 1.6)) continue;
      const wall = Math.atan2(-out * (g.side ? cs : sn), -out * (g.side ? -sn : cs));
      for (const turn of [-1, 0, 1]) {
        const me = { id: 0, x, y, z, vx: 0, vy: 0, vz: 0, yaw: wall, aim: wall, speed: 0, grounded: true, role: 'survivor', status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1 } as unknown as Player;
        const eye = new Eye(camera);
        eye.begin();
        for (let n = 0; n < 3; n++) eye.update({ players: [me], props: [] } as never, 0, { yaw: wall + turn, pitch: 0, first: true }, undefined, 0, 1 / 60, n / 60);
        const [dx, dz] = [camera.position.x - s.x, camera.position.z - s.z];
        const [ex, ez] = [dx * cs - dz * sn - g.x, dx * sn + dz * cs - g.z];
        const [far, side] = g.side ? [Math.abs(ex), Math.abs(ez)] : [Math.abs(ez), Math.abs(ex)];
        // The frame is half a metre deep and stands round the hole.
        const inFrame = side > g.width / 2 - 0.03 && side < g.width / 2 + 0.25 && camera.position.y > s.y + g.y0 && camera.position.y < s.y + g.y1 + 0.25;
        if (inFrame) { seen++; expect(far, `${s.kind} ${along.toFixed(1)} ${turn}`).toBeGreaterThan(0.25 + 0.06); }
      }
    }
  }
  expect(seen).toBeGreaterThan(30);
});
