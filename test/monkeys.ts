/**
 * People who know where everything is and do odd things there. Random keys stay where they are; these walk to a boat, a keg, a
 * locked house or a friend, begin what one does there, and then change their minds in the middle. They leave and come back, and
 * the match is saved and goes on in a copy, at any moment. test/truths.ts says what may never happen.
 */
import { isAsked } from '../src/sim/deal';
import { Bots } from '../src/sim/bots';
import { Body, angleTo } from '../src/sim/botbody';
import { BOAT_REACH, Game, IN_BOAT, ON_GROUND, TICK, idleInput, isFood, isJammed, isLocked, isPart, type GameEvent, type Input, type Item, type Player } from '../src/sim/game';
import { BOAT, CAMP, HIDING_SPOTS, LOCKS, PLACES, SOLIDS, buildIsland, dist, floorHeight, inlandAt, isBlocked, landHeight, makeRng, pushOut, setMovable, sizeFor, withLock, type Vec2 } from '../src/sim/island';
import { posing } from '../src/sim/gimmick';
import { gunOf } from '../src/sim/musket';
import { PERSON, Pose, heightOf, movePlayer, radiusOf } from '../src/sim/move';
import { Physics } from '../src/sim/physics';
import { guessGame, loadGame, saveGame, type Saved } from '../src/sim/save';
import { looseSolids, type TwistName } from '../src/sim/twists';
import { spotOf } from '../src/sim/twists/rowboat';
import { BOARD, BOARDS, COVERS, DRUMS, PROJECTOR, SHELF, fromHouse, inCage, plateX } from '../src/sim/vaulthouse';
import { boardsAt, coverAt, drumAt, gateAt, plateAt, projectorAt, shut } from '../src/sim/vaults';
import { Truths } from './truths';

type Keys = Partial<Input>;
type Doing = Generator<Keys, void, void>;
export interface Night { seed: number; players: number; seconds: number; twist?: TwistName; kegs?: boolean; /** Parts already on the boat. */ fitted?: number; /** The computer plays it to its end. */ out?: boolean; friends?: boolean }
type Inside = { rng: () => number; turns: () => number; story: { rng: () => number } };

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const world = (g: Game) => JSON.stringify(g.world);

export class Monkeys {
  game: Game;
  bots: Bots;
  readonly truths: Truths;
  /** What they got to, and for how many ticks. */
  readonly reached = new Map<string, number>();
  private rng: () => number;
  private bodies: Body[] = [];
  private doing: (Doing | undefined)[] = [];
  private fidget: { keys: Keys; until: number }[] = [];
  private what: string[] = [];
  /** What they all run after for a while. */
  private fad = '';
  private fadUntil = -1;
  private spot: { x: number; z: number; since: number }[] = [];
  /** The keys of this tick, and those of guests that are still on their way. */
  private now: Input[][] = [];
  private post: { keys: Input[]; until: number }[] = [];
  private twinning = false;
  /** The Junkman: how often he lay down as a part, for how many ticks he has lain there now, and how often that was saved. */
  private lay = { times: 0, ticks: 0, saved: 0 };

  constructor(readonly night: Night) {
    const { seed, players: n, twist, kegs, fitted = 0 } = night;
    this.rng = makeRng(seed * 7919 + 17);
    // Loading looks at the island again, so a match before this one may have left nothing on it.
    // One island in eight has no house with a riddle.
    const map = seed % 8 ? withLock(1000 + seed, seed % 2 ? 'slides' : 'wheels') : 1000 + seed;
    fresh(map);
    const seats = Array.from({ length: n }, (_, i) => ({ name: `P${i}`, bot: !!night.friends && i > 1, look: i, wants: i === 0 ? 'killer' as const : 'survivor' as const }));
    this.game = new Game(seats, seed, map, makeRng(seed + 5), undefined, twist);
    if (kegs) this.game.powder.lay();
    Object.assign(this.game.world, { killerLook: (['fisherman', 'clown', 'hermit', 'junkman'] as const)[Math.floor(seed / 2) % 4] });
    for (const p of this.game.world.players) p.here = true;
    this.game.parts.slice(0, fitted).forEach((i) => {
      this.game.physics.takeItem(i.id);
      Object.assign(i, { holder: IN_BOAT, stuck: 0, x: BOAT.x, z: BOAT.z });
    });
    this.truths = new Truths(`night ${seed}`);
    this.bots = new Bots(this.game, seed);
    this.wake();
  }

  /** The same people with another match in hand. */
  private wake(): void {
    this.bots = new Bots(this.game, this.night.seed);
    this.bodies = this.game.world.players.map((p) => new Body(this.game, this.bots.planner, this.rng, p, 1.3));
    this.doing = [];
    this.fidget = this.game.world.players.map(() => ({ keys: {}, until: 0 }));
  }

  /** Plays it. What was broken is in `truths` afterwards. */
  play(): this {
    const { night, rng } = this;
    let over = 0;
    while (over < 7 * 60 && (this.game.world.time < night.seconds || over > 0)) {
      const w = this.game.world;
      if (w.phase === 'over') over++;
      if (rng() < 1 / 2400 || this.begins()) this.twin();
      if (night.seed % 4 === 1 && rng() < 1 / 9000 && w.phase === 'play') this.guess();
      // Whoever is away comes back sooner than the next one leaves.
      const gone = night.friends ? [] : w.players.filter((p) => p.bot);
      if (rng() < 1 / 1800 || (gone.length && rng() < 1 / 400)) {
        const p = gone[0] && rng() < 0.8 ? gone[0] : w.players[Math.floor(rng() * w.players.length)];
        // Away, or back again: the computer has the body meanwhile (session.ts).
        if (p.bot) (p.bot = false, this.bots.minded.delete(p.id));
        else (this.game.leave(p.id), this.bots.minded.set(p.id, w.time));
        this.doing[p.id] = undefined;
      }
      this.tick();
      // He has lain there for a second: most of what he remembers matters now.
      if (this.lay.ticks === 60 && this.lay.saved < 6) {
        this.lay.saved++;
        this.twin();
        this.mark('saved as a part');
      }
    }
    if (night.out && this.game.world.phase !== 'over') this.home();
    this.game.physics.free();
    return this;
  }

  /** Just after something has begun is when most is remembered, and most can be forgotten. */
  private begins(): boolean {
    const { world: w } = this.game;
    const now = w.players.flatMap((p) => [p.hiding >= 0, p.grip >= 0, p.heldBy >= 0, p.carry >= 0, p.limp > 0, p.fuse > 0, p.snared > 0, p.under > 0, p.windup > 0, p.hold > 0.3, p.deal === 1, p.ram > 0.5, p.status === 'down', p.status === 'ghost'])
      .concat((w.kegs ?? []).map((k) => k.lit > 0), (w.vaults ?? []).flatMap((v) => [v.open, v.bent > 0, v.boards < 1, v.helps]), w.engine > 0, w.sailing > 0, w.bloodMoon);
    const some = now.some((on, i) => on && !this.was[i]);
    this.was = now;
    if (some && this.rng() < 0.1) this.soon = 1 + Math.floor(this.rng() * this.rng() * 90);
    return this.soon > 0 && --this.soon === 0;
  }
  private was: boolean[] = [];
  private soon = 0;

  /** Everybody leaves for good. However odd it is by now, the computer has to bring it to an end. */
  private home(): void {
    const w = this.game.world;
    const from = w.time;
    for (const p of w.players) p.bot = true;
    this.bots.minded.clear();
    while (w.phase !== 'over' && w.time < from + 1500) this.tick();
    if (w.phase !== 'over') this.truths.say(`the computer never ends it: ${this.game.parts.filter((i) => i.holder === IN_BOAT).length} of ${this.game.parts.length} parts`, this.game);
    this.mark(`home after ${Math.ceil((w.time - from) / 300) * 5} min`);
  }

  /** The Junkman lies down as soon as he may, and there he stays for half a second, three or seven. By chance alone he hardly ever would. */
  private lieDown(p: Player, input: Input): void {
    const w = this.game.world;
    if (w.killerLook !== 'junkman' || w.phase !== 'play') return;
    if (!posing(p)) input.feed ||= p.trick <= 0 && Math.round(w.time / TICK) % 40 === 0;
    else if (this.lay.ticks < [30, 200, 420][this.lay.times % 3]) Object.assign(input, { mx: 0, mz: 0, jump: false, act: false, feed: false, use: false, tapUse: false, grab: false, drop: false });
  }

  private mark(k: string): void { this.reached.set(k, (this.reached.get(k) ?? 0) + 1); }

  private tick(): GameEvent[] {
    const { game } = this;
    this.now = game.world.players.map((p) => {
      const { aim } = p;
      const input = { ...(p.bot ? this.bots.think(p) : this.keys(p)) };
      if (p.role === 'killer' && !p.bot) this.lieDown(p, input);
      // Only keys turn a head, and these may still be on their way.
      p.aim = aim;
      // One in three plays from afar on a bad line: nothing for a moment, and then all of it at once.
      const post = (this.post[p.id] ??= { keys: [], until: 0 });
      post.keys.push(input);
      if (p.id % 3 === 2 && !p.bot && this.night.seed % 2 && game.world.time >= post.until && this.rng() < 0.01) post.until = game.world.time + this.rng() * 0.25;
      if (game.world.time < post.until) return [];
      return post.keys.splice(0);
    });
    for (const p of game.world.players) for (const input of this.now[p.id]) game.drive(p, input);
    game.step();
    const events = game.events.splice(0);
    for (const e of events) this.bots.hear(e);
    this.truths.check(game);
    this.look(events);
    if (!game.world.players.some(posing)) this.lay.ticks = 0;
    else if (!this.lay.ticks++) this.lay.times++;
    return events;
  }

  // --- A saved match is the same match ------------------------------------------------------------------------

  /** Some moments are played twice: here, and by a copy saved before them. Then the copy goes on. */
  private twin(): void {
    const { game, rng } = this;
    const saved = copy(saveGame(game));
    const { props, items, players } = game.world;
    game.physics.free();
    const physics = new Physics(props, items, players);
    physics.put(props, items, (saved as Saved).bodies);
    (game as { physics: Physics }).physics = physics;
    setMovable(looseSolids(game.world));
    const dice = Math.floor(rng() * 1e9);
    const same = (g: Game) => { const i = g as unknown as Inside; [i.rng, i.turns, i.story.rng] = [makeRng(dice), makeRng(dice + 1), makeRng(dice + 2)]; };
    same(game);
    const [was, keys, heard]: [string, Input[][][], [string, string][]] = [world(game), [], []];
    this.twinning = true;
    for (let i = 0; i < 100; i++) {
      const events = this.tick();
      keys.push(copy(this.now));
      heard.push([world(game), JSON.stringify(events)]);
    }
    this.twinning = false;
    const mine = tell(game);
    // As in a browser that has only just built the island.
    fresh(game.world.map);
    const back = loadGame(saved);
    if (world(back) !== was) this.truths.say(`a loaded match is another: ${apart(JSON.parse(was), copy(back.world))}`, game);
    same(back);
    for (let i = 0; i < keys.length; i++) {
      for (const p of back.world.players) for (const input of keys[i][p.id]) back.drive(p, input);
      back.step();
      const [then, said] = [world(back), JSON.stringify(back.events.splice(0))];
      if (then === heard[i][0] && said === heard[i][1]) continue;
      this.truths.say(`a loaded match goes on differently: ${apart(JSON.parse(heard[i][0]), JSON.parse(then)) || apart(JSON.parse(heard[i][1]), JSON.parse(said))}`, game);
      break;
    }
    const other = apart(mine, tell(back));
    if (other) this.truths.say(`a loaded match remembers differently: ${other}`, game);
    this.mark('saved and loaded');
    game.physics.free();
    this.game = back;
    this.wake();
  }

  /** The host is gone, and nothing was saved: a friend goes on with what they had seen (save.ts). */
  private guess(): void {
    const { game } = this;
    const seen = copy(game.world);
    for (const i of seen.items) i.fake = false;
    for (const p of seen.players) if (p.role === 'traitor' && !p.caught) Object.assign(p, { role: 'survivor', deal: 0, dealTime: 0, grace: 0 });
    fresh(seen.map);
    const back = guessGame(seen, makeRng(this.night.seed));
    game.physics.free();
    this.game = back;
    this.truths.another();
    this.wake();
    this.mark('guessed');
  }

  // --- The keys of one person ----------------------------------------------------------------------------------

  private keys(p: Player): Input {
    const { rng, game } = this;
    const w = game.world;
    const body = this.bodies[p.id];
    const f = this.fidget[p.id];
    const kind = `${p.status}${p.role}${p.hiding >= 0}`;
    if (this.what[p.id] !== kind || !this.doing[p.id]) {
      this.what[p.id] = kind;
      this.doing[p.id] = this.think(p, body);
    }
    const next = this.doing[p.id]!.next();
    if (next.done) this.doing[p.id] = undefined;
    const input = { ...idleInput(p.aim), ...(next.value ?? {}) };
    // An answer for the totem, one way or the other, or none.
    if (isAsked(p.deal) && rng() < 0.004) Object.assign(input, rng() < 0.6 ? { feed: true } : { tapUse: true, use: true });
    // Now and then the hands do something else.
    if (w.time > f.until && rng() < 0.012) {
      const k: (keyof Input)[] = ['jump', 'act', 'feed', 'drop', 'grab', 'use', 'sprint', 'tapUse', 'lantern'];
      f.keys = Object.fromEntries(k.filter(() => rng() < 0.22).map((n) => [n, true]));
      if (rng() < 0.4) Object.assign(f.keys, { mx: rng() * 2 - 1, mz: rng() * 2 - 1 });
      if (rng() < 0.2) f.keys.yaw = rng() * 6.28;
      if (rng() < 0.1) f.keys.emote = 1 + Math.floor(rng() * 9);
      f.until = w.time + rng() * rng() * 2.5;
    }
    if (w.time <= f.until) {
      Object.assign(input, f.keys);
      // Pressed, and pressed again.
      for (const n of ['act', 'feed', 'drop', 'lantern', 'tapUse'] as const) if (f.keys[n]) input[n] = rng() < 0.08;
      if (f.keys.jump) input.jump = Math.floor(w.time * 5) % 2 === 0;
    }
    if (p.snared > 0 && rng() < 0.4) input.jump = Math.floor(w.time * 6) % 2 === 0;
    if (p.limp > 0 && p.role === 'killer') input.jump = Math.floor(w.time * 6) % 2 === 0;
    this.stuck(p, input);
    return input;
  }

  /** Pressing on towards somewhere, with nothing holding them, for many seconds, and never a step further. */
  private stuck(p: Player, input: Input): void {
    const s = (this.spot[p.id] ??= { x: p.x, z: p.z, since: 0 });
    const tries = (input.mx || input.mz) && p.status === 'up' && p.limp <= 0 && p.stun <= 0 && p.heldBy < 0 && p.grip < 0 && p.hiding < 0 && !this.game.frozen(p);
    if (!tries) return;
    if (Math.hypot(p.x - s.x, p.z - s.z) > 1.2) return void Object.assign(s, { x: p.x, z: p.z, since: 0 });
    s.since += TICK;
    if (s.since > 20 && s.since - TICK <= 20 && !this.canLeave(p)) this.truths.say(`${p.role === 'killer' ? 'killer' : 'crew'}: walks for 20 s and does not get away`, this.game);
  }

  /** Whoever presses into a corner stays there, and that is their own doing. Is there any way at all to walk off? */
  private canLeave(p: Player): boolean {
    return Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8).some((yaw) => {
      const o = copy(p);
      for (let t = 0; t < 3; t += TICK) movePlayer(o, { ...idleInput(yaw), mx: Math.sin(yaw), mz: Math.cos(yaw) }, TICK, false, false);
      return Math.hypot(o.x - p.x, o.z - p.z) > 1.2;
    });
  }

  private pick<T>(list: readonly T[]): T | undefined { return list[Math.floor(this.rng() * list.length)]; }

  private think(p: Player, body: Body): Doing {
    if (p.status === 'escaped') return this.wait(1);
    if (p.status === 'ghost') return this.haunt(p, body);
    if (p.status === 'down') return this.crawl(p);
    if (p.hiding >= 0) return this.hidden();
    const { rng, game } = this;
    const w = game.world;
    if (w.time > this.fadUntil) {
      this.fadUntil = w.time + 15 + rng() * 25;
      this.fad = this.pick(['part', 'boat', 'boat', 'keg', 'gun', 'friend', 'house', 'house', 'row', 'row', 'cake', 'food', 'totem', 'crate', 'boar', 'camp'])!;
    }
    const kind = rng() < 0.45 ? this.fad : this.pick(p.role === 'killer'
      ? ['chase', 'chase', 'chase', 'chase', 'trick', 'trick', 'search', 'totem', 'crate', 'keg', 'house', 'row', 'swim', 'boat']
      : ['part', 'part', 'part', 'boat', 'boat', 'keg', 'keg', 'gun', 'gun', 'friend', 'friend', 'friend', 'house', 'row', 'cake', 'food', 'totem', 'crate', 'boar', 'hide', 'hide', 'swim', 'climb', 'snare', 'tell'])!;
    return this.errand(kind, p, body);
  }

  private errand(kind: string, p: Player, body: Body): Doing {
    this.mark(`goes for: ${kind}`);
    const all: Record<string, () => Doing> = {
      part: () => this.part(p, body), boat: () => this.boat(p, body), keg: () => this.keg(p, body, true), crate: () => this.keg(p, body, false), gun: () => this.gun(p, body),
      friend: () => this.friend(p, body), house: () => this.house(p, body), row: () => this.row(p, body), cake: () => this.cake(p, body), food: () => this.food(p, body),
      totem: () => this.totem(p, body), boar: () => this.boar(p, body), camp: () => this.go(p, body, CAMP, 2 + this.rng() * 5), hide: () => this.hide(p, body), swim: () => this.swim(p, body),
      climb: () => this.climb(p, body), snare: () => this.snare(p, body), tell: () => this.tell(p, body), chase: () => this.chase(p, body), trick: () => this.trick(p, body), search: () => this.search(p, body),
    };
    return all[kind]();
  }

  /** With full hands on to something else, without letting go. Two things at once is where rules meet that never met before. */
  private *also(p: Player, body: Body, keys: Keys, most = 9): Doing {
    const kind = this.pick(['boat', 'house', 'row', 'cake', 'hide', 'hide', 'swim', 'climb', 'friend', 'food', 'totem', 'snare', 'part', 'gun', 'boar', 'tell'])!;
    const until = this.game.world.time + most + (kind === 'swim' ? this.rng() * 30 : 0);
    this.mark('two things at once');
    for (const k of this.errand(kind, p, body)) {
      if (this.game.world.time > until) return;
      yield { ...(k ?? {}), ...keys };
    }
  }

  // --- Small things ----------------------------------------------------------------------------------------------

  private *wait(sec: number, keys: Keys = {}): Doing { for (let t = 0; t < sec; t += TICK) yield keys; }
  /** E held down, as a hand does it: the first tick is also a tap. */
  private *hold(p: Player, at: Vec2 | undefined, sec: number, keys: Keys = {}): Doing {
    for (let t = 0; t < sec; t += TICK) yield { ...keys, use: true, tapUse: t === 0, yaw: at ? angleTo(p, at) : p.aim };
    yield {};
  }
  private *tap(p: Player, at: Vec2 | undefined, keys: Keys): Doing {
    const yaw = at ? angleTo(p, at) : p.aim;
    for (let i = 0; i < 6; i++) yield { yaw };
    yield { yaw, ...keys };
    for (let i = 0; i < 6; i++) yield { yaw };
  }

  /** Walks there. From far off they are often there already: nobody watches them walk, and anybody could have. */
  private *go(p: Player, body: Body, to: Vec2 & { y?: number } | (() => Vec2 & { y?: number } | undefined), stop = 1, run = this.rng() < 0.75, most = 6, keys: Keys = {}): Doing {
    const aim = typeof to === 'function' ? to : () => to;
    const first = aim();
    if (!first) return;
    if (dist(p, first) > 7 && this.rng() < 0.93) this.hop(p, first, 2.5 + this.rng() * 3.5);
    for (let t = 0; t < most; t += TICK) {
      const now = aim();
      if (!now) return;
      Object.assign(body.orders, { to: { x: now.x, z: now.z, y: now.y, swim: true }, stop, run, look: undefined });
      if (dist(p, now) < stop + 0.1 && Math.abs((now.y ?? p.y) - p.y) < 2.5) { this.mark('got there'); break; }
      if (t + TICK >= most) this.mark('gave up');
      if (body.lost && dist(p, now) < 6) break;
      body.lost = false;
      yield { ...body.drive(), ...keys };
    }
    body.halt();
  }

  private hop(p: Player, to: Vec2, far: number): void {
    // Only keys are played again by a copy.
    if (this.twinning || p.status !== 'up' || p.limp > 0 || p.stun > 0 || p.hiding >= 0 || p.heldBy >= 0 || p.grip >= 0 || p.under > 0 || this.game.world.phase !== 'play' || this.game.frozen(p)) return;
    for (let i = 0; i < 40; i++) {
      const a = this.rng() * 6.28;
      const [x, z] = [to.x + Math.sin(a) * far, to.z + Math.cos(a) * far];
      if (isBlocked(x, z) || landHeight(x, z) < 0.3 || LOCKS.some((l) => inCage(l, { x, z }))) continue;
      const y = floorHeight(x, z, landHeight(x, z) + 0.5, 0.3);
      if (pushOut({ x, y, z }, radiusOf(p) + 0.1, heightOf(p))) continue;
      Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, grounded: true, pose: Pose.stand, poseTime: 0 });
      this.spot[p.id] = { x, z, since: 0 };
      return;
    }
  }

  private others(p: Player, ok: (q: Player) => boolean): Player | undefined {
    return this.game.world.players.filter((q) => q !== p && ok(q)).sort((a, b) => dist(a, p) - dist(b, p))[0];
  }
  private things(ok: (i: Item) => boolean, p?: Player): Item | undefined {
    const list = this.game.world.items.filter((i) => i.holder === ON_GROUND && i.lost <= 0 && ok(i));
    return p && this.rng() < 0.7 ? list.sort((a, b) => dist(a, p) - dist(b, p))[0] : this.pick(list);
  }
  /** Somewhere to bring a thing: where it is wanted, or where nobody thought of. */
  private odd(p: Player): Vec2 {
    const { rng, game } = this;
    const l = LOCKS[0];
    const list: (Vec2 | undefined)[] = [CAMP, BOAT, BOAT, game.totem, this.pick(HIDING_SPOTS), this.others(p, (q) => q.role === 'killer'), this.others(p, (q) => q.status !== 'ghost'), this.pick(PLACES),
      l && fromHouse(l.cage, SHELF.x, SHELF.z + 0.9), l && gateAt(l), l && gateAt(l), this.shore(p), this.pick(game.world.props)];
    const at = list[Math.floor(rng() * list.length)] ?? CAMP;
    return { x: at.x, z: at.z };
  }
  private shore(p: Vec2): Vec2 {
    for (let r = 4; r < 90; r += 4) for (let a = 0; a < 6.28; a += 0.5) {
      const o = { x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r };
      if (landHeight(o.x, o.z) < -1.3) return o;
    }
    return p;
  }

  // --- What one does here ------------------------------------------------------------------------------------------

  private *part(p: Player, body: Body): Doing {
    const { rng } = this;
    if (p.carry < 0) {
      const part = this.things((i) => isPart(i), p);
      if (!part) return yield* this.boat(p, body);
      yield* this.go(p, body, () => (part.holder === ON_GROUND ? part : undefined), 1.1);
      if (isLocked(part)) for (let n = 0, most = rng() * 45; n < most && isLocked(part) && dist(p, part) < 2; n++) (yield { act: true, yaw: angleTo(p, part) }, yield* this.wait(0.38, { yaw: angleTo(p, part) }));
      else if (isJammed(part)) yield* this.hold(p, part, 3 + rng() * 10);
      else yield* this.tap(p, part, { tapUse: true, use: true });
    }
    if (p.carry < 0) return;
    if (rng() < 0.35) return yield* this.also(p, body, { drop: false, act: false });
    const to = rng() < 0.6 ? BOAT : this.odd(p);
    yield* this.go(p, body, to, to === BOAT ? 3 : 1, true, 7);
    yield* this.tap(p, to, rng() < 0.75 ? { tapUse: true, use: true } : rng() < 0.5 ? { act: true, pitch: -0.4 } : { drop: true });
  }

  private *boat(p: Player, body: Body): Doing {
    const { rng } = this;
    yield* this.go(p, body, BOAT, 1.5 + rng() * (BOAT_REACH - 1.8));
    yield* this.hold(p, BOAT, rng() * 9);
    if (rng() < 0.5) yield* this.hold(p, BOAT, rng() * 6);
    if (rng() < 0.3) yield* this.tap(p, BOAT, { feed: true });
    if (rng() < 0.3) yield* this.go(p, body, this.shore(BOAT), 1, true, 6);
  }

  /** Kegs and crates: into the arms, off with it, and let go of it somewhere. */
  private *keg(p: Player, body: Body, powder: boolean): Doing {
    const { game: { world: w }, rng } = this;
    const list = w.props.map((o, i) => ({ o, i })).filter(({ o }) => (o.kind === 'powderkeg') === powder && o.y > -5).sort((a, b) => dist(a.o, p) - dist(b.o, p));
    const it = list[Math.floor(rng() * Math.min(3, list.length))];
    if (!it) return;
    yield* this.go(p, body, () => (it.o.y > -5 ? it.o : undefined), 1.05);
    if (powder && rng() < 0.35) {
      yield* this.hold(p, it.o, 0.4 + rng() * 0.6);
      if (rng() < 0.6) return yield* this.go(p, body, this.odd(p), 1, true, 4);
      return yield* this.wait(rng() * 4);
    }
    for (let i = 0; i < 30 && p.grip < 0; i++) yield { grab: true, yaw: angleTo(p, it.o), pitch: 0.5 };
    if (p.grip < 0) return;
    if (rng() < 0.35) return yield* this.also(p, body, { grab: true, act: false });
    if (powder && rng() < 0.4) yield* this.hold(p, undefined, 0.7, { grab: true });
    yield* this.go(p, body, this.odd(p), 1.5, true, 5, { grab: true });
    if (powder && rng() < 0.4) yield* this.hold(p, undefined, 0.7, { grab: true });
    if (rng() < 0.3) for (let i = 0; i < 90; i++) yield { grab: true, jump: i % 30 < 8, mx: Math.sin(i / 9), mz: Math.cos(i / 9), yaw: i / 9 };
    yield { grab: rng() < 0.5, act: true, pitch: -rng() };
  }

  private *gun(p: Player, body: Body): Doing {
    const { game: { world: w }, rng } = this;
    if (p.carry < 0) {
      const it = this.things((i) => i.kind === 'musket' || (i.kind === 'powder' && p.powder < 1), p);
      if (!it) return;
      yield* this.go(p, body, () => (it.holder === ON_GROUND ? it : undefined), 1);
      yield* this.tap(p, it, { tapUse: true, use: true });
    }
    if (!gunOf(w, p)) return;
    if (!gunOf(w, p)!.loaded && p.powder > 0) yield* this.wait(5);
    const q = rng() < 0.6 ? this.others(p, (o) => o.role === 'killer') : this.others(p, (o) => o.status === 'up');
    if (!q) return;
    yield* this.go(p, body, () => q, 4 + rng() * 9, true, 14);
    for (let i = 0; i < 8; i++) yield { yaw: angleTo(p, q), first: true };
    yield { yaw: angleTo(p, q), first: true, act: true };
    // The fuse burns. Some change their minds, or run.
    const then = rng();
    for (let i = 0; i < 50; i++) yield { yaw: angleTo(p, q), first: true, ...(then < 0.2 ? { drop: i === 12 } : then < 0.4 ? { mx: 1, jump: i > 10 } : then < 0.5 ? { tapUse: i === 14, use: i > 13 } : {}) };
  }

  private *friend(p: Player, body: Body): Doing {
    const { rng } = this;
    const q = this.others(p, (o) => o.role !== 'killer' && o.status === 'down') ?? this.others(p, (o) => o.role !== 'killer' && o.status === 'up' && o.hiding < 0);
    if (!q) return;
    yield* this.go(p, body, () => (q.status === 'up' || q.status === 'down' ? q : undefined), 0.9);
    if (q.status === 'down' && rng() < 0.65) return yield* this.hold(p, q, rng() < 0.7 ? 5.5 : rng() * 4);
    for (let i = 0; i < 40 && p.grip < PERSON; i++) yield { grab: true, yaw: angleTo(p, q), pitch: 0.4 };
    if (p.grip < PERSON) return;
    if (rng() < 0.35) return yield* this.also(p, body, { grab: true, act: false });
    yield* this.go(p, body, this.odd(p), 1.5, true, 5, { grab: true });
    if (rng() < 0.5) yield* this.hold(p, undefined, 1, { grab: true });
    yield { act: rng() < 0.5, pitch: -0.3 };
  }

  /** The house with the riddle, from every side. */
  private *house(p: Player, body: Body): Doing {
    const { game: { world: w }, rng } = this;
    const [l, v] = [LOCKS[0], w.vaults?.[0]];
    if (!l || !v) return yield* this.part(p, body);
    if (dist(p, l) > 30) this.hop(p, l, 9);
    if (inCage(l, p) && shut(v) && rng() < 0.7) {
      yield* this.go(p, body, fromHouse(l.cage, BOARDS.x - 1, BOARDS.z), 0.4, false, 4);
      for (let i = 0; i < 8; i++) (yield { act: true, yaw: angleTo(p, boardsAt(l)) }, yield* this.wait(0.4, { yaw: angleTo(p, boardsAt(l)) }));
      return yield* this.go(p, body, fromHouse(l.cage, BOARDS.x + 2.4, BOARDS.z), 0.5, false, 4);
    }
    const what = rng();
    if (what < 0.25 || p.role === 'killer') {
      // In, stay a while, and out again.
      yield* this.go(p, body, fromHouse(l.cage, SHELF.x, SHELF.z + 0.95), 0.6, false, 14);
      if (p.role === 'killer') for (let i = 0; i < 3; i++) (yield { act: true, yaw: angleTo(p, gateAt(l)) }, yield* this.wait(1.2));
      else if (p.carry < 0) yield* this.tap(p, fromHouse(l.cage, SHELF.x, SHELF.z), { tapUse: true, use: true });
      return yield* this.wait(rng() * 8);
    }
    if (what < 0.35) {
      const at = gateAt(l);
      yield* this.go(p, body, fromHouse(l.cage, 3.1, 0.1), 0.4, false, 12);
      for (let i = 0; i < rng() * 40; i++) (yield { act: true, yaw: angleTo(p, at) }, yield* this.wait(0.38, { yaw: angleTo(p, at) }));
      return;
    }
    if (l.kind === 'slides') {
      if (what < 0.6) {
        yield* this.go(p, body, fromHouse(l.lamp, PROJECTOR.x + 1.15, PROJECTOR.z), 0.4, true, 14);
        return yield* this.hold(p, projectorAt(l), 3 + rng() * 9);
      }
      for (let n = 0; n < 3; n++) {
        const k = rng() < 0.85 ? v.answer[Math.min(v.got ?? 0, 2)] : Math.floor(rng() * 6);
        yield* this.go(p, body, fromHouse(l.works, plateX(k), BOARD.z + 1.05), 0.25, true, 14);
        yield* this.wait(rng() * 3);
        yield* this.tap(p, plateAt(l, k), { tapUse: true, use: true });
      }
      return;
    }
    if (what < 0.5) {
      const k = Math.floor(rng() * 3);
      yield* this.go(p, body, fromHouse(l.covers[k], COVERS[k].x + Math.sin(COVERS[k].out) * 0.6, COVERS[k].z + Math.cos(COVERS[k].out) * 0.6), 0.3, false, 12);
      yield* this.tap(p, coverAt(l, k), { tapUse: true, use: true });
      return yield* this.hold(p, coverAt(l, k), rng() * 9);
    }
    for (const k of [0, 1, 2]) {
      yield* this.go(p, body, fromHouse(l.works, DRUMS[k].x, DRUMS[k].z + 1.02), 0.3, false, 12);
      for (let i = 0; i < 7 && (v.drums[k] !== v.answer[k] || rng() < 0.1); i++) yield* this.tap(p, drumAt(l, k), { tapUse: true, use: true });
    }
    if (rng() < 0.4) (yield* this.wait(rng() * 6), yield* this.tap(p, drumAt(l, 1), { tapUse: true, use: true }));
  }

  private *row(p: Player, body: Body): Doing {
    const { game: { world: w }, rng } = this;
    const t = w.twist;
    if (t?.name !== 'rowboat' || !t.at || t.left) return yield* this.part(p, body);
    const at = () => (t.left ? undefined : spotOf(t, w.time));
    if (p.carry >= 0) yield { drop: true };
    yield* this.go(p, body, at, 1.6);
    yield* this.hold(p, at(), 2 + rng() * 14);
    if (t.floats && !t.left && rng() < 0.5) yield* this.hold(p, at(), 1 + rng() * 2);
  }

  private *cake(p: Player, body: Body): Doing {
    const { game, rng } = this;
    const t = game.world.twist;
    if (t?.name !== 'drop' || !t.at) return yield* this.food(p, body);
    const cake = game.world.items.find((i) => i.kind === 'cake')!;
    if (t.open < 1) {
      yield* this.go(p, body, t.at, rng() < 0.2 ? 0.2 : 1.4);
      return yield* this.hold(p, t.at, rng() * 9);
    }
    if (cake.holder === ON_GROUND) {
      yield* this.go(p, body, () => (cake.holder === ON_GROUND ? cake : undefined), 1);
      yield* this.tap(p, cake, { tapUse: true, use: true });
    }
    if (cake.holder !== p.id) return;
    yield* this.go(p, body, () => game.totem, 1.2);
    yield* this.tap(p, game.totem, rng() < 0.6 ? { tapUse: true, use: true } : rng() < 0.5 ? { feed: true } : { act: true });
  }

  private *food(p: Player, body: Body): Doing {
    const { rng } = this;
    const it = this.things((i) => isFood(i) || i.kind === 'bandage', p);
    if (it && (p.food < 1 || rng() < 0.5)) {
      yield* this.go(p, body, () => (it.holder === ON_GROUND ? it : undefined), 0.9);
      yield* this.tap(p, it, { tapUse: true, use: true });
    }
    const q = this.others(p, (o) => o.status === 'up' && o.hiding < 0);
    if (!q || p.food < 1) return;
    yield* this.go(p, body, () => q, 3 + rng() * 5);
    for (let i = 0; i < 3; i++) yield* this.tap(p, q, { feed: true, pitch: -0.1 });
  }

  private *totem(p: Player, body: Body): Doing {
    const { game, rng } = this;
    const { totem } = game;
    if (totem.holder !== p.id) {
      yield* this.go(p, body, () => totem, 1.2);
      yield* this.tap(p, totem, { tapUse: true, use: true });
      yield* this.tap(p, totem, { tapUse: true, use: true });
    }
    if (totem.holder !== p.id) return;
    if (rng() < 0.35 && p.role !== 'killer') return yield* this.also(p, body, { drop: false, act: false });
    yield* this.go(p, body, this.odd(p), 1.5, rng() < 0.5, 25);
    yield* this.tap(p, undefined, rng() < 0.4 ? { act: true, pitch: -0.5 } : rng() < 0.5 ? { feed: true } : { drop: true });
  }

  private *boar(p: Player, body: Body): Doing {
    const { game: { world: w }, rng } = this;
    const t = w.twist;
    if (t?.name !== 'beast' || !t.at) return yield* this.keg(p, body, false);
    yield* this.go(p, body, () => t.to, 1.5 + rng() * 5, true);
    for (let i = 0; i < 4; i++) yield* this.tap(p, t.to, rng() < 0.5 ? { act: true } : { feed: true, pitch: 0.3 });
    yield* this.go(p, body, this.odd(p), 1, true, 5);
  }

  private *hide(p: Player, body: Body): Doing {
    const { rng } = this;
    if (p.carry >= 0 && rng() < 0.7) yield { drop: true };
    const s = [...HIDING_SPOTS].sort((a, b) => dist(a, p) - dist(b, p))[Math.floor(rng() * 4)];
    yield* this.go(p, body, s, 1.4);
    yield* this.tap(p, s, { tapUse: true, use: true });
  }
  private *hidden(): Doing {
    const { rng } = this;
    yield* this.wait(rng() < 0.1 ? 20 + rng() * 45 : rng() * 5, { yaw: rng() * 6.28 });
    yield rng() < 0.5 ? { tapUse: true, use: true } : { jump: true };
    yield {};
  }

  private *swim(p: Player, body: Body): Doing {
    const { rng } = this;
    yield* this.go(p, body, this.shore(p), 2);
    // Straight out, however far that is.
    for (let i = 0, most = rng() * 35 * 60; i < most; i++) {
      const [x, z] = [inlandAt(p.x + 2, p.z) - inlandAt(p.x - 2, p.z), inlandAt(p.x, p.z + 2) - inlandAt(p.x, p.z - 2)];
      const n = Math.hypot(x, z) || 1;
      yield { mx: -x / n, mz: -z / n, yaw: Math.atan2(-x, -z), sprint: i % 200 < 100, tapUse: i % 97 === 0, act: i % 331 === 0 };
    }
  }

  private *climb(p: Player, body: Body): Doing {
    const { rng } = this;
    const near = SOLIDS.filter((o) => Math.abs(o.x - p.x) < 25 && Math.abs(o.z - p.z) < 25);
    const o = this.pick(near);
    if (!o) return;
    yield* this.go(p, body, o, 1.2, false, 10);
    for (let i = 0; i < 60 * (2 + rng() * 5); i++) yield { mx: Math.sin(angleTo(p, o)), mz: Math.cos(angleTo(p, o)), yaw: angleTo(p, o), jump: i % 40 < 14, sprint: i % 80 < 40 };
  }

  private *snare(p: Player, body: Body): Doing {
    const it = this.things((i) => i.kind === 'snare' || i.fake, p);
    if (!it) return yield* this.food(p, body);
    yield* this.go(p, body, () => (it.holder === ON_GROUND ? it : undefined), this.rng() < 0.4 ? 0.2 : 1.6);
    yield* this.tap(p, it, this.rng() < 0.5 ? { tapUse: true, use: true } : { act: true });
  }

  /** Sells a friend, robs the boat, or owns up. Whoever owes the totem nothing only presses the keys. */
  private *tell(p: Player, body: Body): Doing {
    const { rng } = this;
    const q = this.others(p, (o) => o.role !== 'killer' && o.status === 'up');
    if (rng() < 0.4 && this.game.parts.some((i) => i.holder === IN_BOAT)) {
      yield* this.go(p, body, BOAT, 3);
      yield* this.tap(p, BOAT, { feed: true });
      if (p.carry >= 0) yield* this.go(p, body, this.odd(p), 1, true, 20);
      return;
    }
    if (!q) return;
    yield* this.go(p, body, () => q, 1.1);
    yield* (rng() < 0.5 ? this.tap(p, q, { feed: true }) : this.hold(p, q, 2.4));
  }

  // --- The killer ------------------------------------------------------------------------------------------------------

  private *chase(p: Player, body: Body): Doing {
    const { rng } = this;
    const q = this.others(p, (o) => o.status === 'up' && o.hiding < 0);
    if (!q) return yield* this.wait(1);
    if (dist(p, q) > 40) this.hop(p, q, 9);
    if (rng() < 0.3) yield* this.tap(p, q, { feed: true });
    yield* this.go(p, body, () => (q.status === 'up' && q.hiding < 0 ? q : undefined), 1.9, true, 9);
    if (dist(p, q) < 4) yield* this.tap(p, q, { act: true });
    // He enjoys it for longer than a real one would, or nobody is left after a minute.
    yield* this.wait(rng() * 5);
  }
  private *trick(p: Player, body: Body): Doing {
    const q = this.others(p, (o) => o.status === 'up');
    if (q) yield* this.go(p, body, () => q, 4 + this.rng() * 8, true, 12);
    for (let i = 0; i < 50; i++) yield { feed: i === 5, yaw: q ? angleTo(p, q) : p.aim };
    if (this.rng() < 0.5) yield* this.wait(3);
  }
  private *search(p: Player, body: Body): Doing {
    const { rng, game: { world: w } } = this;
    const q = w.players.find((o) => o.hiding >= 0);
    const s = q && rng() < 0.6 ? HIDING_SPOTS[q.hiding] : [...HIDING_SPOTS].sort((a, b) => dist(a, p) - dist(b, p))[0];
    yield* this.go(p, body, s, 1.5);
    yield* this.tap(p, s, { tapUse: true, use: true });
  }

  // --- Down and dead -----------------------------------------------------------------------------------------------------

  private *crawl(p: Player): Doing {
    const { rng } = this;
    const b = this.things((i) => i.kind === 'bandage', p);
    const to = b && dist(b, p) < 15 ? b : rng() < 0.5 ? this.others(p, (q) => q.status === 'up') : this.shore(p);
    for (let i = 0, most = 60 * (1 + rng() * 6); i < most; i++) {
      const yaw = to ? angleTo(p, to) : p.aim;
      yield { yaw, mx: Math.sin(yaw), mz: Math.cos(yaw), tapUse: i % 50 === 0, jump: i % 90 < 10 };
    }
  }
  private *haunt(p: Player, body: Body): Doing {
    const { rng, game: { world: w } } = this;
    const k = this.others(p, (q) => q.role === 'killer');
    const o = rng() < 0.6 && k ? k : this.pick(w.props.filter((q) => q.y > -5));
    if (!o) return yield* this.wait(1);
    for (let i = 0; i < 60 * 9; i++) {
      const yaw = angleTo(p, o);
      const on = dist(p, o) > 2.5;
      yield { yaw, mx: on ? Math.sin(yaw) : 0, mz: on ? Math.cos(yaw) : 0, feed: i % 110 === 100, act: i % 170 === 90 };
    }
    void body;
  }

  // --- What they got to ----------------------------------------------------------------------------------------------------

  private look(events: GameEvent[]): void {
    const w = this.game.world;
    for (const e of events) if (e.type !== 'sound' || ['gate', 'gatefall', 'wreck', 'install', 'latch', 'smear', 'loaded', 'unlock', 'feast', 'fit', 'revive', 'rise', 'whisper', 'bite', 'cough'].includes(e.name)) this.mark(e.type === 'sound' ? `heard ${e.name}` : e.type);
    if (w.sailing > 0) this.mark('sailing');
    const t = w.twist;
    if (t?.name === 'rowboat') (t.push > 0 && !t.floats && this.mark('row pushed'), t.floats && !t.left && this.mark('row floats'), t.rower >= 0 && this.mark('row taken'));
    if (t?.name === 'beast' && t.mode === 'run') this.mark('boar runs');
    if (w.vaults?.some((v, i) => LOCKS[i] && w.players.some((p) => p.status === 'up' && inCage(LOCKS[i], p) && shut(v)))) this.mark('shut in the cage');
    for (const p of w.players) {
      const is: Record<string, boolean> = { hiding: p.hiding >= 0, 'in a snare': p.snared > 0, 'carries a part': isPart(w.items[p.carry] ?? { kind: 'cake' }), 'carries the totem': w.items[p.carry]?.kind === 'totem', 'burning fuse': p.fuse > 0,
        'holds a person': p.grip >= PERSON, 'on a shoulder': p.heldBy >= 0 && p.status === 'down', 'holds a keg': w.props[p.grip]?.kind === 'powderkeg', 'holds a crate': w.props[p.grip]?.kind === 'crate', traitor: p.role === 'traitor', 'caught traitor': p.caught, asked: p.deal === 1, 'asked as it leaves': p.deal === 2,
        swims: p.pose === Pose.swim, climbs: p.pose === Pose.climb, down: p.status === 'down', ghost: p.status === 'ghost', 'under the ground': p.under > 0, masked: (p.guise ?? -1) >= 0 && p.guise! < 90, 'helm held': p.hold > 1 && w.sailing > 0, 'away in a borrowed body': p.bot && this.bots.minded.has(p.id) };
      for (const [k, on] of Object.entries(is)) if (on) this.mark(k);
    }
    if (w.phase === 'over' && w.time - TICK < this.night.seconds) this.mark('after the end');
  }
}

/** Builds the island anew, whatever a match has changed about it. */
function fresh(map: number): void {
  // Any other one first: the one that is there already is kept.
  buildIsland(map === 1 ? 2 : 1, sizeFor(3));
}

/** All that a match remembers, in an order that is always the same. */
function tell(game: Game): object {
  const { parts, table } = saveGame(game);
  const seen = new Set<number>();
  const read = (v: unknown): unknown => {
    if (!Array.isArray(v) || v[0] !== 'r') return v;
    const [kind, what] = table[v[1] as number];
    // The totem's lines and places never change: a copy may hold two equal ones where the first match held one twice.
    const fixed = kind === 'o' ? 'name' in what && 'flat' in what : kind === 'a' && what.length > 0 && what.every((o: unknown) => typeof o === 'string');
    if (seen.has(v[1] as number) && !fixed) return 'again';
    seen.add(v[1] as number);
    if (kind === 'o') return Object.fromEntries(Object.keys(what).sort().map((k) => [k, read(what[k])]));
    if (kind === 'm') return (what as unknown[][]).map((pair) => pair.map(read));
    return (what as unknown[]).map(read);
  };
  const out: Record<string, unknown> = {};
  for (const name of Object.keys(parts).sort()) out[name || 'game'] = Object.fromEntries(Object.keys(parts[name]).sort().filter((k) => k !== 'world').map((k) => [k, read(parts[name][k])]));
  return out;
}

/** The first place where two things differ. */
function apart(a: unknown, b: unknown, path = ''): string {
  // A hole in a list comes back as null, and the rules take both for nothing. In a save -0 becomes 0.
  if (a === b || Object.is(a, b) || ((a ?? null) === null && (b ?? null) === null)) return '';
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return `${path} ${String(a).slice(0, 40)} / ${String(b).slice(0, 40)}`;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const d = apart((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
    if (d) return d;
  }
  return '';
}
