import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HostSession } from '../src/net/session';
import { NIGHT_MAP, NIGHT_SIZE, nightSeats, type Step } from '../src/sim/firstnight';
import { IN_BOAT, TICK, idleInput, isPart, nearestSpot, type Input, type Player } from '../src/sim/game';
import { HIDING_SPOTS, dist, floorAt, makeRng, pierPoint, type Vec2 } from '../src/sim/island';
import { Planner } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { Body, angleTo, freshOrders } from '../src/sim/botbody';
import { Browser, FakeNet, run } from './fakenet';
import { LONG } from './play';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => sameLuck());
afterEach(() => void vi.useRealTimers());

/** Somebody who does what the picture on the thing says, and nothing else. */
class Student {
  private planner = new Planner();
  private body: Body;
  /** `slow`: seconds they stand there first, at every step. `idle`: never does anything. */
  constructor(private host: HostSession, private id: number, private slow = 0.6, private idle = false) {
    this.body = new Body(host.game, this.planner, makeRng(id + 1), this.me, 1);
  }
  private n = -1;
  private from = 0;
  private get me(): Player { return this.host.game.world.players[this.id]; }

  press(): Input {
    const w = this.host.game.world;
    const p = this.me;
    const { lesson } = w;
    this.planner.tick();
    if (!lesson || this.idle) return idleInput(p.aim);
    if (lesson.n !== this.n) [this.n, this.from] = [lesson.n, w.time];
    Object.assign(this.body.orders, freshOrders());
    if (w.time - this.from > this.slow) this.act(lesson.step, p);
    if (p.hiding >= 0) {
      const out = this.body.orders.press.includes('tapUse');
      this.body.drive();
      return { ...idleInput(p.aim), tapUse: out };
    }
    return this.body.drive();
  }

  private act(step: Step, p: Player): void {
    const w = this.host.game.world;
    const { lesson } = w;
    const o = this.body.orders;
    const go = (to: Vec2, stop = 1) => Object.assign(o, { to, stop, run: step !== 'walk' });
    const at = (to: Vec2 & { y?: number }, near = 1.8) => {
      go(to, near - 0.5);
      if (dist(p, to) > near) return false;
      this.body.halt();
      o.look = angleTo(p, to);
      return true;
    };
    const tap = () => { if (w.time % 0.4 < TICK) o.press.push('tapUse'); };
    if (step !== 'hide' && p.hiding >= 0) return tap();
    const boat = { ...pierPoint(21), y: 1.2 };
    const mend = () => {
      const part = w.items.find((i) => isPart(i) && i.holder !== IN_BOAT);
      if (part && part.holder < 0) return at(part) && tap();
      if (at(part && part.holder !== p.id ? pierPoint(17) : boat, 1.4)) part ? tap() : (o.use = true);
    };
    if (step === 'walk' || step === 'run') go(lesson!.at!, 1.5);
    else if (step === 'lantern') { if (!p.lantern && at(lesson!.at!)) tap(); }
    else if (step === 'part' || step === 'boat' || step === 'engine') mend();
    else if (step === 'hide') {
      if (p.hiding >= 0) return;
      const free = HIDING_SPOTS.filter((_, i) => !w.players.some((q) => q.hiding === i)).sort((a, b) => dist(a, p) - dist(b, p))[0];
      if (nearestSpot(p) >= 0) this.body.halt(), tap();
      else go(free, 1.2);
    } else if (step === 'friend') { if (at(w.players[lesson!.who!], 1.7)) o.use = true; }
    else if (step === 'lob') { if (at(w.players.at(-1)!, 11) && w.time % 1.2 < TICK) o.press.push('feed'); }
    else if (step === 'heal') { if (lesson!.item !== undefined && at(w.items[lesson!.item])) tap(); }
    else if (step === 'thief') { if (at(w.players[lesson!.who!], 1.7) && w.time % 0.5 < TICK) o.press.push('act'); }
    else if (step === 'gift' && at(boat, 3)) o.press.push(this.id % 2 ? 'feed' : 'tapUse');
  }
}

function alone(seed = 1, end = (_: boolean) => undefined as void) {
  const host = new HostSession(nightSeats([{ name: 'New', bot: false, look: 3 }], false), new Map(), 0, seed, () => undefined, NIGHT_MAP, undefined, undefined, NIGHT_SIZE);
  return host.teach(false, end);
}

const STUCK_AT = [[-2, -1.5, 0.00], [-2, 1.5, 1.04], [-0.5, -1.5, 4.68], [-3.5, 0, 5.20], [-0.5, 0, 5.20], [-2, -1.5, 0.00, 9]];

describe('the first night', () => {
  it('has what it needs on its island', () => {
    const host = alone();
    const foot = pierPoint(0);
    expect(HIDING_SPOTS.filter((h) => dist(h, foot) < 24).length).toBeGreaterThanOrEqual(8);
    expect(host.game.world.lesson!.step).toBe('walk');
    expect(host.game.parts.filter((i) => i.holder !== IN_BOAT)).toHaveLength(1);
    expect(host.game.world.players.map((p) => p.role)).toEqual(['survivor', 'traitor', 'killer']);
  });

  it('can be played to the end alone, also by somebody very slow', () => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
    for (const seed of [1, 2, 3]) {
      let ended: boolean | undefined;
      const host = alone(seed, (skipped) => void (ended = skipped));
      const w = host.game.world;
      const student = new Student(host, 0, seed === 3 ? 25 : 0.6);
      const times: string[] = [];
      let n = -1;
      for (let t = 0; t < 600 / TICK && ended === undefined; t++) {
        host.tick(student.press());
        vi.advanceTimersByTime(TICK * 1000);
        if (w.lesson!.n !== n) times.push(`${w.lesson!.step} ${w.time.toFixed(0)}`), (n = w.lesson!.n);
      }
      expect(times.map((x) => x.split(' ')[0])).toEqual(['walk', 'run', 'lantern', 'part', 'boat', 'hide', 'friend', 'lob', 'heal', 'engine', 'thief', 'engine', 'gift', 'end']);
      expect(ended).toBe(false);
      host.end();
    }
  });

  it('lets a coconut reach him from where people help their friend up', () => {
    // Places by the pier where he used to stand behind its torch post: out along it, across it, which way they look, and how often they miss first.
    for (const [out, side, aim, misses = 0] of STUCK_AT) {
      const host = alone();
      const night = host.night as unknown as { n: number; steps: string[]; step: string; next(): void };
      const w = host.game.world;
      const p = w.players[0];
      const him = w.players.at(-1)!;
      for (let i = 0; i < 20; i++) host.tick(idleInput());
      const at = pierPoint(out, side);
      Object.assign(p, { ...at, y: floorAt(at.x, at.z, 3, 0.3).y, vx: 0, vy: 0, vz: 0, aim, yaw: aim });
      night.n = night.steps.indexOf('lob') - 1;
      night.next();
      const from = w.time;
      const most = 10 + misses * 1.3;
      let thrown = 0;
      while (night.step === 'lob' && w.time - from < most) {
        const feed = w.time - from > 1 && (w.time - from) % 1.3 < TICK;
        if (feed) thrown++;
        host.tick({ ...idleInput(angleTo(p, him) + (thrown <= misses ? 0.7 : 0)), feed });
      }
      expect(w.time - from, `${out} ${side} ${aim} ${misses}`).toBeLessThan(most);
      host.game.physics.free();
    }
  });
  it('can be skipped at any moment, once', () => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
    const ended: boolean[] = [];
    const host = alone(1, (skipped) => void ended.push(skipped));
    for (let i = 0; i < 40; i++) host.tick(idleInput());
    host.night!.skip();
    host.night!.skip();
    vi.advanceTimersByTime(50);
    expect(ended).toEqual([true]);
    host.end();
  });
});

describe('the first night of a room', () => {
  const NAMES = ['Ann', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal'];
  const CODE = 'NIGHT';
  const clock = () => vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'queueMicrotask'] });
  /** They sit in the host's browser here: how keys travel is tested in net.test.ts. */
  const learn = (host: Browser, all: Browser[], idle: string[] = []) => {
    for (const b of all) {
      let student: Student | undefined;
      let of: unknown;
      b.press = () => {
        const h = host.host;
        const me = b.session?.me ?? -1;
        if (!h?.night || me < 0) return {};
        if (of !== h) (of = h), (student = new Student(h, me, 0.8, idle.includes(b.name)));
        return student!.press();
      };
    }
  };
  function room(n: number, idle: string[] = []) {
    const net = new FakeNet({ delay: 30 });
    const all = NAMES.slice(0, n).map((name, i) => new Browser(net, CODE, !i, name));
    run(all, 1);
    learn(all[0], all, idle);
    return { net, all, host: all[0] };
  }
  /** Until the first night is over. Returns how long it took and the steps every browser saw. */
  function play(all: Browser[], host: Browser, most = 240, each?: (t: number) => void) {
    const first = host.host;
    const seen = new Map(all.map((b) => [b.name, [] as Step[]]));
    let t = 0;
    for (; t < most && host.host === first; t += 0.5) {
      run(all, 0.5);
      for (const b of all) {
        const l = b.session?.world.lesson;
        if (!seen.has(b.name)) seen.set(b.name, []);
        if (l && seen.get(b.name)!.at(-1) !== l.step) seen.get(b.name)!.push(l.step);
      }
      each?.(t);
    }
    return { t, seen };
  }

  it.each(LONG ? [1, 2, 5, 8] : [1, 8])('takes %i people through every step together, and straight into a real match', (n) => {
    clock();
    const { all, host } = room(n);
    host.lobby.start(5, true);
    const { t, seen } = play(all, host);
    console.log(`${n} people: ${t} s`);
    expect(t).toBeLessThan(120);
    for (const steps of seen.values()) expect(steps).toEqual(['walk', 'run', 'lantern', 'part', 'boat', 'hide', 'friend', 'lob', 'engine', 'thief', 'engine', 'gift', 'end']);
    run(all, 2);
    for (const b of all) {
      expect(b.session!.world.lesson).toBeFalsy();
      expect(b.session!.world.players).toHaveLength(Math.max(5, n));
      expect(b.starts).toBe(2);
    }
    expect(host.host.night).toBeUndefined();
    // And never again in this room.
    host.lobby.finish();
    run(all, 1);
    host.lobby.start(5, true);
    expect(host.host.night).toBeUndefined();
    all.forEach((b) => b.lobby.close());
  });

  it('does not wait long for somebody who does nothing', () => {
    clock();
    const { all, host } = room(3, ['Cat']);
    host.lobby.start(5, true);
    const { t, seen } = play(all, host);
    expect(seen.get('Ann')!.at(-1)).toBe('end');
    expect(t).toBeLessThan(150);
    all.forEach((b) => b.lobby.close());
  });

  it('never gets stuck: with nobody at the keys the totem does it all', () => {
    clock();
    const { all, host } = room(2, ['Ann', 'Ben']);
    host.lobby.start(5, true);
    const { t, seen } = play(all, host);
    expect(seen.get('Ben')!.at(-1)).toBe('end');
    expect(t).toBeLessThan(200);
    all.forEach((b) => b.lobby.close());
    let ended = false;
    const one = alone(1, () => void (ended = true));
    for (let i = 0; i < 800 / TICK && !ended; i++) {
      one.tick(idleInput());
      vi.advanceTimersByTime(TICK * 1000);
    }
    expect(ended).toBe(true);
    one.end();
  });

  it('shows what a traitor does, also to friends who never start the engine', () => {
    clock();
    const { all, host } = room(2, ['Ann', 'Ben']);
    host.lobby.start(5, true);
    let robbed = 0;
    for (let i = 0; i < 200 / TICK && host.session!.world.lesson?.step !== 'gift'; i++) {
      run(all, TICK);
      const w = host.session!.world;
      if (w.lesson?.step === 'thief' && w.players[w.lesson.who!].carry >= 0) robbed += TICK;
    }
    expect(robbed).toBeGreaterThan(5);
    all.forEach((b) => b.lobby.close());
  });

  it('takes E as an answer to the totem and not for the bush beside you', () => {
    const host = alone();
    const night = host.night as unknown as { n: number; steps: string[]; step: string; next(): void };
    const p = host.game.world.players[0];
    for (let i = 0; i < 20; i++) host.tick(idleInput());
    const bush = HIDING_SPOTS.find((h) => dist(h, pierPoint(0)) < 40)!;
    const beside = () => Object.assign(p, { x: bush.x, y: bush.y, z: bush.z, vx: 0, vy: 0, vz: 0, hiding: -1 });
    // Any other time the same key at the same place is for the bush.
    beside();
    host.tick({ ...idleInput(), tapUse: true });
    expect(p.hiding).toBeGreaterThanOrEqual(0);
    beside();
    night.n = night.steps.indexOf('gift') - 1;
    night.next();
    host.tick(idleInput());
    expect(night.step).toBe('gift');
    host.tick({ ...idleInput(), tapUse: true });
    expect(night.step).toBe('end');
    expect(p.hiding).toBe(-1);
    host.game.physics.free();
  });
  it('is skipped by the host for everybody, and does not come back', () => {
    clock();
    const { all, host } = room(3);
    host.lobby.start(5, true);
    run(all, 5);
    for (const b of all) expect(b.session!.world.lesson).toBeTruthy();
    host.host.night!.skip();
    run(all, 2);
    for (const b of all) {
      expect(b.session!.world.lesson).toBeFalsy();
      expect(b.starts).toBe(2);
    }
    host.lobby.start(5, true);
    expect(host.host.night).toBeUndefined();
    all.forEach((b) => b.lobby.close());
  });

  it('goes on when somebody comes late and somebody leaves with the part in their hands', () => {
    clock();
    const { net, all, host } = room(3);
    host.lobby.start(5, true);
    let left = false;
    let late: Browser | undefined;
    const { t, seen } = play(all, host, 240, (at) => {
      const w = host.host.game.world;
      const part = w.items.find((i) => isPart(i) && i.holder !== IN_BOAT);
      const carrier = all.find((b) => b !== host && b.session && b.session.me === part?.holder);
      if (!left && carrier && w.lesson) {
        left = true;
        all.splice(all.indexOf(carrier), 1);
        carrier.lobby.close();
      }
      if (at === 4) {
        late = new Browser(net, CODE, false, 'Zoe');
        all.push(late);
        learn(host, [late]);
      }
      if (at === 10) expect(late!.session?.world.lesson).toBeTruthy();
    });
    expect(seen.get('Ann')!.at(-1)).toBe('end');
    expect(t).toBeLessThan(150);
    run(all, 2);
    for (const b of all) expect(b.session!.world.lesson).toBeFalsy();
    expect(late!.session!.world.players[late!.session!.me].name).toBe('Zoe');
    all.forEach((b) => b.lobby.close());
  });

  it('tells guests nothing about the match that follows', () => {
    clock();
    const { net, all, host } = room(3);
    net.keep = true;
    host.lobby.start(5, true);
    const night = host.host;
    run(all, 5);
    const before = JSON.stringify(net.log.filter((m) => m.sure).map((m) => m.message));
    expect(before).not.toContain('seed');
    // The friend's secret is a secret here too.
    for (const b of all.slice(1)) expect(b.session!.world.players.filter((p) => p.role === 'traitor')).toHaveLength(0);
    night.night!.skip();
    run(all, 3);
    expect(host.host.about.world.map).not.toBe(NIGHT_MAP);
    for (const b of all.slice(1)) {
      const { me, world } = b.session!;
      expect(world.players.filter((p) => p.role === 'traitor' && p.id !== me)).toHaveLength(0);
    }
    all.forEach((b) => b.lobby.close());
  });
});
