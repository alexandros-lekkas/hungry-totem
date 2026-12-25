/**
 * Computer players. They press the same buttons as people do, and know only what a person in their
 * place would: what is in front of their eyes, what they hear, the map, and what they remember.
 *
 * Here: what all of them share. survivorbot.ts and killerbot.ts decide, botbody.ts walks and looks.
 */
import type { Fan } from './twists/fans';
import { IN_BOAT, ON_GROUND, idleInput, isPart, type Game, type GameEvent, type Input, type Player } from './game';
import { CAMP, DOCK, PLACES, SPOTS, clamp, clearLine, dist, landHeight, makeRng, type Vec2 } from './island';
import { angleBetween } from './move';
import { Planner, open, survey } from './path';
import { Body, angleTo } from './botbody';
import { clues } from './clues';
import { KillerBrain } from './killerbot';
import { masked } from './gimmick';
import { Manners } from './manners';
import { GHOST_EYE, hurlFar } from './offer';
import { calm } from './minder';
import { Moths } from './moths';
import { SurvivorBrain } from './survivorbot';
import { lookOut } from './balloonbot';

/** Somewhere worth walking to, with spots to look at once there. */
export interface Haunt extends Vec2 {
  name: string;
  points: Vec2[];
}

export interface Brain {
  /** What they make of the night's own business. */
  readonly fan?: Fan;
  readonly body: Body;
  /** About ten times a second. */
  think(): void;
  hear(e: GameEvent): void;
}

/** How often a brain thinks, in ticks. */
const EVERY = 6;

export class Bots {
  readonly planner = new Planner();
  readonly rng: () => number;
  readonly haunts: Haunt[] = [];
  /** Who is doing what, so two people do not run for the same thing. It stands in for talking. */
  readonly claims = new Map<string, { by: number; until: number }>();
  /** How gentle the killer is, 0 to 1. For someone's first rounds. */
  ease = 0;
  /** Who last carried each item. */
  readonly bearers = new Map<number, number>();
  /** Bodies of people who are away, and since when (minder.ts). */
  readonly minded = new Map<number, number>();
  readonly moths = new Moths();
  /** Waving back, and the like. */
  private readonly manners: Manners;
  private brains = new Map<number, Brain>();
  private ticks = 0;
  private last = -1;

  constructor(readonly game: Game, seed: number) {
    this.rng = makeRng(seed ^ 0x5bd1e995);
    this.manners = new Manners(seed);
    survey();
    this.findHaunts();
  }

  get now(): number {
    return this.game.world.time;
  }

  /** Every event of the match. Each bot works out for itself whether it could have noticed. */
  hear(e: GameEvent): void {
    for (const b of this.brains.values()) b.hear(e);
  }

  think(p: Player): Input {
    if (this.last !== this.now) {
      this.last = this.now;
      this.ticks++;
      this.planner.tick();
      if (this.ticks % 30 === 0) this.findGuest();
      if (this.ticks % 12 === 0) this.moths.step(this.game.world);
      // Trails take a while to work out, and are remembered. One at a time, before anybody needs them.
      const { nests } = this.game.world;
      const nest = this.ticks % 12 === 1 ? nests[Math.floor(this.ticks / 12) % nests.length] : undefined;
      if (nest && nest.went === undefined) clues(nest);
      for (const q of this.game.world.players) if (q.carry >= 0) this.bearers.set(q.carry, q.id);
    }
    if (p.status !== 'up') return this.lie(p);
    let brain = this.brains.get(p.id);
    if (!brain) {
      brain = p.role === 'killer' ? new KillerBrain(this, p) : new SurvivorBrain(this, p);
      this.brains.set(p.id, brain);
    }
    if ((this.ticks + p.id) % EVERY === 0 && p.limp <= 0) {
      brain.think();
      if (brain.fan && 'mind' in brain.fan) brain.fan.mind();
    }
    const input = this.manners.add(this.game.world, p, brain.body.drive());
    const since = this.minded.get(p.id);
    return since === undefined ? input : calm(this.game.world, p, since, input);
  }

  private lie(p: Player): Input {
    const input = idleInput(p.aim);
    this.brains.get(p.id)?.body.drive();
    if (p.seat && p.status === 'escaped') return lookOut(this, p, input);
    if (p.status === 'escaped' || p.limp > 0) return input;
    const go = (to: Vec2, stop: number) => {
      input.yaw = p.aim + clamp(angleBetween(p.aim, angleTo(p, to)), -0.05, 0.05);
      if (dist(p, to) < stop) return;
      input.mx = Math.sin(input.yaw);
      input.mz = Math.cos(input.yaw);
    };
    const { world, killer } = this.game;
    if (p.status === 'down') {
      // Crawl to a bandage, or else towards a friend.
      const bandage = world.items.find((i) => i.kind === 'bandage' && i.holder === ON_GROUND && i.lost <= 0 && dist(i, p) < 9 && clearLine(p, i));
      const friend = this.near(p, 14, (q) => q.role !== 'killer' && q.status === 'up');
      if (bandage) go(bandage, 1);
      else if (friend) go(friend, 1.5);
      input.tapUse = !!bandage && dist(p, bandage) < 1.8 && this.ticks % 20 === 0;
      return input;
    }
    // Ghosts keep an eye on whoever is in trouble, and get in the killer's face.
    const prey = killer && this.near(killer, 16, (q) => q.role !== 'killer' && q.status === 'up' && q.hiding < 0);
    // Something loose lies near him: from behind it, throw it at him.
    if (killer && (p.trick <= 1 || (p.trick > 4.5 && p.trick <= 5)) && !masked(killer) && killer.limp <= 0 && (!prey || dist(p, killer) > 6)) {
      const o = world.props.filter((q) => dist(q, killer) > 4 && dist(q, killer) < 11 && dist(q, p) < 40 && clearLine(q, killer)).sort((a, b) => dist(a, p) - dist(b, p))[0];
      if (o) {
        const d = dist(o, killer);
        const behind = { x: o.x + ((o.x - killer.x) / d) * 2, z: o.z + ((o.z - killer.z) / d) * 2 };
        // Once it is in the air they only aim.
        const up = Math.max(0, p.trick - 4.5);
        if (up <= 0 && dist(p, behind) > 1.5) go(behind, 1);
        else {
          // Their eyes are beside them, so they turn a little further left.
          const lead = (up || 0.45) + dist(p, killer) / 14;
          const at = { x: killer.x + killer.vx * lead + Math.cos(p.aim) * GHOST_EYE, z: killer.z + killer.vz * lead - Math.sin(p.aim) * GHOST_EYE };
          go(at, 99);
          // Not while he runs at them or away, and not with somebody else before him: it would land beside him.
          const d = dist(p, killer);
          const drifts = Math.abs(((killer.x - p.x) * killer.vx + (killer.z - p.z) * killer.vz) / d) * lead;
          input.feed = p.trick <= 0 && d > 5.2 && d < 14 && drifts < 1.5 && Math.abs(angleBetween(p.aim, angleTo(p, at))) < 0.08 && Math.abs(hurlFar(world, p) - d) < 0.1;
        }
        return input;
      }
    }
    if (killer && prey) {
      go(killer, 1.8);
      input.feed = p.trick <= 0 && dist(p, killer) < 4 && this.ticks % 30 === 0;
      return input;
    }
    // Or make a noise where a part lies, so the living look there.
    const part = world.items.find((i) => isPart(i) && i.holder === ON_GROUND && i.lost <= 0);
    if (part && p.role !== 'traitor' && Math.floor(world.time / 25 + p.id) % 2 === 0) {
      go(part, 1.5);
      input.feed = p.trick <= 0 && dist(p, part) < 2.5 && this.ticks % 40 === 0;
      return input;
    }
    const company = this.near(p, 400, (q) => q.role !== 'killer' && q.status === 'up' && !q.bot) ?? this.near(p, 400, (q) => q.role !== 'killer' && q.status === 'up');
    if (company) go(company, 5 + (p.id % 3) * 2);
    return input;
  }

  private lastSince = 0;
  private guest?: Player;
  /** Who plays for real and has not carried a part yet, when only one part is missing. For a few minutes. */
  saveLast(): Player | undefined {
    return this.guest;
  }

  private findGuest(): void {
    const { items, players } = this.game.world;
    const parts = items.filter(isPart);
    if (parts.filter((i) => i.holder !== IN_BOAT).length !== 1) {
      this.lastSince = this.now;
      this.guest = undefined;
      return;
    }
    const real = players.filter((q) => !q.bot && q.role === 'survivor');
    const idle = real.length && real.every((q) => !parts.some((i) => this.bearers.get(i.id) === q.id));
    this.guest = idle && this.now - this.lastSince < 75 ? real.find((q) => q.status === 'up') : undefined;
  }

  mind(id: number): Brain | undefined {
    return this.brains.get(id);
  }

  near(p: Vec2, far: number, ok: (q: Player) => boolean): Player | undefined {
    let best: Player | undefined;
    for (const q of this.game.world.players) {
      if (q === p) continue;
      const d = dist(p, q);
      // Distance first: `ok` may have to look along a whole line.
      if (d < far && ok(q)) {
        far = d;
        best = q;
      }
    }
    return best;
  }

  /** Could this person see that, with their own eyes? */
  sees(p: Player, q: Vec2 & { y?: number }, range: number, half = 0.95): boolean {
    const d = dist(p, q);
    if (d > range) return false;
    if (d > 1.6 && Math.abs(angleBetween(p.aim, angleTo(p, q))) > half) return false;
    return clearLine(p, q);
  }

  claimed(key: string, by: number): boolean {
    const c = this.claims.get(key);
    return !!c && c.by !== by && c.until > this.now && this.game.world.players[c.by].status === 'up';
  }

  claim(key: string, by: number, seconds: number): void {
    this.claims.set(key, { by, until: this.now + seconds });
  }

  range(from: number, to: number): number {
    return from + this.rng() * (to - from);
  }

  chance(p: number): boolean {
    return this.rng() < p;
  }

  /** An open spot near a point. */
  spot(at: Vec2, far: number, from = 0): Vec2 | undefined {
    for (let i = 0; i < 14; i++) {
      const a = this.rng() * Math.PI * 2;
      const d = from + Math.sqrt(this.rng()) * (far - from);
      const s = { x: at.x + Math.sin(a) * d, z: at.z + Math.cos(a) * d };
      if (open(s) && landHeight(s.x, s.z) > 0.2) return s;
    }
    return undefined;
  }

  private findHaunts(): void {
    const add = (name: string, at: Vec2, flat: number) => {
      const points: Vec2[] = [];
      // Every house is worth a look inside.
      for (const s of SPOTS) {
        if (dist(s, at) < flat + 6 && s.gaps.some((g) => g.y0 === 0)) {
          const inside = [s, ...[0, 1, 2, 3].map((i) => ({ x: s.x + Math.sin(i * 1.57) * 1.2, z: s.z + Math.cos(i * 1.57) * 1.2 }))].find(open);
          if (inside) points.push({ x: inside.x, z: inside.z });
        }
      }
      for (let i = 0; i < 40 && points.length < 9; i++) {
        const s = this.spot(at, flat * 0.95, 2);
        if (s && points.every((q) => dist(q, s) > 6)) points.push(s);
      }
      // And every upstairs a climb. Its height goes along, or they would look for it underneath.
      for (const s of SPOTS) if (s.loft && dist(s, at) < flat + 6) points.push(s.loft[0]);
      if (points.length) this.haunts.push({ name, x: at.x, z: at.z, points });
    };
    for (const p of PLACES) if (p !== DOCK) add(p.name, p, p === CAMP ? 9 : p.flat || 22);
    for (const s of SPOTS) if (s.gaps.length && this.haunts.every((h) => dist(h, s) > 24) && dist(s, DOCK) > 20) add('Camp', s, 8);
  }
}

export function turnTo(from: number, to: number, share: number): number {
  const diff = ((((to - from) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return from + diff * clamp(share, 0, 1);
}
