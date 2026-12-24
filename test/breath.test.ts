/** In a borrowed face the Clown leaves the same marks in the air as the friend he looks like. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import './measure';
import { SUNK, asSeen, masked } from '../src/sim/gimmick';
import type { World } from '../src/sim/game';
import { meadow, moveTo, run, started, tap } from './play';

const { Effects } = await import('../src/render/effects');

/** What is in the air round one person while someone three metres off looks at them, as [what, how high]. */
function air(world: World, who: number, hit = false): string[] {
  const p = world.players[who];
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(p.x + 3, p.y + 1.5, p.z);
  const body = (i: number) => ({ root: Object.assign(new THREE.Object3D(), { visible: i === who }), first: false, handAt: new THREE.Vector3(), steps: 0, cycle: 0 });
  const none = (list: readonly unknown[]) => list.map(() => new THREE.Object3D());
  const effects = new Effects();
  effects.begin(world, { people: world.players.map((_, i) => body(i)), items: none(world.items), props: none(world.props), boat: new THREE.Object3D(), camera, lights: [] });
  const seen = new Set<string>();
  const { spawn } = effects.dots;
  effects.dots.spawn = (...a: Parameters<typeof spawn>) => {
    if (Math.hypot(a[1] - p.x, a[3] - p.z) < 3) seen.add(`${a[0].shape} ${a[0].color.getHexString()} ${hit ? (a[2] - p.y).toFixed(1) : ''}`);
    spawn.apply(effects.dots, a);
  };
  if (hit) effects.event({ type: 'sound', name: 'punch', x: p.x, z: p.z }, world);
  else for (let t = 0; t < 6; t += 0.1) effects.update(world, 1, 0.1, t, 0);
  return [...seen].sort();
}

describe('a borrowed face', () => {
  const g = started(4);
  const w = g.world;
  w.killerLook = 'clown';
  const [k, a, b, c] = w.players;
  const at = meadow();
  for (const o of [...w.items, ...w.props]) o.x += 500;
  moveTo(k, at.x, at.z);
  moveTo(a, at.x + 3, at.z);
  moveTo(b, at.x + 60, at.z);
  moveTo(c, at.x - 60, at.z);
  const itself = air(w, 0);
  tap(g, 0, { feed: true });
  run(g, 0.5);
  /** The very same moment, with an honest friend standing where he stands. */
  const friend = structuredClone(w);
  Object.assign(friend.players[0], { role: 'survivor', guise: -1 });

  it('does not breathe cold mist, as he does when he is himself', () => {
    expect(masked(k)).toBe(true);
    expect(asSeen(w, 1).eyes.players[0].role).toBe('survivor');
    expect(itself).not.toEqual([]);
    expect(air(w, 0)).toEqual(air(friend, 0));
  });

  it('nor does the Fisherman under water', () => {
    const sunk = structuredClone(w);
    Object.assign(sunk, { killerLook: 'fisherman' });
    Object.assign(sunk.players[0], { guise: SUNK });
    expect(air(sunk, 0)).toEqual(air(friend, 0));
  });

  it('is struck as high up as anybody', () => {
    const high = (world: World) => Math.max(...air(world, 0, true).map((s) => Number(s.split(' ')[2])));
    expect(high(w)).toBe(high(friend));
  });
});
