import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

const CODE = 'ABCDE';
function room(guests: number) {
  const net = new FakeNet({ delay: 40 });
  const all = [new Browser(net, CODE, true, 'Host'), ...Array.from({ length: guests }, (_, i) => new Browser(net, CODE, false, `G${i + 1}`))];
  run(all, 1);
  return { net, all, host: all[0], one: all[1], two: all[2] };
}
const list = (b: Browser) => b.members.map((m) => `${m.name} ${m.look}`);
const names = (b: Browser) => b.session!.world.players.map((p) => p.name);

describe('another name, another character', () => {
  it('everybody in the room sees both, whoever changes', () => {
    const { all, host, one } = room(2);
    host.lobby.change({ name: 'Ann', look: 5 });
    one.lobby.change({ name: 'Ben', look: 5 });
    expect(one.lobby.who[one.lobby.me]).toMatchObject({ name: 'Ben', look: 5 });
    run(all, 0.5);
    for (const b of all) expect(list(b)).toEqual(['Ann 5', 'Ben 5', 'G2 1']);
    host.lobby.start(5);
    run(all, 1);
    for (const b of all) expect(names(b).slice(0, 3)).toEqual(['Ann', 'Ben', 'G2']);
  });

  it('names are cleaned as when somebody comes in, and an empty one is Tourist', () => {
    const { all, host, one } = room(1);
    one.lobby.change({ name: '<b>Bartholomew the Great', look: 99 });
    host.lobby.change({ name: '  ', look: 1 });
    run(all, 0.5);
    for (const b of all) expect(list(b)).toEqual(['Tourist 1', 'bBartholomew t 3']);
  });

  it('fast typing ends with the last word on every screen, and then it is quiet', () => {
    const { net, all, one } = room(2);
    const word = 'Bartholomew';
    for (let i = 1; i <= word.length; i++) {
      one.lobby.change({ name: word.slice(0, i), look: i % 8 });
      run(all, 0.05, () => expect(one.lobby.who[1].name.length).toBe(i));
    }
    run(all, 1);
    for (const b of all) expect(b.members[1]).toMatchObject({ name: word, look: 3 });
    net.keep = true;
    run(all, 2);
    expect(net.log).toHaveLength(0);
  });

  it('a change on its way while the host starts: the name goes along, the body waits for the next match', () => {
    const { all, host, one } = room(2);
    one.lobby.change({ name: 'Late', look: 6 });
    host.lobby.start(5);
    run(all, 1);
    for (const b of all) expect(names(b)[1]).toBe('Late');
    expect(host.host.game.world.players[1].look).toBe(1);
    expect(one.starts).toBe(1);
    host.lobby.finish();
    run(all, 0.5);
    host.lobby.start(5);
    run(all, 1);
    expect(host.host.game.world.players[1]).toMatchObject({ name: 'Late', look: 6 });
  });

  it('whoever plays keeps their name until the next match, and nobody starts anew', () => {
    const { all, host, one, two } = room(2);
    host.lobby.start(5);
    run(all, 1);
    host.host.game.world.phase = 'play';
    one.lobby.change({ name: 'Zoe', look: 1 });
    host.lobby.change({ name: 'Boss', look: 1 });
    run(all, 0.5);
    for (const b of all) expect(names(b).slice(0, 3)).toEqual(['Host', 'G1', 'G2']);
    expect([one.starts, two.starts]).toEqual([1, 1]);
    // The room has heard it, and nobody goes on asking.
    for (const b of all) expect(list(b)).toEqual(['Boss 1', 'Zoe 1', 'G2 1']);
    host.lobby.finish();
    run(all, 0.5);
    host.lobby.start(5);
    run(all, 1);
    for (const b of all) expect(names(b).slice(0, 3)).toEqual(['Boss', 'Zoe', 'G2']);
  });

  it('whoever comes back into their own body is called what they were, somebody new brings their own name', () => {
    const { all, host } = room(1);
    host.lobby.start(5);
    run(all, 1);
    const { world } = host.host.game;
    world.phase = 'play';
    host.host.drop('G1');
    expect(host.host.take('later', 1, 'Zoe', true)).toBe(true);
    expect(world.players[1]).toMatchObject({ name: 'G1', bot: false });
    expect(host.host.take('new', 2, 'Zoe')).toBe(true);
    expect(world.players[2]).toMatchObject({ name: 'Zoe', bot: false });
  });

  it('counts when it was made before the host answered, and while the line was broken', () => {
    const net = new FakeNet({ delay: 100 });
    const host = new Browser(net, CODE, true, 'Host');
    run([host], 0.5);
    const guest = new Browser(net, CODE, false, 'G1');
    const all = [host, guest];
    run(all, 0.3);
    guest.lobby.change({ name: 'Early', look: 4 });
    run(all, 1);
    for (const b of all) expect(list(b)).toEqual(['Host 1', 'Early 4']);
    net.flap(CODE, 'G1', 'Host', 1000);
    run(all, 0.2);
    guest.lobby.change({ name: 'Again', look: 4 });
    run(all, 2);
    for (const b of all) expect(list(b)).toEqual(['Host 1', 'Again 4']);
  });

  it('stays when the match changes hands', async () => {
    const { all, host, one, two } = room(2);
    host.lobby.start(5);
    run(all, 1);
    one.lobby.change({ name: 'Heir', look: 1 });
    two.lobby.change({ name: 'Other', look: 1 });
    run(all, 0.5);
    // Packing and unpacking the match takes real time, however much the machine has to do. The pretend clock stands still for it.
    const until = async (done: () => boolean) => {
      while (!done()) await new Promise((next) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); next(0); }; c.port2.postMessage(0); });
    };
    const left = host.lobby.handOver();
    await until(() => (host.lobby as unknown as { closed: boolean }).closed);
    run([one, two], 0.2);
    await until(() => one.lobby.hosting);
    run([one, two], 2);
    await left;
    expect(one.lobby.hosting).toBe(true);
    for (const b of [one, two]) expect(names(b).slice(1, 3)).toEqual(['Heir', 'Other']);
    expect(list(two)).toEqual(['Heir 1', 'Other 1']);
  });
});
