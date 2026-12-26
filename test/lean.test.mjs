/** The build takes out of the physics engine what the game never asks for (tools/lean.mjs). What is left must play the same match. */
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { lean } from '../tools/lean.mjs';

const code = readFileSync('node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs', 'utf8');
const [, packed] = /toByteArray\("(AGFzbQ[^"]+)"\)/.exec(code);
const whole = new Uint8Array(Buffer.from(packed, 'base64'));
const small = lean(whole);

afterEach(() => { vi.doUnmock('@dimforge/rapier3d-compat'); vi.resetModules(); });

/** A quarter of a minute between computer players who throw things and fall over, and where every body lies after it, to the last bit. */
async function play(engine) {
  vi.resetModules();
  const url = `data:text/javascript;base64,${Buffer.from(code.replace(packed, () => Buffer.from(engine).toString('base64'))).toString('base64')}`;
  vi.doMock('@dimforge/rapier3d-compat', () => import(/* @vite-ignore */ url));
  await (await import('../src/sim/physics')).physicsReady;
  const { Bots } = await import('../src/sim/bots');
  const { started } = await import('./play');
  const game = started(5, 7);
  const bots = new Bots(game, 7);
  const seen = [];
  for (let t = 0; t < 450; t++) {
    const { players, props } = game.world;
    if (t % 150 === 0) for (const p of players) game.physics.tumble(p.id, 4, 5, p.id - 2, 0.6);
    if (t % 150 === 0) for (const p of players) p.limp = 1.5;
    if (t % 60 === 0) props.forEach((_, i) => game.physics.shove(i, 3, 4, i % 5));
    if (t % 100 === 0) game.world.items.forEach((o) => { if (o.holder < 0) game.physics.placeItem(o.id, o.x, o.y + 1, o.z, 2, 3, 1); });
    for (const p of players) game.drive(p, bots.think(p));
    game.step();
    if (t % 30 === 0) seen.push(JSON.stringify(game.physics.where()));
  }
  game.physics.free();
  return seen;
}

it('is a quarter smaller, and a match goes the same way to the last bit', async () => {
  expect(WebAssembly.validate(new Uint8Array(small))).toBe(true);
  expect(small.length).toBeLessThan(whole.length * 0.78);
  const before = await play(whole);
  expect(new Set(before).size).toBe(before.length);
  expect(await play(small)).toEqual(before);
});

it('says so when the engine is built in another way', () => {
  const other = Buffer.from(whole);
  for (let i; (i = other.indexOf('rawpidcontroller_')) >= 0; ) other[i + 3] = 120;
  expect(() => lean(other)).toThrow('rawpidcontroller');
});
