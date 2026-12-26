import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HostSession } from '../src/net/session';
import type { SchoolLesson } from '../src/sim/school/chapter';
import { KILLER, type Killer } from '../src/sim/school/killer';
import type { Bots } from '../src/sim/bots';
import { TICK, idleInput, type Game, type Input, type KillerLook, type Player } from '../src/sim/game';
import { HIDING_SPOTS, dist, makeRng, pierPoint, type Vec2 } from '../src/sim/island';
import { Planner } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { Body, angleTo, freshOrders } from '../src/sim/botbody';
import { decoyOf, lush, masked, posing } from '../src/sim/gimmick';
import { sameLuck } from './play';

/** Prints when each step began. */
const SHOW = false;
beforeAll(() => physicsReady);
beforeEach(() => sameLuck());
afterEach(() => void vi.useRealTimers());

const FIRST = ['walk', 'hear', 'find', 'hit'];
const REST = ['search', 'guard', 'floored', 'boat', 'free'];
const OWN: Record<KillerLook, string[]> = { fisherman: ['trick', 'hook'], clown: ['trick', 'greet'], hermit: ['trick', 'ambush', 'snare'], junkman: ['trick', 'lure', 'leap'] };
const lessonOf = (host: HostSession) => host.game.world.lesson as unknown as SchoolLesson;
const chapterOf = (host: HostSession) => host.night as unknown as Killer;

function round(look: KillerLook, from?: string, seed = 1, end = (_: boolean) => {}) {
  const host = new HostSession(KILLER.seats({ name: 'New', bot: false, look: 3 }, look), new Map(), 0, seed, () => undefined, KILLER.map, undefined, undefined, KILLER.size);
  const { game, bots } = host as unknown as { game: Game; bots: Bots };
  host.night = KILLER.open(game, bots, look, end).begin(from) as never;
  return host;
}

/** A new killer who does what the picture says, and nothing else. */
class Student {
  private planner = new Planner();
  private body: Body;
  private n = -1;
  private from = 0;
  private wasDown = false;
  constructor(private host: HostSession, private slow = 0.5) {
    this.body = new Body(host.game, this.planner, makeRng(7), this.me, 1);
  }
  private get me(): Player { return this.host.game.world.players[0]; }

  press(): Input {
    const w = this.host.game.world;
    const p = this.me;
    const lesson = lessonOf(this.host);
    this.planner.tick();
    if (lesson.n !== this.n) [this.n, this.from] = [lesson.n, w.time];
    Object.assign(this.body.orders, { to: undefined, look: undefined }, freshOrders());
    if (p.limp > 0) {
      const jump = !this.wasDown && w.time - this.from > 0;
      this.wasDown = !this.wasDown;
      return { ...idleInput(p.aim), jump };
    }
    if (w.time - this.from > this.slow) this.act(lesson, p);
    return this.body.drive();
  }

  private act({ step, ok }: SchoolLesson, p: Player): void {
    const w = this.host.game.world;
    const { spots } = chapterOf(this.host) as unknown as { spots: Record<string, Vec2> };
    const look = w.killerLook;
    const snare = w.items.some((i) => i.kind === 'snare' && i.holder === -1);
    const o = this.body.orders;
    const q = w.players[['hear', 'find', 'hit', 'search'].includes(step) ? 1 : 2];
    if (ok) return;
    const go = (to: Vec2, stop: number, run = false) => Object.assign(o, { to, stop, run });
    const strike = (t: Player) => {
      go(t, 1.5, true);
      if (dist(t, p) < 6) o.look = angleTo(p, t);
      if (dist(t, p) < 2.4 && p.cooldown <= 0 && t.limp <= 0) o.press.push('act');
    };
    if (step === 'walk') go(spots.totem, 2.5);
    else if (step === 'find') go(q, 3);
    else if (step === 'search') {
      if (q.hiding < 0) return void go(q, 5, true);
      const bush = HIDING_SPOTS[q.hiding];
      go(bush, 1.2, true);
      if (this.body.arrived() && w.time % 0.5 < TICK) o.press.push('tapUse');
    } else if (step === 'trick' && look === 'fisherman') Object.assign(o, { to: { ...spots.sea, swim: true }, stop: 1 });
    else if (step === 'hook') {
      if (dist(q, p) > 9) return void go(q, 8);
      o.look = angleTo(p, q);
      if (Math.abs(Math.sin(o.look - p.aim)) < 0.05 && p.trick <= 0) o.press.push('feed');
    } else if ((step === 'trick' && look === 'clown') || (step === 'greet' && !masked(p) && dist(q, p) > 5)) { if (p.trick <= 0 && !masked(p)) o.press.push('feed'); }
    else if (look === 'junkman' && ['trick', 'lure', 'leap'].includes(step)) {
      // The blow lands half a second after he is out: until then he keeps looking at them.
      if (!posing(p) && p.cooldown > 0 && step === 'leap' && dist(q, p) < 4) o.look = angleTo(p, q);
      else if (!posing(p)) { if (p.trick > 0 || dist(p, spots.lie) > 1.5) go(spots.lie, 1); else o.press.push('feed'); }
      // Lies there, and leaps only when told to and somebody is close.
      else if (step === 'leap' && dist(q, p) < 4) { o.look = angleTo(p, q); if (Math.abs(Math.sin(o.look - p.aim)) < 0.1) o.press.push('act'); }
    } else if (step === 'trick') go(spots.plants, 0.5);
    else if (step === 'ambush') { if (dist(q, p) < 2.6) strike(q); }
    else if (step === 'snare') { if (!snare && p.trick <= 0) o.press.push('feed'); }
    else if (['hit', 'guard', 'greet', 'boat'].includes(step)) strike(q);
  }
}

function play(host: HostSession, press: () => Input, seconds: number, until: () => boolean): string[] {
  const w = host.game.world;
  const steps: string[] = [];
  let n = -1;
  for (let t = 0; t < seconds / TICK && !until(); t++) {
    host.tick(press());
    const l = lessonOf(host);
    if (l.n !== n) steps.push(`${l.step} ${w.time.toFixed(0)}`), (n = l.n);
    // His gift at his feet: the big button would offer that and not the blow.
    if (!l.free && w.items.some((i) => i.fake && i.holder === -1)) steps.push('gift');
  }
  return steps;
}

describe('the chapter for a new killer', () => {
  it.each(['fisherman', 'clown', 'hermit', 'junkman'] as const)('can be done from the first step to the last as the %s, quickly or slowly', (look) => {
    // At these two the one who throws once stood behind a tree for ever, and once missed for ever from the same place.
    for (const [slow, seed] of { fisherman: [[3, 4]], clown: [[0.5, 1]], hermit: [[2.4, 3], [12, 2]], junkman: [[0.5, 1], [6, 2]] }[look]) {
      const host = round(look, undefined, seed);
      const student = new Student(host, slow);
      const steps = play(host, () => student.press(), 240, () => lessonOf(host).step === 'free');
      if (SHOW) console.log(look, slow, steps.join(', '));
      expect(steps.map((s) => s.split(' ')[0])).toEqual([...FIRST, ...OWN[look], ...REST]);
      host.end();
    }
  });

  it.each(['fisherman', 'clown', 'hermit', 'junkman'] as const)('shows only what is new when the %s is the second one', (look) => {
    const host = round(look, 'trick');
    const student = new Student(host);
    expect(play(host, () => student.press(), 90, () => lessonOf(host).step === 'free').map((s) => s.split(' ')[0])).toEqual([...OWN[look], 'boat', 'free']);
    // And then the two friends go about their own business.
    const { players } = host.game.world;
    let walked = 0;
    let was = players.map(({ x, z }) => ({ x, z }));
    play(host, () => idleInput(0), 15, () => {
      for (const i of [1, 2]) walked += Math.min(1, dist(players[i], was[i]));
      was = players.map(({ x, z }) => ({ x, z }));
      return false;
    });
    expect(walked).toBeGreaterThan(20);
    host.end();
  });

  it('teaches the Junkman to be the missing part, first in somebody\'s hand and then by himself, and it is seen that a hand on him costs two hearts, his leap one', () => {
    const host = round('junkman', 'trick');
    const w = host.game.world, [me, , friend] = w.players;
    const student = new Student(host);
    const lost: string[] = [];
    let was = 3, long = 0, is = '';
    play(host, () => {
      const step = lessonOf(host).step;
      if (friend.hp < 3 && was === 3) lost.push(`${is} ${3 - friend.hp}`);
      if (friend.hp === 1) long++;
      if (posing(me)) expect(decoyOf(w)!.kind).not.toBe('bandage');
      [was, is] = [friend.hp, step];
      return student.press();
    }, 90, () => lessonOf(host).step === 'free');
    expect(lost).toEqual(['lure 2', 'leap 1']);
    // Long enough for the slowest screen.
    expect(long * TICK).toBeGreaterThan(2);
    // The boat is whole again for what comes next.
    expect(host.game.boatReady()).toBe(true);
    host.end();
  });

  it('shows the hand on the Junkman first, then what it costs, and only then goes on', () => {
    const host = round('junkman', 'trick');
    const student = new Student(host);
    play(host, () => student.press(), 60, () => lessonOf(host).step === 'lure');
    const [me, , friend] = host.game.world.players;
    const seen: string[] = [];
    let [bends, holds, after] = [0, 0, 0];
    play(host, () => {
      const { sign, step } = lessonOf(host);
      if (step !== 'lure') return student.press();
      if (friend.hp === 3 && friend.hold > 0) bends += TICK;
      if (friend.hp === 1) after += TICK;
      if (friend.hp === 1 && posing(me)) holds += TICK;
      const now = `${friend.hp} ${sign?.picture} ${sign?.badge ?? ''}`.trim();
      if (seen.at(-1) !== now) seen.push(now);
      return student.press();
    }, 60, () => lessonOf(host).step === 'leap');
    expect(seen).toEqual(['3 take', '1 take no heart']);
    expect(bends).toBeGreaterThan(1);
    expect(after).toBeGreaterThan(1.5);
    // The hearts go at the hand, while he is still the part, and only then he stands up.
    expect(holds).toBeGreaterThan(0.6);
    expect(holds).toBeLessThan(1.1);
    // Still to be seen when the next line comes.
    expect([friend.hp, posing(me)]).toEqual([1, false]);
    host.end();
  });

  it('waits for the Junkman who gets up too early, and for the one who leaps at nobody', () => {
    const host = round('junkman', 'trick');
    const { spots } = chapterOf(host) as unknown as { spots: Record<string, Vec2> };
    const student = new Student(host);
    play(host, () => student.press(), 60, () => lessonOf(host).step === 'lure');
    const me = host.game.world.players[0];
    play(host, () => ({ ...idleInput(me.aim), act: true }), 1, () => !posing(me));
    play(host, () => idleInput(me.aim), 6, () => false);
    expect([lessonOf(host).step, lessonOf(host).sign?.key, posing(me)]).toEqual(['lure', 'KeyF', false]);
    expect(dist(lessonOf(host).sign!.at, spots.lie)).toBe(0);
    play(host, () => student.press(), 90, () => lessonOf(host).step === 'free');
    expect(lessonOf(host).step).toBe('free');
    host.end();
  });

  it.each(['fisherman', 'clown', 'hermit', 'junkman'] as const)('hides the first one in a bush, as the line says, for the %s', (look) => {
    const host = round(look, undefined, 1);
    const student = new Student(host);
    const prey = host.game.world.players[1];
    play(host, () => student.press(), 100, () => prey.hiding >= 0);
    expect(HIDING_SPOTS[prey.hiding]?.kind).toBe('bush');
    host.end();
  });

  it('never moves on for somebody who does nothing, and nobody comes to harm', () => {
    const host = round('hermit');
    expect(play(host, () => idleInput(0), 60, () => false).map((s) => s.split(' ')[0])).toEqual(['walk']);
    expect(host.game.world.phase).toBe('play');
    host.end();
  });

  it('goes on after the last step until you leave, however often they fall', () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const left: boolean[] = [];
    const host = round('clown', 'trick', 3, (done) => left.push(done));
    const w = host.game.world;
    const student = new Student(host);
    play(host, () => student.press(), 90, () => lessonOf(host).step === 'free');
    let falls = 0;
    let up = [true, true];
    play(host, () => {
      const now = [1, 2].map((i) => w.players[i].status === 'up');
      falls += now.filter((ok, i) => !ok && up[i]).length;
      up = now;
      // The real blow, on whoever is nearest, as often as it may.
      const prey = host.game.nearestPrey(w.players[0]);
      if (prey && prey.hiding < 0) Object.assign(w.players[0], { x: prey.x - 1.4, z: prey.z, y: prey.y });
      return { ...idleInput(prey ? angleTo(w.players[0], prey) : 0), act: true };
    }, 90, () => false);
    expect(falls).toBeGreaterThan(3);
    expect(w.phase).toBe('play');
    expect(left).toEqual([]);
    chapterOf(host).leave();
    vi.runAllTimers();
    expect(left).toEqual([true]);
    host.end();
  });

  it('has its places apart, in the open, with the plants thick enough', () => {
    const host = round('hermit');
    const { spots } = chapterOf(host) as unknown as { spots: Record<string, Vec2> };
    for (const [x, z] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) expect(lush({ x: spots.plants.x + x, z: spots.plants.z + z })).toBe(true);
    expect(dist(spots.plants, spots.walkB)).toBeLessThan(30);
    expect(dist(spots.start, spots.totem)).toBeGreaterThan(6);
    expect(dist(spots.shore, pierPoint(0))).toBeLessThan(12);
    host.end();
  });
});
