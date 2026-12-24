/**
 * How computer survivors use emotes: they wave back, and when all is quiet or far too quiet they now and then point,
 * hush each other or shiver. The traitor's body does exactly the same, for nothing here asks who somebody is.
 * It has dice of its own, so a match goes the same way whether or not anybody waves.
 */
import { ON_GROUND, isPart, type Input, type Player, type World } from './game';
import { clearLine, dist, makeRng, type Vec2 } from './island';
import { angleBetween } from './move';
import { Emote } from './emotes';
import { HIMSELF, masked } from './gimmick';

interface Mind {
  /** What it is about to do, from when and until when it stands still for that. */
  act: number; from: number; until: number; at?: Vec2;
  /** No answers, and no ideas of its own, before then. */
  answer: number; idea: number;
  /** When it last looked round, and what everybody was doing then. */
  looked: number; seen: Map<number, number>;
  still: number;
}

const HEARTBEAT = 22;

export class Manners {
  private rng: () => number;
  private minds = new Map<number, Mind>();
  constructor(seed: number) {
    this.rng = makeRng(seed ^ 0x2f6e2b1);
  }

  /** Takes what the bot wants to press, and adds an emote when there is a moment for one. */
  add(world: World, p: Player, input: Input): Input {
    if (p.role === 'killer') return input;
    const now = world.time;
    let m = this.minds.get(p.id);
    if (!m) this.minds.set(p.id, (m = { act: 0, from: 0, until: 0, answer: 0, idea: now + 15 + this.rng() * 40, looked: 0, seen: new Map(), still: now }));
    // Anything that matters comes first.
    const busy = input.sprint || input.jump || input.act || input.use || input.tapUse || input.grab || input.feed || input.drop || p.carry >= 0 || p.grip >= 0 || p.hiding >= 0 || p.hold > 0 || p.status !== 'up' || p.limp > 0;
    if (Math.hypot(p.vx, p.vz) > 0.4 || busy) m.still = now;
    if (busy) m.act = 0;
    if (!busy && now - m.looked > 0.25) {
      m.looked = now;
      this.look(world, p, m, now);
    }
    if (!m.act) return input;
    if (now > m.until) {
      m.act = 0;
      return input;
    }
    // Stops, turns, and then the hand comes up.
    input.mx = input.mz = 0;
    if (m.at) input.yaw = p.aim + Math.max(-0.12, Math.min(0.12, angleBetween(p.aim, Math.atan2(m.at.x - p.x, m.at.z - p.z))));
    input.pitch = 0;
    if (now >= m.from && !p.emote && now < m.until - 1.5 && Math.hypot(p.vx, p.vz) < 0.9) input.emote = m.act;
    return input;
  }

  private look(world: World, p: Player, m: Mind, now: number): void {
    const sees = (q: Vec2 & { y: number }, far: number) => dist(p, q) < far && clearLine(p, q);
    const killer = world.players.find((q) => q.role === 'killer');
    // No heart beats for him while he wears a face, or is gone in a bush or in the sea: nobody may shiver at him, or not wave back.
    const danger = killer && killer.status === 'up' && (killer.guise ?? HIMSELF) === HIMSELF ? dist(killer, p) : 99;
    const foe = (q: Player) => q.role === 'killer' && !masked(q);
    const plan = (act: number, wait: number, long: number, at?: Vec2) => {
      Object.assign(m, { act, from: now + wait, until: now + wait + long, at: at && { x: at.x, z: at.z }, idea: now + 35 + this.rng() * 50 });
    };
    // Somebody just began to wave, looking this way.
    for (const q of world.players) {
      // Nobody alive sees a ghost wave.
      if (q.status === 'ghost') continue;
      const was = m.seen.get(q.id) ?? 0;
      m.seen.set(q.id, q.emote);
      if (q === p || foe(q) || q.emote !== Emote.wave || was === Emote.wave || m.act || now < m.answer) continue;
      if (danger < 14 || !sees(q, 12) || Math.abs(angleBetween(q.aim, Math.atan2(p.x - q.x, p.z - q.z))) > 0.9) continue;
      m.answer = now + 7 + this.rng() * 5;
      return plan(Emote.wave, 0.35 + this.rng() * 0.5, 2.6, q);
    }
    if (m.act || now < m.idea || now - m.still < 0.6) return;
    const friend = world.players.find((q) => q !== p && !foe(q) && q.status === 'up' && q.hiding < 0 && sees(q, 8));
    // The heart beats, so everybody knows he is near. Too near is a reason to run, not to stand and shake.
    if (danger < HEARTBEAT && danger > 11) return friend && this.rng() < 0.6 ? plan(Emote.hush, 0.1, 2.8, friend) : plan(Emote.shiver, 0.1, 3.4);
    if (danger < HEARTBEAT || !friend) return;
    const part = world.items.find((i) => isPart(i) && i.holder === ON_GROUND && i.lost <= 0 && dist(i, p) > 3 && sees(i, 13));
    if (part) plan(Emote.point, 0.5, 3.2, part);
    else if (this.rng() < 0.25) plan(Emote.wave, 0.3, 2.6, friend);
    else m.idea = now + 10 + this.rng() * 20;
  }
}
