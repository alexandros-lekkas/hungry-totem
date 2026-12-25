import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { HostSession } from '../src/net/session';
import { CHAPTERS } from '../src/sim/school';
import type { SchoolLesson } from '../src/sim/school/chapter';
import { IN_BOAT, TICK, idleInput, type Input } from '../src/sim/game';
import { dist, makeRng } from '../src/sim/island';
import { Planner } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { Body, angleTo, freshOrders } from '../src/sim/botbody';
import { LONG, sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => sameLuck());

type Id = 'stop' | 'save' | 'dead' | 'deal';
const IDS: Id[] = ['stop', 'save', 'dead', 'deal'];
function begin(id: Id, seed = 1) {
  const card = CHAPTERS.find((c) => c.id === id)!;
  const host = new HostSession(card.seats({ name: 'New', bot: false, look: 3 }), new Map(), 0, seed, () => undefined, card.map, undefined, undefined, card.size);
  const school = card.open(host.game, (host as any).bots, undefined, () => undefined).begin();
  host.night = school as any;
  return { host, school, lesson: () => host.game.world.lesson as unknown as SchoolLesson };
}

/** Goes to the sign and does what it says once the key shows, and nothing else. */
function student({ host, lesson }: ReturnType<typeof begin>) {
  const w = host.game.world;
  const me = w.players[0];
  const planner = new Planner();
  const body = new Body(host.game, planner, makeRng(3), me, 1);
  return (): Input => {
    planner.tick();
    const o = body.orders;
    Object.assign(o, freshOrders(), { look: undefined, to: undefined });
    const { step, sign } = lesson();
    const every = (s: number) => w.time % s < TICK;
    if (step === 'offer') return { ...idleInput(me.aim), feed: every(0.5) };
    if (!sign || me.limp > 0) return me.status === 'up' ? body.drive() : idleInput(me.aim);
    const far = dist(me, sign.at);
    const near = far < Math.min((sign.reach ?? 0) * 0.75, sign.key === 'KeyF' ? 8 : sign.picture === 'ball' ? 12 : 99);
    // What the dead throw flies past their right shoulder, where their eyes are.
    const yaw = angleTo(me, sign.at) + (step === 'hurl' && sign.key === 'KeyF' ? Math.asin(Math.min(1, 1.2 / Math.max(far, 1.2))) : 0);
    if (me.status !== 'up') return { ...idleInput(yaw), mx: near ? 0 : Math.sin(yaw), mz: near ? 0 : Math.cos(yaw), feed: near && sign.key === 'KeyF' && every(0.5), tapUse: near && sign.key === 'KeyE' && every(0.4) };
    if (!near) Object.assign(o, { to: sign.at, stop: 0.3, run: true });
    else {
      o.look = yaw;
      if (sign.hold) o.use = true;
      else if (every(sign.key === 'KeyF' ? 1.1 : 0.4)) o.press.push(sign.key === 'KeyF' ? 'feed' : sign.key === 'Click' ? 'act' : 'tapUse');
    }
    return body.drive();
  };
}

describe('the survivors\' chapters', () => {
  it('the offer: a part put back is not lost, and to confess does not end the lesson', () => {
    const chapter = begin('deal');
    const { host, lesson } = chapter;
    const w = host.game.world;
    const [me, friend] = w.players;
    const keys = student(chapter);
    const until = (step: string) => { for (let i = 0; i < 60 / TICK && lesson().step !== step; i++) host.tick(keys()); expect(lesson().step).toBe(step); };
    until('tell');
    // She keeps away. Whoever corners her can say it.
    for (let i = 0; i < 3 / TICK; i++) {
      Object.assign(friend, { x: me.x + Math.sin(me.aim) * 1.2, z: me.z + Math.cos(me.aim) * 1.2 });
      host.tick({ ...idleInput(me.aim), use: true });
    }
    expect([host.game.weight.acts.some((a) => a.what === 'confessed'), me.role]).toEqual([true, 'traitor']);
    until('lose');
    const part = w.items[me.carry];
    for (let i = 0; i < 6 / TICK && part.holder !== IN_BOAT; i++) host.tick({ ...idleInput(me.aim), use: true, tapUse: i % 10 === 0 });
    expect([part.holder, lesson().step]).toEqual([IN_BOAT, 'lose']);
    until('free');
    for (let i = 0; i < 20 / TICK; i++) host.tick(idleInput(me.aim));
    expect(host.game.parts.filter((i) => i.holder === IN_BOAT)).toHaveLength(2);
    host.end();
  });
  it.each(IDS)('%s can be played to its last step by doing what the sign says', (id) => {
    for (const seed of [1, 2]) {
      const chapter = begin(id, seed);
      const { host, lesson } = chapter;
      const w = host.game.world;
      const keys = student(chapter);
      const seen: string[] = [];
      let last = '';
      while (w.time < 240 && !lesson().free) {
        host.tick(keys());
        if (lesson().step !== last) (last = lesson().step), seen.push(`${last} ${w.time.toFixed(0)}`);
      }
      if (LONG || w.time > 100) console.log(id, seed, seen.join(', '));
      expect(seen.at(-1), seen.join(', ')).toMatch(/^free/);
      expect(w.time, seen.join(', ')).toBeLessThan(100);
      // It does not end by itself.
      for (let i = 0; i < 60 / TICK; i++) host.tick(idleInput(w.players[0].aim));
      expect([w.phase, lesson().step, w.players[0].status, w.bloodMoon]).toEqual(['play', 'free', 'up', false]);
      host.end();
    }
  });

  it.each(IDS)('%s waits for somebody who does nothing', (id) => {
    const { host, lesson } = begin(id);
    const w = host.game.world;
    for (let i = 0; i < 150 / TICK; i++) host.tick(idleInput(w.players[0].aim));
    expect([w.phase, lesson().n]).toEqual(['play', 0]);
    host.end();
  });
});
