/** Shapes a worker makes come out as if the page had made them. */
import { expect, it } from 'vitest';
import { makeBeast } from '../src/render/beasts';
import { beastOf, crafted, plantShape, unpacked } from '../src/render/crafts';
import { pack } from '../src/render/crafts.worker';
import { plantOf } from '../src/render/plants';

const lists = (g: ReturnType<typeof plantOf>) => ({ ...Object.fromEntries(Object.entries(g.attributes).map(([name, a]) => [name, [a.itemSize, a.normalized, [...a.array.slice(0, 900)], a.array.length]])), index: g.index && [...g.index.array], range: g.drawRange, shade: g.userData.shade });

it.each([['jungle', false, false], ['jungle', true, true], ['fern', false, false], ['stump', false, false]] as const)('a plant: %s, far %s, weak machine %s', (kind, far, plain) => {
  const made = plantOf(kind, far, plain);
  const through = unpacked(structuredClone(pack(plantOf(kind, far, plain))));
  expect(lists(through)).toEqual(lists(made));
  // Its shadow is the simple shape, behind the full one.
  expect(!!through.userData.shade).toBe(!far && kind !== 'stump');
});
it('an animal, with its joints', () => {
  expect(lists(unpacked(structuredClone(pack(makeBeast('crab', true, false)))))).toEqual(lists(makeBeast('crab', true, false)));
});
it('without a worker nobody waits, and the page makes them', async () => {
  await crafted();
  await crafted('jungle');
  expect(plantShape('shroom', false).attributes.position.count).toBeGreaterThan(50);
  expect(beastOf('fish', true).attributes.pivotA.itemSize).toBe(4);
});
