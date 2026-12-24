/** The shield over the killer once he has been hit in vain: not while he is hidden, or it hangs in the air and shows where he is. */
import { beforeAll, expect, it } from 'vitest';
import * as THREE from 'three';
import './measure';
import { HIMSELF, SUNK, UNSEEN } from '../src/sim/gimmick';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, started } from './play';

const { Effects } = await import('../src/render/effects');
const { Shape } = await import('../src/render/particles');

beforeAll(() => physicsReady);

it('goes when he does, and comes back with him', () => {
  const game = started(3, 1);
  const him = game.killer!;
  const me = game.world.players.find((p) => p !== him)!;
  const at = meadow();
  for (const p of game.world.players) moveTo(p, at.x - 80, at.z);
  moveTo(me, at.x, at.z);
  moveTo(him, at.x, at.z + 6);
  const effects = new Effects();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(at.x, me.y + 2, at.z - 3);
  const [people, items, props] = [game.world.players, game.world.items, game.world.props].map((l) => l.map(() => ({ root: new THREE.Group(), first: false, handAt: new THREE.Vector3(), steps: 0, cycle: 0 })));
  effects.begin(game.world, { people, items: items.map((i) => i.root), props: props.map((i) => i.root), boat: new THREE.Group(), camera, lights: [] });
  let signs = 0;
  const pin = effects.dots.pin.bind(effects.dots);
  effects.dots.pin = (l, ...rest) => {
    if (l.shape === Shape.dial) signs++;
    pin(l, ...rest);
  };
  let time = 0;
  const drawn = (guise: number) => {
    him.guise = guise;
    signs = 0;
    game.world.time += 0.02;
    effects.update(game.world, me.id, 0.02, (time += 0.02), 0);
    return signs;
  };
  // He was down, got up, and is hit in vain.
  him.limp = 0.5;
  expect(drawn(HIMSELF)).toBe(1);
  him.limp = 0;
  drawn(HIMSELF);
  effects.event({ type: 'sound', name: 'punch', x: him.x, z: him.z }, game.world);
  expect(drawn(HIMSELF), 'the shield').toBe(1);
  // Under water his body is still there to be drawn, only below the waves.
  for (const [guise, why] of [[SUNK, 'under water'], [UNSEEN, 'among the leaves'], [2, 'in a borrowed face']] as const) expect(drawn(guise), why).toBe(0);
  expect(drawn(HIMSELF), 'up again').toBe(1);
});
