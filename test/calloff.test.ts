/** One press from the pause screen to the ending. */
import { beforeAll, describe, expect, it } from 'vitest';
import { calledOff, didWin, idleInput, type GameEvent, type Role } from '../src/sim/game';
import { HostSession } from '../src/net/session';
import { physicsReady } from '../src/sim/physics';

beforeAll(() => physicsReady);

describe('calling it a night', () => {
  const match = (mine: Role) => {
    const seats = [mine, mine === 'killer' ? 'survivor' : 'killer', 'survivor'].map((wants, i) => ({ name: `P${i}`, bot: i > 0, look: i, wants: wants as Role }));
    const s = new HostSession(seats, new Map(), 0, 3, () => undefined, 3);
    Object.assign(s.game.world, { phase: 'play', time: 30 });
    return s;
  };
  it('goes straight to an ending with its words, also while somebody is awaited', () => {
    const s = match('survivor');
    s.paused = true;
    s.callOff();
    s.tick(idleInput(0));
    expect(s.game.world.phase).toBe('over');
    const end = s.takeEvents().find((e): e is Extract<GameEvent, { type: 'end' }> => e.type === 'end');
    expect(end?.lines[0]).toBeTruthy();
    expect(s.mayCallOff).toBe(false);
    expect(calledOff(s.game.world)).toBe(true);
    s.end();
  });
  it('is told from every other ending', () => {
    const s = match('survivor');
    const { world } = s.game;
    world.phase = 'over';
    const [me, , friend] = world.players;
    // Left behind on the pier, with the engine gone.
    Object.assign(world, { engine: 1 });
    expect(calledOff(world)).toBe(false);
    Object.assign(world, { engine: 0.4 });
    me.status = 'escaped';
    expect(calledOff(world)).toBe(false);
    // He got them all.
    me.status = 'ghost';
    friend.status = 'down';
    expect(calledOff(world)).toBe(false);
    friend.status = 'up';
    expect(calledOff(world)).toBe(true);
    s.end();
  });
  it('is over as an offer once the engine runs', () => {
    const s = match('survivor');
    expect(s.mayCallOff).toBe(true);
    Object.assign(s.game.world, { engine: 1, sailing: 20 });
    expect(s.mayCallOff).toBe(false);
    s.callOff();
    s.tick(idleInput(0));
    expect(s.game.world.phase).toBe('play');
    s.end();
  });
  it('wins nobody a match who does it', () => {
    const k = match('killer');
    k.callOff();
    k.tick(idleInput(0));
    expect(k.game.world.phase).toBe('play');
    k.end();
    const s = match('traitor');
    const me = s.game.world.players[0];
    s.game.weight.deed(me, 'steal');
    s.callOff();
    s.tick(idleInput(0));
    expect([s.game.world.phase, didWin(me, s.game.world.players)]).toEqual(['over', false]);
    s.end();
  });
});
