/** The evening: everybody is the killer once, and who has been him shows in the room. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { Rounds } from '../src/sim/rounds';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());
const all = ['a', 'b', 'c'];

describe('the evening', () => {
  it('goes on until everybody has been him, then all names are bare and the next begins', () => {
    const r = new Rounds();
    r.took('a', 'clown'); r.turn(all);
    r.took('b', 'hermit'); r.turn(all);
    expect(r.faces(all)).toEqual(['clown', 'hermit', 0]);
    r.took('c', 'fisherman'); r.turn(all);
    expect(r.faces(all)).toEqual([0, 0, 0]);
    r.took('b', 'clown'); r.turn(all);
    expect(r.faces(all)).toEqual([0, 'clown', 0]);
  });
  it('waits for whoever came in the middle, and no longer for whoever has gone', () => {
    const r = new Rounds();
    r.took('a', 'clown'); r.took('b', 'clown');
    expect(r.faces([...all])).toEqual(['clown', 'clown', 0]);
    expect(r.faces(['a', 'b'])).toEqual([0, 0]);
  });
  it('is none for somebody alone, and is kept over a reload, whatever stands there', () => {
    const r = new Rounds();
    r.took('a', 'clown'); r.turn(['a']);
    expect(r.faces(['a'])).toEqual([0]);
    expect(new Rounds(r.saved).faces(all)).toEqual(['clown', 0, 0]);
    for (const bad of ['', 'null', '7', '[]', '{"was":7}', '{"was":[7]}', '{"was":[["a","__proto__"],[1,"clown"]]}', null]) expect(new Rounds(bad).saved, String(bad)).toBe('{"was":[]}');
  });
});

describe('in a room', () => {
  const room = () => {
    const net = new FakeNet();
    const list = ['Host', 'Ann', 'Bob'].map((name, i) => new Browser(net, 'EVENS', !i, name));
    run(list, 1);
    return { list, host: list[0], been: () => list.map((b) => b.lobby.who.filter((_, i) => b.lobby.faces[i]).map((m) => m.name).sort().join()) };
  };
  it('everybody sees who has been him, only between matches, until all have', () => {
    const { list, host, been } = room();
    const hunters: string[] = [];
    for (let i = 0; i < 4; i++) {
      host.lobby.start(5);
      run(list, 0.3);
      expect(been(), 'nothing in a match').toEqual(['', '', '']);
      if (i === 3) hunters.length = 0;
      hunters.push(host.host.game.killer!.name);
      Object.assign(host.host.game.world, { phase: 'over', engine: 1 });
      host.lobby.finish();
      run(list, 0.5);
      const now = i === 2 ? '' : [...hunters].sort().join();
      expect(been(), `after match ${i + 1}`).toEqual([now, now, now]);
    }
  });
  it('whoever comes late has none and sees all, whoever comes back has the right one, and a second of the same name none', () => {
    const net = new FakeNet();
    const list = ['Host', 'Ann', 'Bob'].map((name, i) => new Browser(net, 'EVENS', !i, name));
    const [host] = list;
    run(list, 1);
    const play = () => {
      host.lobby.start(5);
      run(list, 0.3);
      const { name } = host.host.game.killer!;
      Object.assign(host.host.game.world, { phase: 'over', engine: 1 });
      host.lobby.finish();
      run(list, 0.5);
      return name;
    };
    const been = [play(), play()];
    const right = () => list.map((b) => [b.name, b.lobby.who.map((m, i) => `${m.name}${b.lobby.faces[i] ? '+' : ''}`).sort().join()]);
    const now = (...more: string[]) => list.map((b) => [b.name, [...['Host', 'Ann', 'Bob'].map((n) => n + (been.includes(n) ? '+' : '')), ...more].sort().join()]);
    list.push(new Browser(net, 'EVENS', false, 'Late'));
    run(list, 1);
    expect(right()).toEqual(now('Late'));
    // Gone, and back with the key the browser kept.
    const [away] = list.splice(list.findIndex((b) => b.name !== 'Host' && been.includes(b.name)), 1);
    away.lobby.close();
    run(list, 1);
    list.push(new Browser(net, 'EVENS', false, away.name, 'again', `key-${away.name}`));
    run(list, 1);
    expect(right()).toEqual(now('Late'));
    list.push(new Browser(net, 'EVENS', false, away.name, 'other', 'key-other'));
    run(list, 1);
    expect(right()).toEqual(now('Late', away.name));
    // Nothing of it goes out while a match is on, and never a key.
    net.keep = true;
    host.lobby.start(5);
    run(list, 0.5);
    const during = net.log.filter((m) => !(m.message instanceof Uint8Array)).map((m) => JSON.stringify(m.message));
    expect(during.length).toBeGreaterThan(3);
    for (const m of during) expect(m).not.toMatch(/faces/);
    Object.assign(host.host.game.world, { phase: 'over', engine: 1 });
    host.lobby.finish();
    run(list, 0.5);
    const after = net.log.filter((m) => (m.message as { faces?: unknown }).faces).map((m) => JSON.stringify(m.message));
    expect(after.length).toBeGreaterThan(0);
    for (const m of after) expect(m).not.toMatch(/key-/);
  });
});
