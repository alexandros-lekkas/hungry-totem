/** The waves over somebody who talks hang where the eyes see them, and not over whom nobody can see. */
import { describe, expect, it } from 'vitest';
import './measure';
import { HIMSELF, SUNK, UNSEEN } from '../src/sim/gimmick';
import { Voice } from '../src/voice';

/** How high over the feet of the one who talks the waves are drawn, or undefined when there are none. */
function waves(role: string, guise = HIMSELF, mine = 'up'): number | undefined {
  const person = (id: number, r: string, g: number, status = 'up') => ({ id, role: r, guise: g, status, hiding: -1, limp: 0, look: 0, x: id * 3, y: 0, z: 0 });
  const session = { me: 0, world: { phase: 'play', players: [person(0, 'survivor', HIMSELF, mine), person(1, role, guise)] } };
  let at: number | undefined;
  const el = { style: { setProperty() {} }, hidden: true };
  const f = { seat: 1, mouth: { talking: true, level: 1 }, heard: { wall: 0 } };
  const voice = { friends: new Map([['f', f]]), signOf: new Map([[f, el]]), on: true, parts: { see: (_x: number, y: number) => ((at = y), { x: 0, y: 0, behind: false }) } };
  (Voice.prototype as unknown as { sign(this: unknown, s: unknown): void }).sign.call(voice, session);
  return el.hidden ? undefined : at;
}

describe('the waves of a voice', () => {
  it('hang over a borrowed face as over any friend', () => {
    expect(waves('killer')).toBeGreaterThan(waves('survivor')!);
    expect(waves('killer', 4)).toBe(waves('survivor'));
  });

  it('do not show where the killer is while he cannot be seen', () => {
    for (const guise of [UNSEEN, SUNK]) expect(waves('killer', guise), String(guise)).toBeUndefined();
  });

  it('are where he really is for the dead', () => expect(waves('killer', UNSEEN, 'ghost')).toBe(waves('killer')));
});
