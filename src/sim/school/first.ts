/** The first chapter: find the part, mend the boat, hide, help, throw, and what a traitor does. The first night of old, for one. */
import { ABOARD, BOAT_REACH, GONE, IN_BOAT, ON_GROUND, REACH, TICK, idleInput, isFood, isPart, nearestSpot, type Input, type Item, type Player } from '../game';
import { BOAT, CAMP, HIDING_SPOTS, dist, floorAt, landHeight, pierPoint, sizeFor, type Vec2, gapTo, solidsAt } from '../island';
import { Body, angleTo } from '../botbody';
import { Pose, reach, runs } from '../move';
import { carries } from '../noise';
import { open } from '../path';
import { Chapter, type ChapterCard, type Sign, type Spot, type Step } from './chapter';

/** A flat, open way down to the pier, with nine places to hide beside it. */
export const FIRST_MAP = 89;
export const FIRST_SIZE = sizeFor(3);

export class FirstChapter extends Chapter {
  readonly id = 'first';
  private legs = new Map<Player, Body>();
  private friend!: Player;
  private hunter!: Player;
  private part!: Item;
  private bandage!: Item;
  /** What the killer is up to. */
  private hunt: 'away' | 'lurk' | 'friend' | 'bait' | 'you' | 'leave' = 'away';
  private huntFrom = 0;
  private heard = { x: 0, z: 0, until: 0 };
  private sprinted = 0;
  private threw = -9;
  private hid = -1;
  private struck = false;
  private robbed = false;
  /** How long the engine has waited for the thief. */
  private late = 0;
  private answered = false;
  private bush = -1;
  private spots!: Record<'start' | 'first' | 'second' | 'lamp' | 'can' | 'shore' | 'lurk' | 'wood' | 'helm', Spot>;

  protected steps(): Step[] {
    this.set();
    const { spots, friend, hunter, part, game } = this;
    const w = game.world;
    const { me } = this;
    /** The part that is missing, or the boat it belongs in. */
    const mend = (): Sign => {
      if (part.holder === ON_GROUND) return { at: up(part, 0.9), picture: 'take', key: 'KeyE', badge: part.kind, reach: REACH };
      const mine = part.holder === me.id;
      return { at: { x: BOAT.x, y: 2.5, z: BOAT.z }, picture: 'boat', key: 'KeyE', hold: part.holder === IN_BOAT, reach: BOAT_REACH, ...(mine ? { badge: part.kind } : part.holder === IN_BOAT && { badge: 'run' }) };
    };
    const lamp = () => (me.lantern ? undefined : spots.lamp);
    return [
      { id: 'walk', say: 'Psst. Over here.', help: 'The big stone head. Over here.', lamp, begin: () => this.guide(spots.first), done: () => dist(me, spots.first) < 3.6, sign: () => ({ at: up(spots.first, 1.5), picture: 'walk' }) },
      { id: 'run', say: 'Now run.', help: 'Hold it while you walk.', finger: 'Push the stick past its ring.', lamp, begin: () => this.guide(spots.second), done: () => this.sprinted > 0.8, sign: () => ({ at: up(spots.second, 1.5), picture: 'run' }) },
      { id: 'lantern', say: 'Take the lantern. Its owner is finished with it.', help: 'The lantern. Beside me.', lamp, done: () => me.lantern, sign: () => ({ at: up(spots.lamp, 1), picture: 'lantern', key: 'KeyE', badge: 'take', reach: REACH }) },
      { id: 'part', say: 'The boat needs fuel, a battery and a propeller.', help: 'Pick up the red fuel can.', begin: () => this.guide(clear(-6, 2.5)), done: () => part.holder !== ON_GROUND, sign: mend },
      { id: 'boat', say: 'Take the fuel can to the boat.', help: 'End of the pier. Your boat.', begin: () => this.guide(spots.helm), done: () => part.holder === IN_BOAT, sign: mend },
      {
        id: 'hide', say: 'He heard you. Hide in a bush!', help: 'Into a bush. Before he sees you.',
        begin: () => {
          this.guide(clear(-9, -5));
          // The part drops into the boat with a clang, and that is what he heard.
          this.sound('clang', BOAT);
          friend.hp = 1;
          this.arrive(spots.wood, 'lurk');
        },
        keep: () => {
          if (me.hiding >= 0 && this.hid < 0) {
            this.hid = this.now;
            this.say('Stay quiet. He hunts by light and sound.');
          }
          if (this.hunt === 'lurk' && this.hid >= 0 && me.hiding >= 0 && this.now - this.hid > 2) this.setHunt('friend');
          if (this.hunt === 'friend' && friend.status === 'down') this.setHunt('leave');
        },
        done: () => friend.status === 'down' && (this.hunt === 'away' || dist(hunter, friend) > 15),
        sign: () => (me.hiding >= 0 ? undefined : this.bushSign()),
        // Out of the bush you watch him: what he hears, he goes for.
        watch: () => (me.hiding >= 0 && this.now - this.hid < 1.6 ? { x: hunter.x, z: hunter.z } : undefined),
      },
      { id: 'friend', say: `Hold to help ${friend.name} up.`, help: 'Stay close and hold it.', done: () => friend.status === 'up', sign: () => ({ at: up(friend, 1.1), picture: 'heart', key: 'KeyE', hold: true, reach: REACH, hurry: true }) },
      {
        id: 'lob', say: 'Throw a coconut at his head!', help: 'Look at him. Then throw.',
        begin: () => {
          me.food = 2;
          this.arrive(around(me, 13, AHEAD, (at) => throwable(me, at)), 'bait');
          this.sound('pickup', me);
        },
        keep: () => this.coconuts(),
        done: () => (hunter.limp > 0 || hunter.stun > 0.2) && this.now - this.threw < 2,
        sign: () => (hunter.limp > 0 ? undefined : { at: up(hunter, 2.9), picture: 'throw', key: 'KeyF', badge: 'coconut', reach: 13, hurry: true }),
      },
      {
        id: 'heal', say: 'Here he comes again.', help: 'You are hurt. Find the bandage.',
        begin: () => { me.food = 0; this.struck = false; this.setHunt('leave'); },
        keep: () => this.wounds(),
        done: () => this.struck && me.hp >= 3 && me.limp <= 0,
        sign: () => (this.bandage.holder === ON_GROUND ? { at: up(this.bandage, 0.8), picture: 'heart', key: 'KeyE', badge: 'bandage', reach: REACH, hurry: true } : undefined),
      },
      { id: 'engine', say: 'All three parts! Hold to start the boat.', help: 'Hold it until it runs.', begin: () => this.guide(spots.helm), done: () => this.crank(), sign: mend },
      {
        id: 'thief', say: `${friend.name} is a traitor! They took your part. Hit them!`, help: `Get close. Hit ${friend.name}.`,
        begin: () => { this.robbed = true; },
        done: () => friend.carry < 0 && (friend.limp <= 0 || part.holder !== ON_GROUND),
        sign: () => (friend.carry < 0 ? undefined : { at: up(friend, 2.3), picture: 'fist', key: 'Click', reach: 2.5, hurry: true }),
      },
      { id: 'again', say: 'Put it back. Start the boat again.', help: 'Hold it until it runs.', begin: () => this.guide(spots.helm), done: () => this.crank(), sign: mend },
      { id: 'gift', say: 'Keep them here and live. Only I hear your answer.', help: 'Yes or no?', offer: true, begin: () => { this.guide(spots.helm); this.answered = false; }, keep: () => { w.sailing = 6; }, done: () => this.answered },
      {
        id: 'end', say: 'Stay by the boat to escape.', help: 'Back to the end of the pier.',
        begin: () => this.sound('engine', BOAT), keep: () => { w.sailing = 6; },
        done: () => dist(me, BOAT) < ABOARD,
        sign: () => ({ at: { ...BOAT, y: 2.5 }, picture: 'boat' }),
      },
    ];
  }

  /** Only what the lessons need lies about here. */
  private set(): void {
    const { game, me } = this;
    const w = game.world;
    this.hunter = w.players.at(-1)!;
    this.friend = w.players.at(-2)!;
    for (const p of [this.friend, this.hunter]) this.legs.set(p, new Body(game, this.bots.planner, this.bots.rng, p, 1));
    this.spots = {
      start: clear(-41, 0), first: clear(-33, 4), second: clear(-16, -3), lamp: clear(-14, -3), can: clear(-4, 0), shore: clear(-3, -1.5),
      lurk: clear(-15, 7), wood: clear(-46, 10), helm: { ...pierPoint(20), y: 1.2 },
    };
    this.part = game.parts.find((i) => i.kind === 'fuel can')!;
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
    Object.assign(me, { lantern: false, status: 'up' });
    this.stand(me, this.spots.start);
    // Not straight at it: looking round is the first lesson.
    me.yaw = me.aim = angleTo(me, this.spots.first) + 1.15;
    this.stand(this.friend, clear(-37, 0));
    this.friend.yaw = this.friend.aim = angleTo(this.friend, me);
    this.away();
  }

  // --- For the session -----------------------------------------------------------------------------------------------

  override press(p: Player, input: Input): void {
    if (p !== this.me || p.status !== 'up' || p.limp > 0) return;
    const { step, friend } = this;
    if (step === 'run' && input.sprint && p.speed > 5) this.sprinted += TICK;
    if (!p.lantern && input.tapUse && reach(p, this.spots.lamp) < REACH) {
      p.lantern = true;
      this.sound('pickup', p);
      // It is not also for a bush close by.
      input.tapUse = false;
    }
    if (input.feed && p.food > 0) this.threw = this.now;
    if (step === 'gift' && !this.answered && (input.feed || input.tapUse)) {
      this.answered = true;
      input.feed = input.tapUse = false;
    }
    if (step === 'thief' && input.act && friend.carry >= 0 && friend.limp <= 0 && dist(p, friend) < 2.5) {
      const d = dist(p, friend) || 1;
      const [x, z] = [(friend.x - p.x) / d, (friend.z - p.z) / d];
      if (Math.sin(p.aim) * x + Math.cos(p.aim) * z < 0.3) return;
      this.sound('punch', friend);
      friend.caught = true;
      this.game.topple(friend, 2.6, x * 5, 3.5, z * 5);
    }
  }

  override think(p: Player): Input {
    const body = this.legs.get(p);
    if (!body || p.status !== 'up') return idleInput(p.aim);
    const o = body.orders;
    o.look = undefined;
    o.use = false;
    o.stop = 0.8;
    if (p === this.friend) this.lead(body);
    else this.stalk(body);
    body.lost = false;
    return body.drive();
  }

  protected override keep(): void {
    const { me, part, friend, hunter, step, spots } = this;
    const w = this.game.world;
    this.bots.planner.tick();
    w.belly = 80;
    w.killerWait = this.hunt === 'away' ? 600 : 0;
    // Nobody leaves: the boat runs, but the lesson ends only by the door.
    if (!['engine', 'again', 'gift', 'end'].includes(step)) w.engine = w.sailing = 0;
    // The guide may not be picked up, and is always there before you.
    this.game.totem.hot = 0.5;
    // The light has been left lying long enough.
    if (this.has('part')) me.lantern = true;
    if (me.status !== 'up') {
      const ghost = me.status === 'ghost';
      Object.assign(me, { status: 'up', hp: 3, bleed: 0, safe: 3, hold: 0 });
      if (ghost) this.stand(me, spots.shore);
    }
    if (friend.status === 'down') friend.bleed = 30;
    if (friend.status === 'ghost') Object.assign(friend, { status: 'up', hp: 3, bleed: 0 });
    if (hunter.status !== 'up') hunter.status = 'up';
    // Dropped in the sea, or somewhere silly.
    if (part.holder === ON_GROUND && (part.lost > 0 || part.y < 0.1 || dist(part, BOAT) > 75)) this.lay(part, spots.can);
    if (this.free) this.play();
  }

  /** Everything is done: he comes by now and then, there is always something to throw, and the friend is a friend again. */
  private play(): void {
    const { me, friend, hunter } = this;
    this.coconuts();
    if (this.hunt === 'away' && this.now - this.huntFrom > 12) this.arrive(this.spots.wood, 'lurk');
    if (this.hunt === 'lurk' && me.hiding < 0 && runs(me) && dist(me, hunter) < carries(this.game.world, me)) this.setHunt('you');
    if (this.hunt === 'you' && (hunter.limp > 0 || me.limp > 0 || this.now - this.huntFrom > 25)) this.setHunt('leave');
    if (me.hp < 3 && this.bandage.holder === GONE) this.layBandage();
    if (friend.status === 'up' && friend.hp < 3) friend.hp = 3;
  }

  // --- What a step needs ---------------------------------------------------------------------------------------------

  private guide(at: Spot): void {
    this.lay(this.game.totem, at);
  }

  private bushSign(): Sign | undefined {
    const { me } = this;
    const here = nearestSpot(me);
    const free = (i: number) => !this.game.world.players.some((q) => q !== me && q.hiding === i);
    if (here >= 0 && free(here)) this.bush = here;
    if (this.bush < 0 || !free(this.bush)) this.bush = HIDING_SPOTS.map((h, i) => ({ i, d: dist(h, me) })).filter(({ i }) => free(i)).sort((a, b) => a.d - b.d)[0]?.i ?? -1;
    const spot = HIDING_SPOTS[this.bush];
    return spot && { at: up(spot, 1.7), picture: 'hide', key: 'KeyE', reach: 1.8, hurry: true };
  }

  /** Whoever misses a lot does not run out: the one that lies farthest away flies again. */
  private coconuts(): void {
    const { me, game } = this;
    if (me.food < 1) me.food = 1;
    const food = game.world.items.filter((i) => isFood(i) && !i.fake);
    if (food.some((i) => i.holder === GONE)) return;
    const lying = food.filter((i) => i.holder === ON_GROUND && i.hot <= 0).sort((a, b) => dist(b, me) - dist(a, me))[0];
    if (lying) this.put(lying, GONE);
  }

  /** He comes back, once, and you find out what that costs. */
  private wounds(): void {
    const { me, hunter } = this;
    if (!this.struck) {
      if ((this.hunt === 'away' && this.lasted > 1) || (this.hunt === 'you' && this.now - this.huntFrom > 14 && dist(me, hunter) > 7)) this.arrive(around(me, this.hunt === 'away' ? 15 : 8), 'you');
      if (me.hp >= 3) return;
      this.struck = true;
      this.say('Three hits and you are down. Patch up.');
      this.setHunt('leave');
      return;
    }
    if (me.limp <= 0 && this.bandage.holder === GONE && me.hp < 3) this.layBandage();
  }

  private layBandage(): void {
    const { me } = this;
    const at = [3.5, 5, 7, 9].flatMap((far) => [0, 0.7, -0.7, 1.4, -1.4, 2.4, -2.4].map((a) => ({ x: me.x + Math.sin(me.aim + a) * far, z: me.z + Math.cos(me.aim + a) * far }))).find(safe);
    this.lay(this.bandage, at ? { ...at, y: ground(at) } : this.spots.shore);
  }

  /** The engine catches faster than in a real match, and the friend you saved shows what he is. */
  private crank(): boolean {
    const { game, friend, part, me } = this;
    const w = game.world;
    if (game.boatReady() && w.sailing <= 0 && me.hold > 0 && dist(me, BOAT) < BOAT_REACH) w.engine = Math.min(1, w.engine + TICK / 6);
    if (this.robbed) return w.engine >= 1;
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

  // --- The friend ------------------------------------------------------------------------------------------------------

  private lead(body: Body): void {
    const { friend, spots, step, me } = this;
    const o = body.orders;
    const go = (to: Vec2, stop: number, run = false) => Object.assign(o, { to, stop, run: run || dist(friend, to) > 9 });
    if (step === 'walk') go(spots.first, 2.4);
    else if (step === 'run' || step === 'lantern') go(spots.second, 2.2, true);
    else if (step === 'part') go(this.part, 2.6);
    else if (step === 'boat') go(pierPoint(14, 0.8), 1);
    else if (step === 'hide') go(spots.shore, 0.8);
    else if (step === 'friend' || step === 'lob' || step === 'heal' || step === 'free') go(me, 3);
    else if (step === 'engine') go(pierPoint(22, 0.5), 0.5, true);
    else if (step === 'thief') {
      go(spots.shore, 1, true);
      // Far enough. Now he gloats.
      if (dist(friend, spots.shore) < 1.6 && Math.floor(this.now) !== Math.floor(this.now - TICK)) o.press.push('jump');
    } else go(spots.wood, 2, true);
    if (body.arrived()) o.look = angleTo(friend, me);
  }

  // --- The killer --------------------------------------------------------------------------------------------------------

  private setHunt(hunt: FirstChapter['hunt']): void {
    this.hunt = hunt;
    this.huntFrom = this.now;
  }

  private arrive(at: Spot, hunt: FirstChapter['hunt']): void {
    this.stand(this.hunter, at);
    this.hunter.aim = this.hunter.yaw = angleTo(at, this.spots.shore);
    this.setHunt(hunt);
  }

  private away(): void {
    this.stand(this.hunter, { ...CAMP, y: ground(CAMP) });
    this.setHunt('away');
  }

  private stalk(body: Body): void {
    const { hunter, hunt, friend, me } = this;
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
      if (me.hiding < 0 && runs(me) && dist(me, hunter) < carries(this.game.world, me)) this.heard = { x: me.x, z: me.z, until: this.now + 1.2 };
      else if (this.now - this.huntFrom < 0.1) this.heard = { x: BOAT.x, z: BOAT.z, until: this.now + 1.8 };
      if (this.now < this.heard.until) Object.assign(o, { look: angleTo(hunter, this.heard), stop: 99 });
      return;
    }
    const prey = hunt === 'friend' ? friend : me;
    // He comes closer, step by step, and gives them all the time they need.
    if (hunt === 'bait') return void Object.assign(o, { to: prey, stop: 6, run: false, look: angleTo(hunter, prey) });
    Object.assign(o, { to: prey, stop: 1.3, run: true, look: dist(prey, hunter) < 6 ? angleTo(hunter, prey) : undefined });
    if (hunter.cooldown > 0 || hunter.windup > 0 || this.now - this.huntFrom < 0.5) return;
    if (prey.hiding >= 0) {
      if (reach(hunter, HIDING_SPOTS[prey.hiding]) < 1.8) o.press.push('tapUse');
    } else if (dist(prey, hunter) < 2.3 && prey.limp <= 0) o.press.push('act');
  }

  // --- Hands ------------------------------------------------------------------------------------------------------------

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

export const FIRST: ChapterCard = {
  id: 'first', title: 'Survive', map: FIRST_MAP, size: FIRST_SIZE,
  seats: (me) => {
    const free = [0, 1, 2, 3, 4, 5, 6, 7].filter((l) => me.look % 8 !== l);
    const name = ['Gary', 'Linda'].find((n) => n !== me.name)!;
    return [{ ...me, bot: false, wants: 'survivor' }, { name, bot: true, look: free[0], wants: 'traitor' }, { name: '', bot: true, look: 0, wants: 'killer' }];
  },
  open: (game, bots, pick, end) => new FirstChapter(game, bots, pick, end),
};

const up = (p: Vec2 & { y: number }, by: number): Spot => ({ x: p.x, y: p.y + by, z: p.z });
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
