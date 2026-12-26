/** How to play: every chapter can be done by whoever does what the pictures say, ends no step by a clock, and is left only by the door. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HostSession } from '../src/net/session';
import { CHAPTERS } from '../src/sim/school';
import { readFor } from '../src/sim/school/chapter';
import { FIRST } from '../src/sim/school/first';
import { hasIcon } from '../src/hud-icons';
import { IN_BOAT, TICK, idleInput, isPart, nearestSpot, type Input, type Player } from '../src/sim/game';
import { HIDING_SPOTS, clearLine, dist, floorAt, makeRng, pierPoint, type Vec2 } from '../src/sim/island';
import { Planner } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { Body, angleTo, freshOrders } from '../src/sim/botbody';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] })));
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

  private act(step: string, p: Player): void {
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
    if (step === 'walk' || step === 'run') lesson!.sign && go(lesson!.sign!.at, 1.5);
    else if (step === 'lantern') { if (!p.lantern && at(lesson!.lamp!)) tap(); }
    else if (step === 'part' || step === 'boat' || step === 'engine' || step === 'again') mend();
    else if (step === 'hide') {
      if (p.hiding >= 0) return;
      const free = HIDING_SPOTS.filter((_, i) => !w.players.some((q) => q.hiding === i)).sort((a, b) => dist(a, p) - dist(b, p))[0];
      if (nearestSpot(p) >= 0) this.body.halt(), tap();
      else go(free, 1.2);
    } else if (step === 'friend') { if (at(w.players.at(-2)!, 1.7)) o.use = true; }
    else if (step === 'lob') { if (at(w.players.at(-1)!, 11) && w.time % 1.2 < TICK) o.press.push('feed'); }
    else if (step === 'heal') { if (lesson!.sign && at(lesson!.sign.at)) tap(); }
    else if (step === 'thief') { if (at(w.players.at(-2)!, 1.7) && w.time % 0.5 < TICK) o.press.push('act'); }
    else if (step === 'gift' && at(boat, 3)) o.press.push('tapUse');
  }
}

function open(card = FIRST, seed = 1, end = (_: boolean) => undefined as void) {
  const host = new HostSession(card.seats({ name: 'New', bot: false, look: 3 }), new Map(), 0, seed, () => undefined, card.map, undefined, undefined, card.size);
  return host.teach(card, end);
}
type Inner = { n: number; list: { id: string }[]; step: string; next(n: number): void };
const goTo = (host: HostSession, id: string): Inner => {
  const night = host.night as unknown as Inner;
  night.next(night.list.findIndex((s) => s.id === id));
  return night;
};

const STUCK_AT = [[-2, -1.5, 0.00], [-2, 1.5, 1.04], [-0.5, -1.5, 4.68], [-3.5, 0, 5.20], [-0.5, 0, 5.20], [-2, -1.5, 0.00, 9]];

describe('every chapter', () => {
  it.each(CHAPTERS.map((c) => [c.id, c] as const))('%s: waits for ever, has a picture for every sign, and only the door ends it', (_, card) => {
    const ended: boolean[] = [];
    const host = open(card, 1, (done) => void ended.push(done));
    const w = host.game.world;
    const first = w.lesson!.step;
    for (let i = 0; i < 240 / TICK; i++) {
      host.tick(idleInput());
      const { sign } = w.lesson!;
      if (sign && !['walk', 'run'].includes(sign.picture)) expect(hasIcon(sign.picture), sign.picture).toBe(true);
    }
    vi.advanceTimersByTime(50);
    expect([w.lesson!.step, w.phase, w.players[0].status.replace('ghost', card.id === 'dead' ? 'up' : 'ghost'), ended]).toEqual([first, 'play', 'up', []]);
    host.night!.leave();
    host.night!.leave();
    vi.advanceTimersByTime(50);
    expect(ended).toEqual([false]);
    host.end();
  });
});

/** Every way into a chapter: each of the three killers is one of its own. */
const WAYS = CHAPTERS.flatMap((c) => (c.picks ?? [undefined]).map((pick) => [`${c.id} ${pick ?? ''}`, c, pick] as const));
describe('after the last step', () => {
  it.each(WAYS)('%s: goes on however often everybody is hit, and with a boat that runs', (_, card, pick) => {
    const ended: boolean[] = [];
    const host = new HostSession(card.seats({ name: 'New', bot: false, look: 3 }, pick), new Map(), 0, 1, () => undefined, card.map, undefined, undefined, card.size);
    host.teach(card, (done) => void ended.push(done), pick);
    const w = host.game.world;
    const night = host.night as unknown as Inner;
    night.next(night.list.length);
    host.tick(idleInput());
    expect(w.lesson!.free).toBe(true);
    const killer = w.players.find((p) => p.role === 'killer')!;
    const game = host.game as unknown as { hurt(p: Player, by: Player): void; sail(): void };
    for (let round = 0; round < 3; round++) {
      // Three hits for each, the real ones, and nobody is spared.
      for (const p of w.players) if (p !== killer) for (let hit = 0; hit < 3 && p.status === 'up'; hit++) { p.safe = 0; p.hp = Math.min(p.hp, 3 - hit); game.hurt(p, killer); }
      expect(w.players.filter((p) => p !== killer && p.status === 'up')).toEqual([]);
      host.tick(idleInput());
      expect(w.phase).toBe('play');
      const { time } = w;
      for (let t = 0; t < 30 / TICK; t++) host.tick(idleInput());
      expect(w.time - time).toBeGreaterThan(29);
      expect([w.phase, w.players[0].status, w.players.some((p) => p !== killer && p.status === 'up')]).toEqual(['play', 'up', true]);
    }
    game.sail();
    host.tick(idleInput());
    vi.advanceTimersByTime(50);
    expect([w.phase, w.players.some((p) => p.status === 'escaped'), ended]).toEqual(['play', false, []]);
    host.night!.leave();
    vi.advanceTimersByTime(50);
    expect(ended).toEqual([true]);
    host.end();
  });
});

describe('the first chapter', () => {
  it('has what it needs on its island', () => {
    const host = open();
    const foot = pierPoint(0);
    expect(HIDING_SPOTS.filter((h) => dist(h, foot) < 24).length).toBeGreaterThanOrEqual(8);
    expect(host.game.world.lesson!.step).toBe('walk');
    expect(host.game.parts.filter((i) => i.holder !== IN_BOAT)).toHaveLength(1);
    const can = host.game.parts.find((i) => i.kind === 'fuel can')!;
    expect(clearLine(host.game.world.lesson!.lamp!, can)).toBe(true);
    expect(host.game.world.players.map((p) => p.role)).toEqual(['survivor', 'traitor', 'killer']);
    host.end();
  });

  it.each([['quick', 1, 0], ['like most', 2, 0.6], ['very slow', 3, 25]])('can be done by somebody %s, every line stays to be read, and then it stays open', (_, seed, slow) => {
    const ended: boolean[] = [];
    const host = open(FIRST, seed, (done) => void ended.push(done));
    const w = host.game.world;
    const student = new Student(host, 0, slow);
    const steps: string[] = [];
    let [line, said, from] = [0, '', 0];
    const step = () => { host.tick(student.press()); vi.advanceTimersByTime(TICK * 1000); };
    for (let t = 0; t < 700 / TICK && !w.lesson!.free; t++) {
      step();
      const l = w.lesson!;
      if (steps.at(-1) !== l.step) steps.push(l.step);
      if (l.line === line) continue;
      // Two lines within one step may follow what happens. A new step never cuts one off.
      if (line && steps.length > 1 && l.n > 0) expect(w.time - from, said).toBeGreaterThan(Math.min(1.5, readFor(said) - 0.05));
      [line, said, from] = [l.line, l.say ?? '', w.time];
    }
    expect(steps).toEqual(['walk', 'run', 'lantern', 'part', 'boat', 'hide', 'friend', 'lob', 'heal', 'engine', 'thief', 'again', 'gift', 'end', 'free']);
    for (let t = 0; t < 90 / TICK; t++) step();
    expect([w.phase, w.lesson!.free, w.players[0].status, ended]).toEqual(['play', true, 'up', []]);
    host.night!.leave();
    vi.advanceTimersByTime(50);
    expect(ended).toEqual([true]);
    host.end();
  });

  it('waits for you to get back to the boat after the offer', () => {
    const host = open();
    const w = host.game.world;
    goTo(host, 'end');
    for (let i = 0; i < 30 / TICK; i++) host.tick(idleInput());
    expect(w.lesson!.step).toBe('end');
    expect(w.lesson!.sign?.picture).toBe('boat');
    Object.assign(w.players[0], pierPoint(21), { y: 1.2 });
    host.tick(idleInput());
    expect(w.lesson!.free).toBe(true);
    expect(host.night!.over).toBe(false);
    host.end();
  });

  it('lets a coconut reach him from where people help their friend up', () => {
    // Places by the pier where he used to stand behind its torch post: out along it, across it, which way they look, and how often they miss first.
    for (const [out, side, aim, misses = 0] of STUCK_AT) {
      const host = open();
      const w = host.game.world;
      const p = w.players[0];
      const him = w.players.at(-1)!;
      for (let i = 0; i < 20; i++) host.tick(idleInput());
      const at = pierPoint(out, side);
      Object.assign(p, { ...at, y: floorAt(at.x, at.z, 3, 0.3).y, vx: 0, vy: 0, vz: 0, aim, yaw: aim });
      const night = goTo(host, 'lob');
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
  it('takes E as an answer to the totem and not for the bush beside you', () => {
    const host = open();
    const p = host.game.world.players[0];
    for (let i = 0; i < 20; i++) host.tick(idleInput());
    const bush = HIDING_SPOTS.find((h) => dist(h, pierPoint(0)) < 40)!;
    const beside = () => Object.assign(p, { x: bush.x, y: bush.y, z: bush.z, vx: 0, vy: 0, vz: 0, hiding: -1 });
    // Any other time the same key at the same place is for the bush.
    beside();
    host.tick({ ...idleInput(), tapUse: true });
    expect(p.hiding).toBeGreaterThanOrEqual(0);
    beside();
    goTo(host, 'gift');
    host.tick(idleInput());
    expect(host.night!.step).toBe('gift');
    host.tick({ ...idleInput(), tapUse: true });
    expect(host.game.world.lesson!.offer).toBeUndefined();
    for (let i = 0; i < 6 / TICK && host.night!.step === 'gift'; i++) host.tick(idleInput());
    expect(host.night!.step).toBe('end');
    expect(p.hiding).toBe(-1);
    host.game.physics.free();
  });

  it('brings the part back when it lies in the sea', () => {
    const host = open();
    goTo(host, 'part');
    const part = host.game.world.items.find((i) => isPart(i) && i.holder !== IN_BOAT)!;
    Object.assign(part, { x: 0, y: -3, z: 400 });
    host.game.physics.placeItem(part.id, part.x, part.y, part.z);
    for (let i = 0; i < 30; i++) host.tick(idleInput());
    expect(dist(part, pierPoint(0))).toBeLessThan(20);
    host.end();
  });
});
