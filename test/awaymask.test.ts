/** The small sign over a body nobody is in: over a borrowed face it hangs as over any friend, and over whom nobody can see there is none. */
import { expect, it, vi } from 'vitest';
import { HIMSELF, SUNK, UNSEEN } from '../src/sim/gimmick';
import type { Lobby } from '../src/net/lobby';
import type { Session } from '../src/net/session';

vi.mock('../src/sim/island', async (real) => ({ ...(await real<object>()), clearLine: () => true }));
const element = () => {
  const children: unknown[] = [];
  return { style: {}, children, hidden: true, setAttribute() {}, append() {}, appendChild: (c: unknown) => (children.push(c), c) };
};
vi.stubGlobal('document', { createElement: element, body: { append() {} } });
const { Away } = await import('../src/away');

function sign(role: string, guise = HIMSELF): number | undefined {
  let at = 0;
  const away = new Away((_x, y) => ((at = y), { x: 0, y: 0, behind: false }));
  const person = (id: number, r: string, g: number) => ({ id, role: r, guise: g, status: 'up', hiding: -1, look: 0, x: id * 3, y: 0, z: 0 });
  const session = { me: 0, world: { phase: 'play', players: [person(0, 'survivor', HIMSELF), person(1, role, guise)] } };
  away.update({ away: [1], awaited: '' } as unknown as Lobby, session as unknown as Session, 1);
  return (away as unknown as { heads: { children: { hidden: boolean }[] } }).heads.children[0].hidden ? undefined : at;
}

it('the sign of somebody who is away does not tell who wears a borrowed face', () => {
  expect(sign('killer')).toBeGreaterThan(sign('survivor')!);
  expect(sign('killer', 3)).toBe(sign('survivor'));
  for (const guise of [UNSEEN, SUNK]) expect(sign('killer', guise), String(guise)).toBeUndefined();
});
