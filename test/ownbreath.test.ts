/** Blue mist in his own picture means steps he hears (render/echo.ts). So nothing of his own may drift about like that while he stands and listens. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import './measure';
import type { World } from '../src/sim/game';
import { meadow, moveTo, started } from './play';

const { Effects } = await import('../src/render/effects');

/** How many cold puffs rise round the killer in ten seconds, seen by `me`: breath, and mist at his feet. */
function cold(world: World, me: number): number {
  const camera = new THREE.PerspectiveCamera();
  // Far enough off that the mist at his feet is drawn for the others.
  camera.position.set(world.players[0].x + 10, world.players[0].y + 1.5, world.players[0].z);
  const none = (list: readonly unknown[]) => list.map(() => new THREE.Object3D());
  const people = world.players.map((_, i) => ({ root: Object.assign(new THREE.Object3D(), { visible: i === 0 }), first: false, handAt: new THREE.Vector3(), steps: 0, cycle: 0 }));
  const effects = new Effects();
  effects.begin(world, { people, items: none(world.items), props: none(world.props), boat: new THREE.Object3D(), camera, lights: [] });
  let n = 0;
  const { spawn } = effects.dots;
  effects.dots.spawn = (...a: Parameters<typeof spawn>) => {
    if (['8497b4', '7288a2'].includes(a[0].color.getHexString())) n++;
    spawn.apply(effects.dots, a);
  };
  for (let t = 0; t < 10; t += 0.1) effects.update(world, me, 0.1, t, 0);
  return n;
}

describe('the cold round the killer', () => {
  const w = started(4).world;
  const at = meadow();
  for (const o of [...w.items, ...w.props]) o.x += 500;
  moveTo(w.players[0], at.x, at.z);
  moveTo(w.players[1], at.x + 10, at.z);

  it('is not in his own picture while he stands and listens', () => {
    w.players[0].speed = 0;
    expect(cold(w, 0)).toBe(0);
  });
  it('is there for everybody else', () => {
    expect(cold(w, 1)).toBeGreaterThan(5);
  });
});
