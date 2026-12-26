import { PerspectiveCamera } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import './measure';
import * as island from '../src/sim/island';
import { Game } from '../src/sim/game';
import { people } from './play';
import { BalloonScene } from '../src/render/balloon';

afterEach(() => vi.restoreAllMocks());

function watch(hill: number) {
  const { world } = new Game(people(5), 3, 7, undefined, undefined, 'balloon');
  const o = world.out!;
  Object.assign(o.radio, { x: 0, y: 2, z: 0 });
  o.face = 0;
  const scene = new BalloonScene(o);
  const mast = scene.root.children.find(child => child.position.y === o.radio.y)!;
  const camera = new PerspectiveCamera();
  camera.position.set(0, 4, -130);
  vi.spyOn(island, 'landHeight').mockImplementation((x, z) => Math.abs(x) < 12 && Math.abs(z + 64) < 8 ? hill : 0);
  function visible(time: number) {
    scene.update(world, camera, 1 / 60, time, 0.016);
    return mast.visible;
  }
  return { visible, camera, o };
}

it('leaves out the sleeping radio behind a hill', () => {
  expect(watch(12).visible(1)).toBe(false);
});

it('keeps the mast when the camera can see over the hill', () => {
  expect(watch(5).visible(1)).toBe(true);
});

it('shows the radio as soon as it wakes', () => {
  const { visible, o } = watch(12);
  expect(visible(1)).toBe(false);
  o.on = true;
  expect(visible(1.01)).toBe(true);
});

it('shows the mast at once when the camera jumps past the hill', () => {
  const { visible, camera } = watch(12);
  expect(visible(1)).toBe(false);
  camera.position.set(130, 4, 0);
  expect(visible(1.01)).toBe(true);
});
