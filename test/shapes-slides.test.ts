/** The checker of what a host says knows the post office: whole matches there must reach the guests, and no nonsense about it. */
import { beforeAll, expect, it } from 'vitest';
import { cleanInfo, packInfo, type Info } from '../src/net/wire';
import { Game } from '../src/sim/game';
import { withLock } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { people } from './play';

beforeAll(() => physicsReady);

it('a guest believes an honest host about the slides, and nothing odd', () => {
  const { world } = new Game(people(4), 3, withLock(3, 'slides'), undefined, undefined, 'drop');
  const say = (by: object) => {
    const info = JSON.parse(JSON.stringify(packInfo(world))) as Info;
    const vault = (info.world as any).vaults[0];
    Object.assign(vault, by);
    return cleanInfo(JSON.parse(JSON.stringify(info)));
  };
  for (const by of [{}, { got: 2, lit: 40.5, push: [5, 31] }, { got: 3, open: true, since: 50 }, { helps: true, dead: 12 }]) expect(say(by), JSON.stringify(by)).toBeDefined();
  for (const by of [{ got: undefined }, { got: 4 }, { push: undefined }, { push: [9, 1] }, { push: [1] }, { lit: null }, { dead: 'x' }, { answer: [0, 1, 9] }, { answer: [1] }, { under: 0, off: null }]) expect(say(by), JSON.stringify(by)).toBeUndefined();
  // Drums told of a house that has none.
  const drums = new Game(people(4), 3, withLock(3, 'wheels'), undefined, undefined, 'drop').world.vaults![0];
  expect(say({ ...drums, got: undefined, lit: undefined, dead: undefined, push: undefined })).toBeUndefined();
});
