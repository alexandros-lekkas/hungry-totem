/**
 * The first night: a short match that teaches the game by playing it, alone or with a whole room.
 * Everything in it is the real game: a real island, the real rules, and bots with the legs of all the others.
 * This only decides what happens when, on the host. src/tutorial.ts draws the help on every screen.
 */
import { BOAT_REACH, GONE, IN_BOAT, MAX_PLAYERS, ON_GROUND, REACH, TICK, idleInput, isFood, isPart, type Game, type Input, type Item, type Player, type Seat } from './game';
import { BOAT, CAMP, HIDING_SPOTS, dist, floorAt, landHeight, pierPoint, sizeFor, type Vec2, gapTo, solidsAt } from './island';
import { Body, angleTo } from './botbody';
import { Pose, reach, runs } from './move';
import { carries } from './noise';
import { open } from './path';
import type { Bots } from './bots';

/** A flat, open way down to the pier, with nine places to hide beside it. */
export const NIGHT_MAP = 89;
export const NIGHT_SIZE = sizeFor(3);

export type Step = 'walk' | 'run' | 'lantern' | 'part' | 'boat' | 'hide' | 'friend' | 'lob' | 'heal' | 'engine' | 'thief' | 'gift' | 'end';
/** In a room it has to be short. Alone you also learn to take a blow. */
const TOGETHER: Step[] = ['walk', 'run', 'lantern', 'part', 'boat', 'hide', 'friend', 'lob', 'engine', 'thief', 'engine', 'gift', 'end'];
const ALONE: Step[] = TOGETHER.toSpliced(TOGETHER.indexOf('engine'), 0, 'heal');

/** How many steps there are, so that everybody can see how far along they are. */
export const stepsOf = (room: boolean): number => (room ? TOGETHER : ALONE).length;

/** What everybody is told. Nothing in it is about the match that follows. */
export interface Lesson {
  step: Step;
  /** Counts up with every step. */
  n: number;
  /** Where to go, or what or who it is about. */
  at?: Vec2 & { y: number };
  item?: number;
  who?: number;
  /** The lantern to pick up. */
  lamp?: Vec2 & { y: number };
  /** Who has done it already. */
  done: number[];
}

/** People first, then room for latecomers, then the friend, and the killer last. */
export function nightSeats(people: Seat[], room: boolean): Seat[] {
  const free = [0, 1, 2, 3, 4, 5, 6, 7].filter((l) => !people.some((p) => p.look % 8 === l));
  const spare = room ? Math.min(2, MAX_PLAYERS - people.length) : 0;
  const name = ['Gary', 'Linda', 'Kevin', 'Brenda', 'Todd', 'Susan', 'Craig', 'Pam', 'Bob'].find((n) => !people.some((p) => p.name === n))!;
  return [
    ...people.map((p): Seat => ({ ...p, wants: 'survivor' })),
    ...Array.from({ length: spare }, (_, i): Seat => ({ name: '', bot: true, look: free[i + 1] ?? i, wants: 'survivor' })),
    { name, bot: true, look: free[0] ?? 0, wants: 'traitor' },
    { name: '', bot: true, look: 0, wants: 'killer' },
  ];
}

type Spot = Vec2 & { y: number };

/** Seconds until the totem does it itself, so that nobody is ever stuck in a lesson: in a room, there once it had to, and alone. */
const PATIENCE = { room: 25, again: 15, alone: 60 };

export class FirstNight {
  over = false;
  private steps: Step[];
  private n = -1;
  private since = 0;
  /** When the first one had done it. */
  private first?: number;
  private done = new Set<number>();
  private sprinted = new Map<number, number>();
  private readonly friend: Player;
  private readonly hunter: Player;
  private legs = new Map<Player, Body>();
  private readonly part: Item;
  private bandage: Item;
  /** What the killer is up to. */
  private hunt: 'away' | 'lurk' | 'friend' | 'bait' | 'you' | 'leave' = 'away';
  /** When each last threw something at him. */
  private threw = new Map<number, number>();
  private huntFrom = 0;
  private heard = { x: 0, z: 0, until: 0 };
  private robbed = false;
  /** How long the engine has waited for the thief. */
  private late = 0;
  private patience: number;
  private struck = false;
  private spots: Record<'start' | 'first' | 'second' | 'lamp' | 'can' | 'shore' | 'lurk' | 'wood' | 'helm', Spot>;

  /** `room`: the short one, for friends. `end` is called once, when it is over or skipped. */
  constructor(private game: Game, private bots: Bots, readonly room: boolean, private end: (skipped: boolean) => void) {
    this.steps = room ? TOGETHER : ALONE;
    this.patience = room ? PATIENCE.room : PATIENCE.alone;
    const w = game.world;
    this.hunter = w.players.at(-1)!;
    this.friend = w.players.at(-2)!;
    for (const p of [this.friend, this.hunter]) this.legs.set(p, new Body(game, bots.planner, bots.rng, p, 1));
    this.spots = {
      start: clear(-41, 0), first: clear(-33, 4), second: clear(-16, -3), lamp: clear(-15, 0.5), can: clear(-4, 5), shore: clear(-3, -1.5),
      lurk: clear(-15, 7), wood: clear(-46, 10), helm: { ...pierPoint(20), y: 1.2 },
    };
    // Only what the lessons need lies about here.
    const parts = game.parts;
    this.part = parts.find((i) => i.kind === 'fuel can')!;
    this.bandage = w.items.find((i) => i.kind === 'bandage')!;
    w.nests = [];
    for (const i of w.items) {
      if (i.holder !== ON_GROUND) continue;
      if (isPart(i) && i !== this.part) this.put(i, IN_BOAT);
      else if (i === this.bandage || i.kind === 'musket' || i.kind === 'powder' || dist(i, BOAT) < 90) this.put(i, GONE);
    }
    this.part.stuck = 0;
    this.lay(this.part, this.spots.can);
    Object.assign(w, { phase: 'play', killerLook: 'fisherman' });
    this.crowd.forEach((p, i) => {
      Object.assign(p, { lantern: false, status: p.bot ? 'ghost' : 'up' });
      // Friends stand abreast, across the turn from where they look to the totem: nobody is between somebody and their camera, or before the totem.
      // More to the right the fallen log would hide it.
      const back = Math.floor(i / 4), k = [0.5, -0.5, 1.5, -1.5][i % 4];
      this.stand(p, this.room ? clear(-38 - 2.12 * k - 0.8 * back, -2 + 0.59 * k - 2.9 * back) : clear(-41, 0));
      // Not straight at it: looking round is the first lesson.
      p.yaw = p.aim = angleTo(p, this.spots.first) + 1.15;
    });
    this.stand(this.friend, clear(-37, 0));
    this.friend.yaw = this.friend.aim = angleTo(this.friend, this.spots.start);
    this.away();
    this.next();
    w.lesson = this.lesson();
  }

  // --- For the session that runs it --------------------------------------------------------------------------

  /** Keys of a person, before the rules use them. */
  press(p: Player, input: Input): void {
    if (p.status !== 'up' || p.limp > 0) return;
    const { step } = this;
    if (step === 'run' && input.sprint && p.speed > 5) this.sprinted.set(p.id, (this.sprinted.get(p.id) ?? 0) + TICK);
    if (step === 'lantern' && input.tapUse && !p.lantern && reach(p, this.spots.lamp) < REACH) {
      p.lantern = true;
      this.sound('pickup', p);
      // It is not also for a bush close by.
      input.tapUse = false;
    }
    if (step === 'lob' && input.feed && p.food > 0) this.threw.set(p.id, this.now);
    if (step === 'gift' && !this.done.has(p.id) && (input.feed || input.tapUse)) {
      this.done.add(p.id);
      // It is an answer, and not also for a bush close by.
      input.feed = input.tapUse = false;
    }
    if (step === 'thief' && input.act && this.friend.carry >= 0 && this.friend.limp <= 0 && dist(p, this.friend) < 2.5) {
      const d = dist(p, this.friend) || 1;
      const [x, z] = [(this.friend.x - p.x) / d, (this.friend.z - p.z) / d];
      if (Math.sin(p.aim) * x + Math.cos(p.aim) * z < 0.3) return;
      this.sound('punch', this.friend);
      this.friend.caught = true;
      this.game.topple(this.friend, 2.6, x * 5, 3.5, z * 5);
    }
  }

  /** What the friend and the killer do. Empty seats do nothing. */
  think(p: Player): Input {
    const body = this.legs.get(p);
    if (!body || p.status !== 'up') return idleInput(p.aim);
    const o = body.orders;
    o.look = undefined;
    o.use = false;
    o.stop = 0.8;
    if (p === this.friend) this.guide(body);
    else this.stalk(body);
    body.lost = false;
    return body.drive();
  }

  /** Once a tick, after the rules. */
  tick(): void {
    if (this.over) return;
    const { game } = this;
    const w = game.world;
    this.bots.planner.tick();
    w.hunger = 0;
    w.belly = 80;
    w.killerWait = this.hunt === 'away' ? 600 : 0;
    // Nobody leaves before it is time.
    if (!['engine', 'gift', 'end'].includes(this.step)) w.engine = w.sailing = 0;
    // Its own words would get in the way. The lessons bring theirs.
    game.events = game.events.filter((e) => e.type === 'sound' || e.type === 'hook');
    this.keepWhole();
    // The guide may not be picked up, and is always there before you.
    game.totem.hot = 0.5;
    if (this.step === 'end') {
      if (this.now - this.since > 3.4) this.finish(false);
    } else {
      const { n } = this;
      this.check();
      if (n === this.n && this.now - this.since > this.patience) this.moveOn();
    }
    w.lesson = this.lesson();
  }

  /** The place of somebody who is not here, for a latecomer. */
  freeSeat(kept: Set<number>): number {
    return this.crowd.find((p) => p.bot && !kept.has(p.id))?.id ?? -1;
  }

  skip(): void {
    this.finish(true);
  }

  // --- The lessons ---------------------------------------------------------------------------------------------

  get step(): Step {
    return this.steps[this.n];
  }
  private get now(): number {
    return this.game.world.time;
  }
  private get crowd(): Player[] {
    return this.game.world.players.slice(0, -2);
  }
  /** Everybody who is really here. */
  private get people(): Player[] {
    return this.crowd.filter((p) => !p.bot && p.status === 'up');
  }

  private finish(skipped: boolean): void {
    if (this.over) return;
    this.over = true;
    // Not in the middle of a tick: what comes next takes this match apart.
    setTimeout(() => this.end(skipped), 0);
  }

  private next(): void {
    this.n++;
    this.since = this.now;
    this.first = undefined;
    this.done.clear();
    const { spots, game, step } = this;
    // Whoever dawdled gets a light anyway.
    if (step === 'part') for (const p of this.people) p.lantern = true;
    const guide: Partial<Record<Step, Spot>> = { walk: spots.first, run: spots.second, part: clear(-6, 2.5), boat: spots.helm, hide: clear(-9, -5), engine: spots.helm, gift: spots.helm };
    if (guide[step]) this.lay(game.totem, guide[step]);
    if (step === 'hide') {
      // The part drops into the boat with a clang, and that is what he heard.
      this.sound('clang', BOAT);
      this.friend.hp = 1;
      this.arrive(spots.wood, 'lurk');
    }
    // Everybody has something to throw, and he stands where they look. Afterwards F means other things.
    for (const p of this.people) p.food = step === 'lob' ? 2 : 0;
    if (step === 'lob') {
      const p = this.people[0];
      if (p) this.arrive(around(p, 13, AHEAD, (at) => throwable(p, at)), 'bait');
      this.sound('pickup', p ?? spots.shore);
    }
    if (step === 'heal') this.struck = false;
    if (step === 'thief') this.robbed = true;
    if (step === 'end') this.sound('engine', BOAT);
  }

  /** Enough waiting: what this step is about gets done without them. */
  private moveOn(): void {
    const { part, friend, step, people } = this;
    const w = this.game.world;
    if (this.room) this.patience = PATIENCE.again;
    if (['part', 'boat', 'engine', 'thief'].includes(step)) {
      for (const p of w.players) if (p.carry === part.id) p.carry = -1;
      this.put(part, IN_BOAT);
    }
    if (step === 'hide' || step === 'friend' || step === 'lob' || step === 'heal') {
      if (friend.status !== 'up') Object.assign(friend, { status: 'up', hp: 3, bleed: 0 });
      if (step === 'heal') for (const p of people) p.hp = 3;
      this.away();
    }
    // The friend is already found out, or is not going to be.
    if (step === 'engine') Object.assign(w, this.robbed ? { engine: 1, sailing: 6 } : { engine: 0 });
    // However slow they are, everybody gets to see what a traitor does.
    if (step === 'engine' && !this.robbed) {
      this.stand(friend, { ...pierPoint(20.5, -0.6), y: 1.2 });
      this.put(part, friend.id);
      friend.carry = part.id;
    }
    this.next();
  }

  private check(): void {
    const { people, done, game, friend, part, step } = this;
    const w = game.world;
    const each = (ok: (p: Player) => boolean) => people.forEach((p) => ok(p) && done.add(p.id));
    let ready = false;
    if (step === 'walk') each((p) => dist(p, this.spots.first) < 3.6);
    else if (step === 'run') each((p) => (this.sprinted.get(p.id) ?? 0) > 0.8);
    else if (step === 'lantern') each((p) => p.lantern);
    else if (step === 'part') ready = part.holder >= 0 || part.holder === IN_BOAT;
    else if (step === 'boat') ready = part.holder === IN_BOAT;
    else if (step === 'hide') {
      each((p) => p.hiding >= 0);
      if (this.hunt === 'lurk' && this.enough() && this.now - this.since > 2) this.setHunt('friend');
      if (this.hunt === 'friend' && friend.status === 'down') this.setHunt('leave');
      ready = friend.status === 'down' && (this.hunt === 'away' || dist(this.hunter, friend) > 15);
    } else if (step === 'friend') ready = friend.status === 'up';
    else if (step === 'lob') {
      const hit = this.hunter.limp > 0 || this.hunter.stun > 0.2;
      each((p) => hit && this.now - (this.threw.get(p.id) ?? -9) < 2);
      for (const p of people) if (p.food < 1) p.food = 1;
      // Whoever misses a lot does not run out: the one that lies farthest away flies again.
      const food = w.items.filter((i) => isFood(i) && !i.fake);
      if (people[0] && !food.some((i) => i.holder === GONE)) {
        const lying = food.filter((i) => i.holder === ON_GROUND && i.hot <= 0).sort((a, b) => dist(b, people[0]) - dist(a, people[0]))[0];
        if (lying) this.put(lying, GONE);
      }
      ready = this.enough();
      if (ready) this.setHunt('leave');
    } else if (step === 'heal') ready = this.wounds(people[0]);
    else if (step === 'engine') ready = this.crank();
    else if (step === 'thief') ready = friend.carry < 0 && (friend.limp <= 0 || part.holder !== ON_GROUND);
    else if (step === 'gift') w.sailing = 6;
    if (step === 'end') return;
    if (['walk', 'run', 'lantern', 'gift'].includes(step)) ready = this.enough();
    if (ready) this.next();
    if (this.step === 'end') w.sailing = 2;
  }

  /** Alone there is no hurry at all. Friends wait a little for the slowest, not for ever. */
  private enough(): boolean {
    const all = this.people.length;
    const n = this.people.filter((p) => this.done.has(p.id)).length;
    if (!n) return false;
    this.first ??= this.now;
    // At the start some are still loading.
    return n === all || this.now - this.first > (this.step === 'walk' ? 10 : n * 2 >= all ? 4 : 9);
  }

  /** He comes back, once, and you find out what that costs. */
  private wounds(p: Player | undefined): boolean {
    if (!p) return false;
    if (!this.struck) {
      if (this.hunt === 'away' || (this.hunt === 'you' && this.now - this.huntFrom > 14 && dist(p, this.hunter) > 7)) this.arrive(around(p, this.hunt === 'away' ? 15 : 8), 'you');
      if (p.hp >= 3) return false;
      this.struck = true;
      this.setHunt('leave');
      return false;
    }
    if (p.limp <= 0 && this.bandage.holder === GONE && p.hp < 3) {
      const at = [3.5, 5, 7, 9].flatMap((far) => [0, 0.7, -0.7, 1.4, -1.4, 2.4, -2.4].map((a) => ({ x: p.x + Math.sin(p.aim + a) * far, z: p.z + Math.cos(p.aim + a) * far }))).find(safe);
      this.lay(this.bandage, at ? { ...at, y: ground(at) } : this.spots.shore);
    }
    return p.hp >= 3 && p.limp <= 0;
  }

  /** The engine catches faster than in a real match, and the friend you saved shows what he is. */
  private crank(): boolean {
    const { game, friend, part } = this;
    const w = game.world;
    if (game.boatReady() && w.sailing <= 0 && this.people.some((p) => p.hold > 0 && dist(p, BOAT) < BOAT_REACH)) w.engine = Math.min(1, w.engine + TICK / 6);
    if (this.robbed) {
      if (w.engine >= 1) w.sailing = 6;
      return w.engine >= 1;
    }
    w.engine = Math.min(w.engine, 0.55);
    if (w.engine >= 0.5 && friend.carry < 0) {
      this.late += TICK;
      if (dist(friend, BOAT) > BOAT_REACH - 0.1) {
        // Pushed aside, or held up on the way.
        if (this.late > 2.5) this.stand(friend, { ...pierPoint(20.5, -0.6), y: 1.2 });
        return false;
      }
      if (w.items.some((i) => isPart(i) && i.holder === friend.id)) return false;
      this.legs.get(friend)!.orders.press.push('feed');
    }
    return friend.carry >= 0 && w.items[friend.carry] === part;
  }

  // --- The friend ------------------------------------------------------------------------------------------------

  private guide(body: Body): void {
    const { friend, spots, step } = this;
    const o = body.orders;
    const near = this.people.toSorted((a, b) => dist(a, friend) - dist(b, friend))[0];
    if (!near) return body.halt();
    const go = (to: Vec2, stop: number, run = false) => Object.assign(o, { to, stop, run: run || dist(friend, to) > 9 });
    // Beside it: in front of it he hides it from the friends behind him.
    if (step === 'walk') this.room ? go(clear(-30.3, 3.2), 0.6) : go(spots.first, 2.4);
    else if (step === 'run' || step === 'lantern') go(spots.second, 2.2, true);
    else if (step === 'part') go(this.part, 2.6);
    else if (step === 'boat') go(pierPoint(14, 0.8), 1);
    else if (step === 'hide') go(spots.shore, 0.8);
    else if (step === 'friend' || step === 'lob' || step === 'heal') go(near, 3);
    else if (step === 'engine') {
      if (this.robbed) go(spots.wood, 2, true);
      else go(pierPoint(22, 0.5), 0.5, true);
    } else if (step === 'thief') {
      go(spots.shore, 1, true);
      // Far enough. Now he gloats.
      if (dist(friend, spots.shore) < 1.6 && Math.floor(this.now) !== Math.floor(this.now - TICK)) o.press.push('jump');
    } else if (this.robbed) go(spots.wood, 2, true);
    if (body.arrived()) o.look = angleTo(friend, near);
  }

  // --- The killer --------------------------------------------------------------------------------------------------

  private setHunt(hunt: FirstNight['hunt']): void {
    this.hunt = hunt;
    this.huntFrom = this.now;
  }

  private arrive(at: Spot, hunt: FirstNight['hunt']): void {
    this.stand(this.hunter, at);
    this.hunter.aim = this.hunter.yaw = angleTo(at, this.spots.shore);
    this.setHunt(hunt);
  }

  private away(): void {
    this.stand(this.hunter, { ...CAMP, y: ground(CAMP) });
    this.setHunt('away');
  }

  private stalk(body: Body): void {
    const { hunter, hunt, friend } = this;
    const o = body.orders;
    if (hunt === 'away') return body.halt();
    if (hunt === 'leave') {
      Object.assign(o, { to: this.spots.wood, stop: 1.5, run: true });
      if (body.arrived() || this.now - this.huntFrom > 9) this.away();
      return;
    }
    if (hunt === 'lurk') {
      Object.assign(o, { to: this.spots.lurk, stop: 1, run: false });
      if (body.arrived()) o.look = angleTo(hunter, this.spots.shore) + Math.sin(this.now * 0.9) * 0.7;
      // His head goes round to whoever is loud: first to the boat, then to anybody who runs.
      const loud = this.people.find((p) => p.hiding < 0 && runs(p) && dist(p, hunter) < carries(this.game.world, p));
      if (loud) this.heard = { x: loud.x, z: loud.z, until: this.now + 1.2 };
      else if (this.now - this.huntFrom < 0.1) this.heard = { x: BOAT.x, z: BOAT.z, until: this.now + 1.8 };
      if (this.now < this.heard.until) Object.assign(o, { look: angleTo(hunter, this.heard), stop: 99 });
      return;
    }
    const prey = hunt === 'friend' ? friend : this.people[0];
    if (!prey) return;
    // He comes closer, step by step, and gives them all the time they need.
    if (hunt === 'bait') return void Object.assign(o, { to: prey, stop: 6, run: false, look: angleTo(hunter, prey) });
    Object.assign(o, { to: prey, stop: 1.3, run: true, look: dist(prey, hunter) < 6 ? angleTo(hunter, prey) : undefined });
    if (hunter.cooldown > 0 || hunter.windup > 0 || this.now - this.huntFrom < 0.5) return;
    if (prey.hiding >= 0) {
      if (reach(hunter, HIDING_SPOTS[prey.hiding]) < 1.8) o.press.push('tapUse');
    } else if (dist(prey, hunter) < 2.3 && prey.limp <= 0) o.press.push('act');
  }

  // --- Nothing may go wrong ------------------------------------------------------------------------------------------

  private keepWhole(): void {
    const { crowd, part, friend, hunter } = this;
    const lamps = this.n > this.steps.indexOf('lantern');
    for (const p of crowd) {
      if (p.bot && p.status !== 'ghost') {
        // They left, or their connection did.
        if (p.carry === part.id) this.lay(part, safe(p) ? { x: p.x, z: p.z, y: ground(p) } : this.spots.can);
        if (p.hiding >= 0) p.hiding = -1;
        Object.assign(p, { status: 'ghost', carry: -1, hold: 0 });
      } else if (!p.bot && p.status !== 'up') {
        const host = this.people[0];
        const back = p.status === 'ghost' && host;
        Object.assign(p, { status: 'up', hp: 3, bleed: 0, safe: 3, hold: 0, lantern: p.lantern || lamps });
        if (back) this.stand(p, host.hiding < 0 ? { x: host.x, y: host.y, z: host.z } : this.spots.shore);
      }
    }
    if (friend.status === 'down') friend.bleed = 30;
    if (hunter.status !== 'up') hunter.status = 'up';
    // Dropped in the sea, or somewhere silly.
    if (part.holder === ON_GROUND && (part.lost > 0 || part.y < 0.1 || dist(part, BOAT) > 75)) this.lay(part, this.spots.can);
  }

  private lesson(): Lesson {
    const { step, spots, part, friend } = this;
    const at = step === 'walk' ? spots.first : step === 'run' ? spots.second : step === 'lantern' ? spots.lamp : undefined;
    const item = step === 'part' ? part.id : step === 'heal' && this.bandage.holder === ON_GROUND ? this.bandage.id : undefined;
    const who = step === 'friend' || step === 'thief' ? friend.id : undefined;
    return { step, n: this.n, done: [...this.done], ...(at && { at }), ...(['walk', 'run', 'lantern'].includes(step) && { lamp: spots.lamp }), ...(item !== undefined && { item }), ...(who !== undefined && { who }) };
  }

  // --- Hands ---------------------------------------------------------------------------------------------------------

  private stand(p: Player, at: Spot): void {
    // On their feet too: a dive ends only by landing, and whoever stands on the ground never lands.
    Object.assign(p, { x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, hiding: -1, grounded: true, pose: Pose.stand, poseTime: 0 });
  }

  private put(item: Item, holder: number): void {
    this.game.physics.takeItem(item.id);
    Object.assign(item, { holder, hot: 0, lost: 0 });
  }

  private lay(item: Item, at: Spot): void {
    Object.assign(item, { holder: ON_GROUND, hot: 0, lost: 0, x: at.x, y: at.y + 0.1, z: at.z });
    this.game.physics.placeItem(item.id, item.x, item.y, item.z);
  }

  private sound(name: 'pickup' | 'punch' | 'engine' | 'clang', at: Vec2): void {
    this.game.events.push({ type: 'sound', name, x: at.x, z: at.z });
  }
}

const ground = (p: Vec2) => floorAt(p.x, p.z, landHeight(p.x, p.z) + 0.5, 0.3).y;
/** Open, dry, and not so close to a hiding place that E could mean two things. */
const safe = (p: Vec2) => open(p) && landHeight(p.x, p.z) > 0.35 && HIDING_SPOTS.every((h) => dist(h, p) > 2.6);

/** Clear ground near a point, measured from the foot of the pier: `out` to sea, `side` across. */
function clear(out: number, side: number): Spot {
  const at = pierPoint(out, side);
  for (let r = 0; r < 14; r += 0.6) {
    for (let k = 0; k < 12; k++) {
      const p = { x: at.x + Math.sin(k * 0.524) * r, z: at.z + Math.cos(k * 0.524) * r };
      if (safe(p)) return { ...p, y: ground(p) };
      if (!r) break;
    }
  }
  return { ...at, y: ground(at) };
}

const BEHIND = [Math.PI, 2.6, -2.6, 2, -2, 1.4, -1.4, 0];
const AHEAD = [0, 0.4, -0.4, 0.8, -0.8, 1.4, -1.4, 2.2, -2.2, Math.PI];
/** Nothing on the way that would stop a coconut, not even a post. */
function throwable(p: Player, at: Vec2): boolean {
  const far = dist(p, at);
  for (let d = 0.6; d < far - 0.6; d += 0.15) {
    const x = p.x + ((at.x - p.x) * d) / far;
    const z = p.z + ((at.z - p.z) * d) / far;
    if (solidsAt(x, z).some((o) => o.y0 < p.y + 1.9 && o.y1 > p.y + 0.4 && gapTo(o, x, z) < 0.35)) return false;
  }
  return true;
}

/** Clear ground near somebody, where a killer can come from: behind their back, or in front of them. */
function around(p: Player, far: number, turns = BEHIND, fine?: (at: Vec2) => boolean): Spot {
  for (const d of [far, far + 4, far - 3, far + 8]) {
    for (const a of turns) {
      const at = { x: p.x + Math.sin(p.aim + a) * d, z: p.z + Math.cos(p.aim + a) * d };
      if (safe(at) && (!fine || fine(at))) return { ...at, y: ground(at) };
    }
  }
  return fine ? around(p, far, turns) : clear(-16, 4);
}
