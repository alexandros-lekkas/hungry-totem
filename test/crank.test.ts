/** Whoever turns the crank sees the whole picture and themselves; before a lock the thumb buttons step aside. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Eye } from '../src/render/camera';
import { crankView } from '../src/render/crankview';
import { VaultScene } from '../src/render/vaults';
import type { Player, World } from '../src/sim/game';
import { LOCKS, buildIsland, gapTo, sizeFor, solidsAt, withLock } from '../src/sim/island';
import { BOARD, PICTURE, PROJECTOR, fromHouse, toHouse } from '../src/sim/vaulthouse';
import { atWorks, drumAt, plateAt, projectorAt, touchFor, worksAt } from '../src/sim/vaults';

const stand = (at: { x: number; z: number }, y: number, to: { x: number; z: number }) => {
  const yaw = Math.atan2(to.x - at.x, to.z - at.z);
  return { id: 0, ...at, y, vx: 0, vy: 0, vz: 0, yaw, aim: yaw, speed: 0, grounded: true, role: 'survivor', status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1, carry: -1 } as unknown as Player;
};

describe('the crank', () => {
  // On a desk, a phone and an upright phone, also when somebody looks past the crank or up.
  it.each([[3, 16 / 9, 0, 0.1], [7, 16 / 9, 0.6, 0.1], [7, 2.19, -0.6, 0.35], [3, 0.51, 0, 0.1], [7, 0.51, 0.5, -0.15]])('shows the whole picture and whoever turns it, from wherever they stand (island %i, %f wide, %f past it)', (map, aspect, past, pitch) => {
    buildIsland(withLock(map, 'slides'), sizeFor(5));
    const l = LOCKS[0];
    let tried = 0;
    for (let a = 0; a < 16; a++) {
      const at = fromHouse(l.lamp, PROJECTOR.x + Math.sin(a * 0.393) * 1.05, PROJECTOR.z + Math.cos(a * 0.393) * 1.05);
      if (solidsAt(at.x, at.z).some((o) => o.y1 > l.y + 0.3 && o.y0 < l.y + 1.6 && gapTo(o, at.x, at.z) < 0.35)) continue;
      const p = stand(at, l.y, projectorAt(l));
      const world = { players: [p], items: [], vaults: [{ lit: 0, dead: 0 }], time: 9 } as unknown as World;
      if (touchFor(world, p)?.do !== 'wind') continue;
      tried++;
      const cam = new THREE.PerspectiveCamera(60, aspect, 0.06, 150);
      const eye = new Eye(cam);
      eye.begin();
      for (let i = 0; i < 90; i++) { eye.regard = crankView(l, p); eye.update(world, 0, { yaw: p.yaw + past, pitch, first: false } as never, undefined, 0, 1 / 60, i / 60); }
      cam.updateMatrixWorld();
      const seen = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(cam);
      const corners = [-0.45, 0.45].flatMap((dz) => [-0.45, 0.45].map((dy) => { const q = fromHouse(l.lamp, PICTURE.x, PICTURE.z + dz * PICTURE.w); return seen(q.x, l.y + PICTURE.y + dy * PICTURE.h, q.z); }));
      for (const c of corners) expect(Math.max(Math.abs(c.x), Math.abs(c.y)), `picture, from ${a}`).toBeLessThan(1);
      const me = seen(p.x, p.y + 1.3, p.z);
      // Upright there is room for the picture and at least half of them.
      expect(me.z < 1 && Math.abs(me.x) < (aspect < 1 ? 1.1 : 1), `body in it, from ${a}: ${me.x.toFixed(2)}`).toBe(true);
      const [left, right] = [Math.min(...corners.map((c) => c.x)), Math.max(...corners.map((c) => c.x))];
      // Who squeezes in between projector and picture stands before it for everybody.
      if (toHouse(l.lamp, p).x > PROJECTOR.x - 0.4) expect(me.x < left || me.x > right, `body beside it, from ${a}`).toBe(true);
      // No wall is taken away (roomcam): the camera stands in the same room, and a cut would go through the picture.
      expect((eye as unknown as { cuts?: unknown[] }).cuts ?? [], `nothing cut, from ${a}`).toEqual([]);
      expect(eye.hidesMe(p), `body drawn, from ${a}`).toBe(false);
      expect(eye.lead.yaw).toBe(0);
    }
    expect(tried).toBeGreaterThan(4);
  });

  it('before the map it stays close on a plate that is found already, and lets go when the lamp is out', () => {
    buildIsland(withLock(7, 'slides'), sizeFor(5));
    const l = LOCKS[0];
    const p = stand(fromHouse(l, 0.7, 0.4), l.y, fromHouse(l, 0.7 - 2.5 * BOARD.step, BOARD.z));
    const v = { lit: 20, dead: 0, got: 1, answer: [0, 3, 2], open: false, push: [0, 0], drums: [], off: [] };
    const world = { players: [p], items: [], vaults: [v], time: 9 } as unknown as World;
    const regard = () => VaultScene.prototype.regard.call(undefined as never, world, p);
    expect(touchFor(world, p)).toBeUndefined();
    expect(regard()?.turn).toBe(l.works.turn);
    v.lit = 0;
    expect(regard()).toBeUndefined();
  });

  it.each([[7, 'slides'], [7, 'wheels']] as const)('the dot is on what the hand takes, also from the ends of the board (island %i, %s)', (map, kind) => {
    buildIsland(withLock(map, kind), sizeFor(5));
    const l = LOCKS[0];
    const at = kind === 'slides' ? [0, 5].map((k) => plateAt(l, k)) : [0, 2].map((k) => drumAt(l, k));
    for (const [k, to] of at.entries()) for (const x of (kind === 'slides' ? [1, 4].map((n) => plateAt(l, n)) : at).map((o) => toHouse(l.works, o).x)) {
      const p = stand(fromHouse(l.works, x, 0.12), l.y, to);
      const vault = { lit: 99, dead: 0, got: 0, answer: [1, 3, 2], push: [-1, 0], open: false, broken: false, off: [0, 0, 0], drums: [0, 0, 0], turned: [0, 0, 0] };
      const world = { players: [p], items: [], vaults: [vault], time: 9 } as unknown as World;
      const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
      const eye = new Eye(cam);
      eye.begin();
      let { yaw } = p;
      const want = yaw;
      for (let i = 0; i < 75; i++) {
        eye.regard = { ...worksAt(l), turn: l.works.turn };
        eye.update(world, 0, { yaw, pitch: 0.2, first: false } as never, undefined, 0, 1 / 30, i / 30);
        p.yaw = p.aim = yaw + eye.lead.yaw;
        // Somebody who watches the dot, and turns until the hand is where they want it.
        if (i > 20) yaw += Math.atan2(Math.sin(want - p.aim), Math.cos(want - p.aim)) * 0.2;
      }
      cam.updateMatrixWorld();
      const seen = new THREE.Vector3(to.x, to.y, to.z).project(cam);
      // Half the way to the next one is 0.13.
      expect(Math.abs(seen.x), `thing ${k} from ${x.toFixed(2)}`).toBeLessThan(0.12);
      expect(touchFor(world, p)?.do).toBe(kind === 'slides' ? 'push' : 'turn');
    }
  });

  it('the buttons step aside before the map, dark or lit, and nowhere else', () => {
    buildIsland(withLock(7, 'slides'), sizeFor(5));
    const l = LOCKS[0];
    const map = fromHouse(l.works, BOARD.x, BOARD.z);
    const at = (x: number, z: number, to = map) => stand(fromHouse(l, x, z), l.y, to);
    expect(atWorks(at(0.7, 0.4))).toBe(true);
    expect(atWorks(at(0.7, 0.4, fromHouse(l, 0.7, 3)))).toBe(false);
    expect(atWorks(at(0.7, 2.6))).toBe(false);
    expect(atWorks(at(-2.9, -0.3, projectorAt(l)))).toBe(false);
    expect(atWorks({ ...at(0.7, 0.4), role: 'killer' })).toBe(false);
  });
});
