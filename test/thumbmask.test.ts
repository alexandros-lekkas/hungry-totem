/** The big button on a phone turns red when a blow would reach the killer. It must not know more than the eyes do. */
import { describe, expect, it } from 'vitest';
import './measure';
import { HIMSELF, SUNK, UNSEEN } from '../src/sim/gimmick';
import type { Player, World } from '../src/sim/game';

const { Touch } = await import('../src/touch');
const prey = (world: World, p: Player): Player | undefined => (Touch.prototype as unknown as { prey(w: World, p: Player): Player | undefined }).prey(world, p);

describe('the red button', () => {
  const person = (id: number, role: string, guise = HIMSELF) => ({ id, role, guise, status: 'up', hiding: -1, x: 0, y: 0, z: id, aim: 0 }) as unknown as Player;
  const beside = (guise: number) => {
    const me = person(0, 'survivor');
    return prey({ players: [me, person(1, 'killer', guise)] } as unknown as World, me)?.id;
  };

  it('is there for the killer as he is', () => expect(beside(HIMSELF)).toBe(1));

  it('says nothing about one in a borrowed face, among the leaves or under water', () => {
    for (const guise of [3, UNSEEN, SUNK]) expect(beside(guise), String(guise)).toBeUndefined();
  });

  it('still shows him whom he could hit, whatever he wears', () => {
    const k = person(0, 'killer', 3);
    expect(prey({ players: [k, person(1, 'survivor')] } as unknown as World, k)?.id).toBe(1);
  });
});
