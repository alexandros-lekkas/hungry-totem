// @ts-expect-error The page's types know nothing of node.
import { setFlagsFromString } from 'node:v8';
import { expect, test } from 'vitest';
import { packFrame, packInfo, unpackFrame } from '../src/net/wire';
import { started } from './play';

test('what a guest is told comes as objects the browser is quick with', () => {
  const { world } = started(8);
  const told = unpackFrame(packFrame(world, 1), JSON.parse(JSON.stringify(packInfo(world))));
  setFlagsFromString('--allow-natives-syntax');
  const quick = new Function('o', 'return %HasFastProperties(o)') as (o: object) => boolean;
  for (const list of [told.players, told.items, told.props]) expect(list.filter((o) => !quick(o))).toHaveLength(0);
});
