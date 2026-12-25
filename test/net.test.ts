import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Input, Player, World } from '../src/sim/game';
import { APP, type LinkEvents } from '../src/net/link';
import { cleanCode, codeReady, fillWithBots, newCode } from '../src/net/lobby';
import { GuestSession, HostSession } from '../src/net/session';
import { Reader, Writer, packFrame, packInfo, packInput, readKeys, readSnap, unpackFrame, unpackInput, writeKeys, writeSnap, type Frame } from '../src/net/wire';
import { Game, idleInput, type Seat } from '../src/sim/game';
import { makeRng } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run, wander, type Weather } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

const CODE = 'ABCDE';
/** Someone with changed code, who does not run the lobby. */
const nobody: LinkEvents = { joined() {}, host() {}, left() {}, told() {}, tossed() {}, failed() {} };
function room(guests: number, weather: Weather = {}) {
  const net = new FakeNet(weather);
  const host = new Browser(net, CODE, true, 'Host');
  const all = [host, ...Array.from({ length: guests }, (_, i) => new Browser(net, CODE, false, `G${i + 1}`))];
  run(all, 1);
  return { net, host, all, guests: all.slice(1) };
}
/** A match past the opening, with a killer who does nothing. */
function match(guests: number, weather: Weather = {}, map?: number) {
  const party = room(guests, weather);
  if (map) Object.assign(party.host.lobby, { isle: map });
  party.host.lobby.start(5);
  run(party.all, 1);
  calm(party.host);
  run(party.all, 0.5);
  return party;
}
function calm(host: Browser): void {
  const { game } = host.host;
  Object.assign(game.world, { phase: 'play', killerWait: 0 });
  // Everybody is a survivor who cannot be caught, apart from a sleeping killer.
  game.world.players.forEach((p, i) => (p.role = i === game.world.players.length - 1 ? 'killer' : 'survivor'));
  game.killer!.stun = 1e5;
}
const at = (p: Player) => [p.x, p.y, p.z];
const apart = (a: Player, b: Player) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const percentile = (list: number[], p: number) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * p)] ?? 0;

describe('rooms', () => {
  it('fills up to eight, turns the ninth away, and shows everyone the same list', () => {
    const { net, all, guests } = room(7);
    for (const b of all) expect(b.members.map((m) => m.name)).toEqual(['Host', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7']);
    const late = new Browser(net, CODE, false, 'Ninth');
    run([...all, late], 1);
    expect(late.reason).toMatch(/full/);
    expect(guests[0].members).toHaveLength(8);
  });

  it('looks again when nobody was found the first time', () => {
    const net = new FakeNet();
    const host = new Browser(net, CODE, true, 'Host');
    net.deaf = true;
    const guest = new Browser(net, CODE, false, 'G1');
    run([host, guest], 6);
    expect(guest.members).toHaveLength(0);
    net.deaf = false;
    run([host, guest], 6);
    expect(guest.members).toHaveLength(2);
  });

  it('tries again when a friend was reached but the host was not', () => {
    const { net, all } = room(2);
    net.refused.add('Late>Host');
    const late = new Browser(net, CODE, false, 'Late');
    run([...all, late], 0.03);
    // The first try fails. The second goes well.
    net.refused.clear();
    net.refused.add('Late>G1');
    run([...all, late], 10);
    expect(late.reason).toBe('');
    expect(late.members).toHaveLength(4);
  });

  it('blames the network only when it fails again', () => {
    const { net, all } = room(1);
    net.refused.add('Late>Host');
    const late = new Browser(net, CODE, false, 'Late');
    run([...all, late], 4);
    expect(late.reason).toBe('');
    run([...all, late], 20);
    expect(late.reason).toMatch(/network/);
  });

  it('gives up on a wrong code, and says so', () => {
    const { net, all } = room(1);
    const lost = new Browser(net, 'WRONG', false, 'Lost');
    run([...all, lost], 31);
    expect(lost.reason).toMatch(/Could not reach that room/);
  });

  it('cleans up codes and names', async () => {
    // The page waits for this too before anybody can press Play.
    await codeReady;
    expect(newCode()).toMatch(/^[A-Z]{5}$/);
    expect(cleanCode(' #ab-c de1f')).toBe('ABCDE');
    const { net, host, all } = room(0);
    const odd = new Browser(net, CODE, false, '<b>\u202Eevil\u0000</b> name that is far too long');
    run([...all, odd], 1);
    expect(host.members[1].name).toBe('bevil/b name t');
  });

  it('plays several rounds, each on a new island, and leaves nothing of the last one behind', () => {
    const { host, all, guests } = room(2);
    const maps = new Set<number>();
    for (let round = 0; round < 4; round++) {
      host.lobby.start(5);
      run(all, 1);
      for (const g of guests) {
        expect(g.starts).toBe(round + 1);
        expect(g.session!.world.map).toBe(host.session!.world.map);
        expect(g.session!.world.time).toBeLessThan(1.1);
      }
      maps.add(host.session!.world.map);
      host.host.game.world.phase = 'over';
      run(all, 0.5);
      for (const g of guests) expect(g.session!.world.phase).toBe('over');
      host.lobby.finish();
      host.session = undefined;
      run(all, 0.3);
      for (const g of guests) expect(g.session).toBeUndefined();
    }
    expect(maps.size).toBe(4);
  });

  it('lets someone in during a match, in the place of a bot, without a hint about roles', () => {
    const taken = new Set<string>();
    for (let i = 0; i < 12; i++) {
      // Always the same island: twelve new ones would take longer than all the rest.
      const { net, host, all } = match(1, {}, 7);
      host.host.game.world.players[2].role = 'traitor';
      const late = new Browser(net, CODE, false, 'Late');
      run([...all, late], 1);
      const { me, world } = late.session!;
      expect(me).toBeGreaterThan(1);
      const p = host.host.game.world.players[me];
      expect([p.name, p.bot]).toEqual(['Late', false]);
      expect(world.players[me].role).toBe(p.role);
      expect(all[1].session!.world.players[me].name).toBe('Late');
      taken.add(p.role);
      late.press = () => ({ mz: 1 });
      const [x, , z] = at(p);
      run([...all, late], 1);
      expect(Math.hypot(p.x - x, p.z - z)).toBeGreaterThan(0.5);
      all.forEach((b) => b.lobby.close());
      late.lobby.close();
    }
    expect([...taken].sort()).toEqual(['survivor', 'traitor']);
  });

  it('gets a guest back into the match when only they saw the line break', () => {
    const { net, host, all, guests: [g] } = match(2, { delay: 60 });
    const { me } = g.session!;
    net.flap(CODE, 'G1', 'Host');
    run(all, 0.5);
    expect(g.session).toBeUndefined();
    g.press = () => ({ mz: 1 });
    run(all, 3);
    expect(g.session?.me).toBe(me);
    const [mine, theirs] = [g.session!.world.players[me], host.host.game.world.players[me]];
    expect([theirs.bot, theirs.name]).toEqual([false, 'G1']);
    g.press = () => ({});
    run(all, 1);
    expect(apart(mine, theirs)).toBeLessThan(0.05);
  });

  it('does not seat somebody whose hello comes after they have gone', () => {
    const { net, host, all } = match(1);
    const gone = net.join('gone')(CODE, false, nobody);
    run(all, 0.1);
    net.weather = { delay: 200 };
    gone.tell('Host', { t: 'hello', build: 'dev', key: 'x', member: { name: 'Gone', look: 1 } });
    net.weather = { delay: 1 };
    gone.close();
    run(all, 1);
    expect(host.members.map((m) => m.name)).toEqual(['Host', 'G1']);
    expect(host.host.game.world.players.filter((p) => !p.bot)).toHaveLength(2);
  });

  it('gives a copied tab a body of its own', () => {
    const { net, host, all, guests: [g] } = match(1);
    const copy = new Browser(net, CODE, false, 'Copy', 'copy', 'key-G1');
    run([...all, copy], 3);
    const seats = [g, copy].map((b) => b.session!.me);
    expect(new Set(seats).size).toBe(2);
    for (const b of [g, copy]) expect(b.session!.silence).toBeLessThan(0.3);
    expect(host.members.map((m) => m.name).sort()).toEqual(['Copy', 'G1', 'Host']);
    // And no fight over the place afterwards.
    const starts = [g.starts, copy.starts];
    run([...all, copy], 5);
    expect([g.starts, copy.starts]).toEqual(starts);
  });

  it('waits for the next round when no bot is left', () => {
    const { net, host, all } = room(6);
    host.lobby.start(5);
    run(all, 1);
    const late = new Browser(net, CODE, false, 'Late');
    run([...all, late], 1);
    expect(late.session).toBeUndefined();
    expect(late.running).toBe(true);
    host.lobby.finish();
    host.lobby.start(5);
    run([...all, late], 1);
    expect(late.session!.me).toBe(7);
  });

  it('hands a leaver to a bot, and gives them their place back when they return', () => {
    const { net, host, all, guests } = match(2);
    const seat = guests[0].session!.me;
    const place = () => host.host.game.world.players[seat];
    guests[0].lobby.close();
    run(all, 0.5);
    expect(place().bot).toBe(true);
    const back = new Browser(net, CODE, false, 'G1', 'other-peer', 'key-G1');
    run([...all, back], 1);
    expect(back.session!.me).toBe(seat);
    expect(place().bot).toBe(false);
  });

  it('knows a reloaded tab before the old line is seen to be dead', () => {
    const { net, host, all, guests } = match(2);
    const seat = guests[0].session!.me;
    guests[0].asleep = true;
    net.kill(CODE, 'G1');
    const back = new Browser(net, CODE, false, 'G1', 'other-peer', 'key-G1');
    run([...all, back], 6);
    expect(back.session!.me).toBe(seat);
    expect(host.members.map((m) => m.name)).toEqual(['Host', 'G2', 'G1']);
    expect(host.host.game.world.players[seat].bot).toBe(false);
  });

  // In a match a friend goes on hosting: comeback.test.ts.
  it('closes a waiting room at once when the host leaves on purpose', () => {
    const { host, all, guests } = room(2);
    host.lobby.close();
    run(all, 0.2);
    for (const g of guests) expect(g.reason).toMatch(/host left/);
  });

  it('waits a while for a host who reloads, then opens the same room again', () => {
    const { net, host, all, guests } = match(2);
    host.lobby.close('', true);
    run(all, 0.2);
    for (const g of guests) expect([g.waits, g.reason, g.session]).toEqual([1, '', undefined]);
    const again = new Browser(net, CODE, true, 'Host', 'host-again');
    run([again, ...guests], 1);
    for (const g of guests) expect(g.members.map((m) => m.name)).toEqual(['Host', 'G1', 'G2']);
    again.lobby.start(5);
    run([again, ...guests], 1);
    for (const g of guests) expect(g.session!.world.map).toBe(again.session!.world.map);
  });

  it('closes a waiting room when the host never comes back', () => {
    const { net, all, guests } = room(1);
    net.kill(CODE, 'Host');
    run(all, 170);
    expect(guests[0].reason).toBe('');
    run(all, 20);
    expect(guests[0].reason).toMatch(/host left/);
  });

  it('lets a bot stand in for a phone that has gone to sleep, and gives the body back', () => {
    const { host, all, guests } = match(1);
    const p = host.host.game.world.players[1];
    // The island was there before the phone went to sleep.
    host.host.game.world.players.forEach((q) => (q.here = true));
    guests[0].asleep = true;
    run(all, 3);
    expect(p.bot).toBe(false);
    run(all, 6);
    expect(p.bot).toBe(true);
    guests[0].asleep = false;
    run(all, 0.5);
    expect(p.bot).toBe(false);
  });
});

describe('staying together', () => {
  it('feels it at once when I walk into somebody', () => {
    const { host, all, guests: [g] } = match(1, { delay: 75 });
    const [him, me] = host.host.game.world.players;
    // On open ground, face to face.
    for (const p of [him, me]) Object.assign(p, { x: him.x, y: him.y, z: him.z, vx: 0, vz: 0 });
    me.z -= 1.5;
    run(all, 1);
    g.guest.stats.fixes.length = 0;
    // `yaw` 0 looks along z.
    g.press = () => ({ mz: 1, yaw: 0 });
    run(all, 3);
    const fixes = g.guest.stats.fixes;
    console.log('walking into somebody: fix p50', percentile(fixes, 0.5).toFixed(3), 'p95', percentile(fixes, 0.95).toFixed(3));
    expect(percentile(fixes, 0.95)).toBeLessThan(0.1);
  });

  /** Everybody runs about for a while. Compares what friends see with what the host had at that moment. */
  function measure(guests: number, weather: Weather, seconds = 12) {
    const party = match(guests, weather);
    const { host, all, net } = party;
    all.forEach((b, i) => (b.press = wander(i + 5)));
    run(all, 4);
    for (const g of party.guests) g.guest.stats.fixes.length = 0;
    net.bytes.clear();
    const history: { time: number; at: number[][] }[] = [];
    const seen: number[] = [];
    let bumps = 0;
    let frames = 0;
    let old: number[][] = [];
    const g = party.guests[0];
    run(all, seconds, () => {
      history.push({ time: performance.now(), at: host.host.game.world.players.map(at) });
      if (history.length > 60) history.shift();
      const now = g.session!.world.players.map(at);
      g.session!.takeEvents();
      const others = now.map((_, i) => i).filter((i) => i !== g.session!.me && !g.session!.world.players[i].bot && g.session!.world.players[i].role !== 'killer');
      for (const i of others) {
        const off = Math.min(...history.map((h) => Math.hypot(h.at[i][0] - now[i][0], h.at[i][1] - now[i][1], h.at[i][2] - now[i][2])));
        seen.push(off);
        // Nobody runs faster than 9 m a second, so a longer step is a jerk.
        if (old[i]) {
          frames++;
          if (Math.hypot(now[i][0] - old[i][0], now[i][2] - old[i][2]) > 0.3) bumps++;
        }
      }
      old = now;
    });
    const kb = (who: string, way: 'up' | 'down') => net.bytes.get(who)![way] / 1024 / seconds;
    const fixes = party.guests.flatMap((b) => b.guest.stats.fixes);
    const result = {
      path: percentile(seen, 0.99), jerks: bumps / frames, fix: percentile(fixes, 0.95), worst: Math.max(...fixes),
      delay: g.guest.delay, guestDown: kb('G1', 'down'), guestUp: kb('G1', 'up'), hostUp: kb('Host', 'up'),
    };
    all.forEach((b) => (b.press = () => ({})));
    host.host.game.world.players.forEach((p) => (p.bot = false));
    run(all, 1.8);
    const real = host.host.game.world.players;
    const before = real.map(({ x, y, z }) => ({ x, y, z }));
    run(all, 0.2);
    // The current still carries whoever is in the sea: a friend sees them where they were a moment ago, no longer than the 200 ms allowed below.
    const drift = real.map((p, i) => apart(before[i] as typeof p, p));
    const rest = Math.max(...party.guests.flatMap((b) => b.session!.world.players.map((p, i) => apart(p, real[i]) - drift[i])));
    console.log(guests + 1, JSON.stringify(weather), Object.entries({ ...result, rest }).map(([k, v]) => `${k} ${v.toFixed(3)}`).join('  '));
    return { ...result, rest };
  }

  it('on a good line', () => {
    const m = measure(1, { delay: 15, jitter: 3 });
    expect(m.fix).toBeLessThan(0.02);
    expect(m.path).toBeLessThan(0.1);
    expect(m.rest).toBeLessThan(0.05);
    expect(m.delay).toBeLessThan(90);
  });

  it('with eight people, for little data', () => {
    const m = measure(7, { delay: 30, jitter: 10 });
    expect(m.rest).toBeLessThan(0.05);
    expect(m.guestDown).toBeLessThan(10);
    expect(m.guestUp).toBeLessThan(8);
    expect(m.hostUp).toBeLessThan(70);
  });

  it('150 ms away with 5% lost and 30 ms of jitter', () => {
    const m = measure(3, { delay: 75, jitter: 30, loss: 0.05 });
    expect(m.fix).toBeLessThan(0.1);
    expect(m.path).toBeLessThan(0.5);
    expect(m.jerks).toBeLessThan(0.005);
    expect(m.rest).toBeLessThan(0.05);
    expect(m.delay).toBeLessThan(200);
  });

  it('on a terrible line', () => {
    const m = measure(1, { delay: 150, jitter: 120, loss: 0.2 });
    expect(m.rest).toBeLessThan(0.05);
    expect(m.jerks).toBeLessThan(0.03);
  });

  it('gets over a line that is cut for three seconds', () => {
    const { net, host, all, guests } = match(1, { delay: 40 });
    all.forEach((b, i) => (b.press = wander(i + 5)));
    run(all, 2);
    net.cut.add('G1');
    run(all, 3);
    expect(guests[0].session!.silence).toBeGreaterThan(2.5);
    net.cut.clear();
    run(all, 2);
    all.forEach((b) => (b.press = () => ({})));
    run(all, 1.5);
    expect(apart(guests[0].session!.world.players[1], host.host.game.world.players[1])).toBeLessThan(0.05);
  });

  it('never loses a key press or a sound, however bad the line', () => {
    const { host, all, guests } = match(1, { delay: 60, jitter: 40, loss: 0.25 });
    const g = guests[0];
    const p = host.host.game.world.players[1];
    let presses = 0;
    let flips = 0;
    const heard: string[] = [];
    let lit = p.lantern;
    let said = 0;
    g.press = (t) => ({ lantern: t % 20 === 0 && !!++presses });
    run(all, 6, (ms) => {
      if (p.lantern !== lit) flips++;
      lit = p.lantern;
      if (Math.floor(ms / 250) > said) {
        said++;
        host.host.game.events.push({ type: 'news', text: `n${said}` });
      }
      for (const e of g.session!.takeEvents()) if (e.type === 'news' && /^n\d/.test(e.text)) heard.push(e.text);
    });
    g.press = () => ({});
    run(all, 2, () => {
      if (p.lantern !== lit) flips++;
      lit = p.lantern;
      for (const e of g.session!.takeEvents()) if (e.type === 'news' && /^n\d/.test(e.text)) heard.push(e.text);
    });
    expect(presses).toBeGreaterThan(15);
    expect(flips).toBe(presses);
    expect(heard).toEqual(Array.from({ length: said }, (_, i) => `n${i + 1}`));
  });
});

describe('secrets', () => {
  const five = (): Seat[] => Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i === 4 ? 'killer' as const : 'survivor' as const }));
  const bytesFor = (world: World, viewer: number) => {
    const snap = { match: 1, n: 1, base: 0, tick: 1, ack: 0, events: [] };
    return JSON.stringify([[...writeSnap(snap, packFrame(world, viewer), undefined)], packInfo(world)]);
  };

  it('sends a guest exactly the same bytes whoever the traitor is, until the match is over', () => {
    const { world } = new Game(five(), 3, 7);
    const seen = [-1, 0, 1, 2].map((traitor) => {
      world.players.forEach((p) => p.role !== 'killer' && (p.role = p.id === traitor ? 'traitor' : 'survivor'));
      return bytesFor(world, 3);
    });
    expect(new Set(seen).size).toBe(1);
    // The traitor is told, and so is the killer nothing.
    world.players[3].role = 'traitor';
    expect(bytesFor(world, 3)).not.toBe(seen[0]);
    expect(unpackFrame(packFrame(world, 4), packInfo(world)).players[3].role).toBe('survivor');
    world.phase = 'over';
    expect(unpackFrame(packFrame(world, 4), packInfo(world)).players[3].role).toBe('traitor');
  });

  it('says no more about hunger than the totem\'s face does, and nothing about who threw what or which food is a joke', () => {
    const { world } = new Game(five(), 3, 7);
    const before = bytesFor(world, 0);
    Object.assign(world, { belly: 37, hunger: 77 });
    world.items.forEach((i) => Object.assign(i, { thrower: 2, fake: true }));
    expect(bytesFor(world, 0)).toBe(before);
    // Its face changes with its mood. That much may be seen.
    world.belly = 3;
    expect(unpackFrame(packFrame(world, 0), packInfo(world)).belly).toBe(8);
  });

  it('puts nothing of the roles into what can be seen at the start, and nothing of the start into what comes later', () => {
    // The seed can be worked out from where things lie. It must lead nowhere.
    const deal = (values: number[]) => {
      let n = 0;
      return () => values[n++ % values.length];
    };
    const seats: Seat[] = Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: false, look: i }));
    // The killer is the same each time. The traitor asked for it: the first of the others, the last, or nobody.
    const games = [0, 3, -1].map((n) => new Game(seats.map((s, i) => (i === n ? { ...s, wants: 'traitor' } : s)), 3, 7, deal([0.99])));
    expect(games.map((g) => g.world.players.findIndex((p) => p.role === 'traitor'))).toEqual([0, 3, -1]);
    expect(new Set(games.map((g) => bytesFor(g.world, 1))).size).toBe(1);
    let asked = 0;
    const game = new Game(seats, 3, 7, () => (asked++, 0.5));
    const before = asked;
    (game as unknown as { shuffled(l: number[]): void }).shuffled([1, 2, 3]);
    expect(asked).toBe(before + 2);
  });

  it('does not give away by a gap that something was kept from you', () => {
    const { host, all, guests } = match(2);
    const { game } = host.host;
    const numbers: number[] = [];
    const g = guests[0].guest as unknown as { events: { n: number; e: { text?: string } }[] };
    run(all, 2, () => {
      game.events.push({ type: 'tip', to: 0, text: 'x' }, { type: 'ping', x: 0, z: 0, why: 'reveal' }, { type: 'news', text: 'heard' });
      for (const e of g.events) if (e.e.text === 'heard' && !numbers.includes(e.n)) numbers.push(e.n);
      guests[0].session!.takeEvents();
    });
    expect(numbers.length).toBeGreaterThan(100);
    expect(numbers.at(-1)! - numbers[0]).toBeLessThanOrEqual(numbers.length + 10);
  });

  it('keeps a player\'s own numbers to themselves', () => {
    const { world } = new Game(five(), 3, 7);
    const before = bytesFor(world, 0);
    Object.assign(world.players[1], { stamina: 12, tired: true, rest: 3, cooldown: 0.4 });
    expect(bytesFor(world, 0)).toBe(before);
    expect(bytesFor(world, 1)).not.toBe(before);
  });

  it('never says the seed or the traitor in a whole match with every kind of message', () => {
    const { net, host, all, guests } = room(3);
    net.keep = true;
    host.lobby.start(5);
    const { game } = host.host;
    game.world.players.forEach((p, i) => (p.role = i === 1 ? 'traitor' : i === 4 ? 'killer' : 'survivor'));
    const seen = new Map<string, Set<string>>();
    all.forEach((b, i) => (b.press = wander(i)));
    run(all, 25, (ms) => {
      if (Math.floor(ms / 1000) % 5 === 4) {
        game.events.push({ type: 'ping', x: 1, z: 2, why: 'reveal' }, { type: 'tip', to: 1, text: 'only for one' }, { type: 'tip', to: 0, text: 'not for guests' }, { type: 'end', lines: ['P1 was the traitor'], last: '' });
      }
      for (const g of guests) {
        const s = seen.get(g.name) ?? new Set();
        g.session?.takeEvents().forEach((e) => s.add(e.type === 'ping' ? e.why : e.type === 'tip' ? e.text : e.type));
        g.session?.world.players.forEach((p) => p.id !== g.session!.me && p.role === 'traitor' && s.add('TRAITOR'));
        seen.set(g.name, s);
      }
    });
    expect(game.world.phase).not.toBe('over');
    expect(seen.get('G1')!.has('only for one')).toBe(true);
    for (const g of guests) for (const word of ['TRAITOR', 'reveal', 'end']) expect(seen.get(g.name)!.has(word), `${g.name} ${word}`).toBe(false);
    for (const g of ['G2', 'G3']) expect(seen.get(g)!.has('only for one')).toBe(false);
    // Words anywhere in what was sent, also in parts the game would not show.
    const raw = net.log.filter((m) => m.from === 'Host');
    expect(raw.length).toBeGreaterThan(1000);
    for (const m of raw) {
      const text = m.message instanceof Uint8Array ? new TextDecoder().decode(m.message) : JSON.stringify(m.message);
      expect(text).not.toMatch(/traitor|seed|belly|hunger|"key":/i);
      if (m.to !== 'G1') expect(text).not.toMatch(/only for one/);
    }
  });

  it('keeps the traitor off the host\'s own screen too', () => {
    const { host } = match(1);
    host.host.game.world.players[2].role = 'traitor';
    host.host.game.world.belly = 5;
    host.frame();
    expect(host.session!.world.players[2].role).toBe('survivor');
    expect(host.session!.world.belly).toBe(8);
    expect(host.session!.world.hunger).toBe(0);
  });
});

describe('bad messages', () => {
  const junk = (rng: () => number): Uint8Array => Uint8Array.from({ length: Math.floor(rng() * 300) }, (_, i) => (i ? Math.floor(rng() * 256) : 1 + Math.floor(rng() * 2)));

  it('ignores noise, broken and enormous messages on both sides', () => {
    const { host, all, guests } = match(1);
    const rng = makeRng(9);
    const h = host.host;
    const g = guests[0].guest;
    const good = writeSnap({ match: h.match, n: 1e6, base: 0, tick: 1, ack: 0, events: [] }, packFrame(h.game.world, 1), undefined);
    const before = JSON.stringify(h.game.world.players.map(at));
    for (let i = 0; i < 3000; i++) {
      h.receive('G1', junk(rng));
      g.receive(junk(rng));
      g.receive(good.slice(0, Math.floor(rng() * (good.length - 1))));
    }
    h.receive('nobody', junk(rng));
    h.receive('G1', new Uint8Array(1e6).fill(255));
    g.receive(new Uint8Array(1e6).fill(255));
    expect(JSON.stringify(h.game.world.players.map(at))).toBe(before);
    run(all, 1);
    expect(apart(g.world.players[1], h.game.world.players[1])).toBeLessThan(0.05);
    expect(h.game.world.players.every((p) => at(p).every(Number.isFinite))).toBe(true);
  });

  it('tells a guest\'s key to the host alone', () => {
    const net = new FakeNet();
    net.keep = true;
    const all = ['Host', 'G1', 'G2', 'G3'].map((n, i) => new Browser(net, CODE, !i, n));
    net.join('rogue')(CODE, false, nobody);
    run(all, 1);
    all[0].lobby.start(5);
    run(all, 1);
    const said = net.log.filter((m) => JSON.stringify(m.message).includes('key-G'));
    expect(said.map((m) => `${m.from}>${m.to}`)).toEqual(['G1>Host', 'G2>Host', 'G3>Host']);
  });

  it('believes nobody but the host', () => {
    const { net, all } = room(1);
    const lies = [{ t: 'full' }, { t: 'old' }, { t: 'bye' }, { t: 'lobby', members: [{ name: 'Fake', look: 1 }], playing: true }, { t: 'start', match: 1, seat: 1, info: {} }];
    const rogue: { tell(peer: string, message: object): void } = net.join('rogue')(CODE, false, { ...nobody, joined: (peer) => lies.forEach((m) => rogue.tell(peer, m)) });
    run(all, 0.5);
    net.weather = { delay: 100 };
    const late = new Browser(net, CODE, false, 'Late');
    run([...all, late], 2);
    for (const m of lies) for (const who of ['G1', 'Late']) rogue.tell(who, m);
    run([...all, late], 1);
    for (const b of [all[1], late]) expect([b.reason, b.members.map((m) => m.name)]).toEqual(['', ['Host', 'G1', 'Late']]);
  });

  it('shows someone who keeps coming back no more than one bot', () => {
    const { net, all } = match(1);
    const seen = new Set<number>();
    for (let i = 0; i < 8; i++) {
      const spy = new Browser(net, CODE, false, 'Spy', `spy${i}`, `new${i}`);
      run([...all, spy], 0.5);
      seen.add(spy.session!.me);
      spy.lobby.close();
      run(all, 0.3);
    }
    expect(seen.size).toBe(1);
  });

  it('leaves no body empty, and shows no second bot, when one line keeps changing its key', () => {
    const { net, host, all } = match(1);
    const seen = new Set<number>();
    const spy = net.join('spy')(CODE, false, { ...nobody, told: (_, m: any) => void (m.t === 'start' && seen.add(m.seat)) });
    for (let i = 0; i < 8; i++) run(all, 0.3, (t) => { if (t === 0) spy.tell('Host', { t: 'hello', build: 'dev', key: `new${i}`, member: { name: 'Spy', look: 1 } }); });
    expect(seen.size).toBe(1);
    spy.close();
    run(all, 1);
    // Whoever is not a person is a bot.
    expect(host.host.game.world.players.filter((p) => !p.bot).map((p) => p.id)).toEqual([0, 1]);
  });

  it('does not stop the match for whoever says that somebody else hosts', () => {
    const { net, host, all } = match(0);
    const { match: before } = host.host;
    const liar = net.join('liar')(CODE, false, nobody);
    run(all, 0.2);
    liar.tell('Host', { t: 'newer', term: 5 });
    run(all, 0.2);
    expect(host.lobby.hosting).toBe(true);
    // As a guest, but without a match that is any newer.
    for (const term of [undefined, 0, -1, 1e9, 'x']) {
      liar.tell('Host', { t: 'hello', build: 'dev', key: 'k', member: { name: 'Liar', look: 1 } });
      liar.tell('Host', { t: 'newer', term });
      run(all, 0.2);
      expect([host.lobby.hosting, host.host.match]).toEqual([true, before]);
    }
  });

  it('keeps count of a flood, whatever is said in between', () => {
    const { net, host, all } = room(1);
    const rude = net.join('rude')(CODE, false, nobody);
    run(all, 1);
    net.keep = true;
    const hello = { t: 'hello', build: 'dev', key: 'k', member: { name: 'Rude', look: 1 } };
    run(all, 2, () => { for (let i = 0; i < 5; i++) rude.tell('Host', hello), rude.tell('Host', { ...hello, rest: true }); });
    expect(net.log.filter((m) => m.from === 'Host' && m.to === 'G1').length).toBeLessThan(100);
    expect(host.members[1].name).toBe('G1');
  });

  it('starts for everyone, however often somebody says hello', () => {
    const { net, host, all, guests } = room(3);
    const rude = net.join('rude')(CODE, false, nobody);
    const shout = () => { for (let i = 0; i < 3; i++) rude.tell('Host', { t: 'hello', build: 'dev', key: 'k', member: { name: `n${Math.random()}`, look: 1 } }); };
    for (let round = 0; round < 3; round++) {
      run(all, 1.3, shout);
      host.lobby.start(5);
      run(all, 1, shout);
      for (const g of guests) expect(g.guest?.match).toBe(host.host.match);
      host.lobby.finish();
      run(all, 0.5);
    }
  });

  it('survives any words at all in the lobby', () => {
    const { net, host, all } = room(1);
    const rude = net.join('rude')(CODE, false, nobody);
    run(all, 0.1);
    const odd: unknown[] = [null, 5, 'x', [], {}, { t: 'hello' }, { t: 'hello', build: 'dev', member: null, key: {} }, { t: 'hello', build: 'dev', member: { name: { a: 1 }, look: 'x' } },
      { t: 'hello', build: 'dev', member: { name: 'y'.repeat(1e5), look: -1e300 } }, { t: 'start' }, { t: 'lobby', members: 7 }, { t: '__proto__' }];
    for (const m of odd) for (const who of ['Host', 'G1']) rude.tell(who, m as object);
    rude.tell('G1', { t: 'bye' });
    run(all, 1);
    expect(host.members).toHaveLength(3);
    expect(host.members[2].name.length).toBeLessThanOrEqual(14);
    expect(all[1].members.length).toBeGreaterThan(1);
    expect(all[1].reason).toBe('');
    rude.tell('Host', { t: 'bye' });
    run(all, 1);
    expect(host.members).toHaveLength(2);
  });

  it('does not let a flood through', () => {
    const { net, host, all } = room(1);
    const rude = net.join('rude')(CODE, false, nobody);
    run(all, 0.1);
    let lists = 0;
    const count = host.members;
    for (let i = 0; i < 5000; i++) rude.tell('Host', { t: 'hello', build: 'dev', key: 'k', member: { name: `n${i}`, look: 1 } });
    net.keep = true;
    run(all, 1);
    lists = net.log.filter((m) => m.to === 'G1').length;
    expect(count).toHaveLength(2);
    expect(lists).toBeLessThan(65);
  });

  it('does not let anybody move faster by sending more keys', () => {
    const { host, all, guests } = match(1);
    guests[0].asleep = true;
    const h = host.host;
    let driven = 0;
    const real = h.game.drive.bind(h.game);
    h.game.drive = (p, input) => {
      if (p.id === 1) driven++;
      real(p, input);
    };
    let seq = 1000;
    run(all, 10, () => h.receive('G1', writeKeys({ match: h.match, got: 0, heard: 0, inputs: Array.from({ length: 8 }, () => packInput(++seq, { ...idleInput(0), mz: 1 })) })));
    expect(driven).toBeLessThan(600 + 50);
    // Nor by asking for the place again all the time.
    driven = 0;
    run(all, 10, () => {
      (guests[0].lobby as any).hello('Host');
      h.receive('G1', writeKeys({ match: h.match, got: 0, heard: 0, inputs: Array.from({ length: 8 }, () => packInput(++seq, { ...idleInput(0), mz: 1 })) }));
    });
    expect(driven).toBeLessThan(600 + 70);
  });

  it('does not let another version in, nor another room\'s match', () => {
    const { net, host, all } = room(1);
    const reasons: unknown[] = [];
    const old = net.join('old')(CODE, false, { ...nobody, told: (who, m) => void (who === 'Host' && reasons.push(m)) });
    run(all, 0.1);
    old.tell('Host', { t: 'hello', build: 'last week', key: 'k', member: { name: 'Old', look: 1 } });
    // Version 4 said hello like this, and sent its keys as lists.
    old.tell('Host', { t: 'hello', member: { name: 'Older', look: 1 } });
    old.tell('Host', { t: 'keys', keys: [[1, 0, 1, 0, 0, 0]] });
    run(all, 1);
    expect(reasons).toEqual([{ t: 'old', playing: false }, { t: 'old', playing: false }]);
    expect(host.members.map((m) => m.name)).toEqual(['Host', 'G1']);
    expect(Number(APP.split('/').at(-1))).toBeGreaterThanOrEqual(5);
    const frame = packFrame(new Game([{ name: 'A', bot: false, look: 0 }], 1).world, 0);
    expect(readSnap(writeSnap({ match: 5, n: 1, base: 0, tick: 1, ack: 0, events: [] }, frame, undefined), 6, new Map())).toBeUndefined();
  });
});

describe('the wire', () => {
  it('brings back every number, and every field of the match', () => {
    const w = new Writer();
    const numbers = [0, 1, -1, 63, 64, -64, 127, 128, 300, -300, 2 ** 31 - 1, -(2 ** 31), 123456789];
    numbers.forEach((n) => w.int(n));
    w.text('Zoë 🐟');
    const r = new Reader(w.done());
    expect(numbers.map(() => r.int())).toEqual(numbers);
    expect(r.text()).toBe('Zoë 🐟');
    expect(() => r.byte()).toThrow();

    const { world } = new Game([{ name: 'A', bot: false, look: 3, wants: 'survivor' }, { name: 'B', bot: true, look: 1, wants: 'killer' }], 5);
    Object.assign(world.players[0], { limp: 1, q: [0.5, 0.5, -0.5, 0.5], vy: -3.25, hiding: 12, carry: 4, tired: true });
    const back = unpackFrame(packFrame(world, 0), JSON.parse(JSON.stringify(packInfo(world))));
    for (const key of Object.keys(world).filter((k) => k !== 'hunger')) expect(back, key).toHaveProperty(key);
    for (const key of Object.keys(world.players[0]) as (keyof Player)[]) {
      const [a, b] = [world.players[0][key], back.players[0][key]];
      if (typeof a === 'number') expect(b, key).toBeCloseTo(a, 1);
      else expect(b, key).toEqual(a);
    }
    for (const list of ['items', 'props'] as const) {
      expect(back[list]).toHaveLength(world[list].length);
      expect(back[list].map((o) => o.kind)).toEqual(world[list].map((o) => o.kind));
    }
  });

  it('sends only what changed, on top of any earlier snapshot', () => {
    const rng = makeRng(4);
    const older = new Map<number, Frame>();
    let frame: Frame = [[1, 2], Array.from({ length: 200 }, () => Math.floor(rng() * 1000)), [], [5]];
    const sent = writeSnap({ match: 1, n: 1, base: 0, tick: 0, ack: 0, events: [] }, frame, undefined);
    older.set(1, readSnap(sent, 1, older)!.frame);
    for (let n = 2; n < 60; n++) {
      const base = Math.max(1, n - 1 - Math.floor(rng() * 5));
      frame = frame.map((list) => list.map((v) => (rng() < 0.05 ? v + Math.floor(rng() * 20) - 10 : v)));
      if (n % 7 === 0) frame[2] = [...frame[2], n];
      const bytes = writeSnap({ match: 1, n, base, tick: n, ack: 0, events: [] }, frame, older.get(base));
      expect(bytes.length).toBeLessThan(260);
      const got = readSnap(bytes, 1, older)!;
      expect(got.frame).toEqual(frame);
      older.set(n, got.frame);
    }
    expect(readSnap(writeSnap({ match: 1, n: 99, base: 98, tick: 0, ack: 0, events: [] }, frame, frame), 1, older)).toBeUndefined();
  });

  it('brings back keys, and refuses odd ones', () => {
    const input: Input = { ...idleInput(1.234), mx: 0.6, mz: -0.8, pitch: -0.4, sprint: true, tapUse: true, lantern: true };
    const inputs = [packInput(7, input), packInput(8, input), packInput(9, idleInput(2))];
    expect(readKeys(writeKeys({ match: 3, got: 4, heard: 5, inputs }))).toEqual({ match: 3, got: 4, heard: 5, inputs });
    expect(unpackInput(inputs[0])).toEqual(input);
    const fast = unpackInput([1, 99000, 99000, 0, 9000, 0]);
    expect(Math.hypot(fast.mx, fast.mz)).toBeCloseTo(1);
    expect(fast.pitch).toBe(1.5);
    expect(readKeys(writeKeys({ match: 3, got: 4, heard: 5, inputs: [[1, 0, 0, 0, 0, 1 << 20]] }))).toBeUndefined();
    expect(readKeys(writeKeys({ match: 3, got: 4, heard: 5, inputs: Array.from({ length: 60 }, (_, i) => packInput(i, input)) }))).toBeUndefined();
  });

  it('does not begin on half a story', () => {
    const { host } = match(1);
    const { game, match: id, about } = host.host;
    const frame = packFrame(game.world, 1);
    const half = writeSnap({ match: id, n: 9, base: 8, tick: 0, ack: 0, events: [] }, frame, frame);
    expect(GuestSession.begin(half, id, about, 1, () => undefined)).toBeUndefined();
    expect(host.session).toBeInstanceOf(HostSession);
  });
});

describe('empty seats', () => {
  it('go to computer players who look like nobody else', () => {
    for (const total of [5, 8]) for (const worn of [[0], [3], [7], [3, 0, 4]]) {
      const people = worn.map((look, i) => ({ name: `P${i}`, bot: false, look }));
      const seats = fillWithBots(people, total);
      expect(seats.slice(0, people.length)).toEqual(people);
      expect(seats.length).toBe(total);
      expect(new Set(seats.map((s) => s.look)).size).toBe(total);
      expect(seats.every((s) => s.look >= 0 && s.look < 8)).toBe(true);
    }
  });
});
