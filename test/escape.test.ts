/** Whoever comes for the first time learns in the first seconds what this is about: off the island, by boat, and the boat lacks parts. */
import { expect, it } from 'vitest';
import { Scout } from '../src/opening/shots';
import { buildIsland, sizeFor } from '../src/sim/island';
import { CARD } from '../src/story';
import { titleOf } from '../src/who';

it('the first shot of the film shows the boat and says so', () => {
  buildIsland(7, sizeFor(5));
  const [first, second] = new Scout().all();
  expect([first.name, first.line, second.line]).toEqual(['boat', 'Escape the island.', "Find the boat's parts."]);
});
it('the card says it to both sides', () => {
  expect(titleOf('survivor')).toMatch(/escape/i);
  for (const who of ['fisherman', 'clown', 'hermit'] as const) expect(CARD[who]).toMatch(/escape/i);
});
