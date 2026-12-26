/**
 * The killer's chapter: everything a new killer should have done once, on the beach by the first night's pier, with two computer friends.
 * Three hits put somebody down, so the first friend's three hearts go two and one: hit and run after them, then the bush. Then the other one comes to help.
 * What this one of the four killers does that the others cannot comes between, while the first friend still has a heart left.
 * Opened at the step 'trick', for another of the four, there is only that, the boat, and playing on.
 */
import { BOAT_REACH, GONE, IN_BOAT, ON_GROUND, REACH, TICK, idleInput, isPart, type Game, type Input, type KillerLook, type Player, type Seat } from '../game';
import { BOAT, HIDING_SPOTS, clearLine, dist, floorAt, landHeight, pierPoint, type Vec2 } from '../island';
import { Body, angleTo } from '../botbody';
import type { Bots } from '../bots';
import { SUNK, UNSEEN, lush, masked, posing } from '../gimmick';
import { Pose, reach } from '../move';
import { carries, treads } from '../noise';
import { open } from '../path';
import { FIRST_MAP, FIRST_SIZE } from './first';
import { Chapter, type ChapterCard, type Sign, type Spot, type Step } from './chapter';

/** He wakes slowly, as in a match, only sooner. */
const WAKES = 7;
/** Seconds of steps to hear, and of being gone in the sea or among the plants. */
const HEARD = 2;
const HIDDEN = 1.2;
/** So close, and in plain sight, he has found them. */
const FOUND = 7;
/** From this far on the match shows its own sign on whom he can hit. */
const ARM = 3;
/** A friend helps the other up this long and then looks round, so that there is always somebody left to help. */
const HELPS = 2.4;
const LOOKS = 1.4;
/** From one coconut to the next. */
const THROWS = 6.5;
/** His trick is ready again sooner than in a match. */
const TRICK_WAIT = 4;
/** A real part lies at least so far off, or he could not pass for it. */
const APART = 36;
/** The friend bends over him for so long before the hand closes, and what it costs stays for so long. */
const BENDS = 1.3;
const COSTS = 2;
/** The hearts go while he is still the part, with their hands on it. Only so long after that he stands up: in a match he does it at once. */
const HOLDS = 0.8;
/** So near his place he may lie down. */
const PLACE = 5;
/** A blow this soon after he was gone, or had a face on, came out of it. */
const FROM_HIDING = 2.5;

/** What all four have in common. */
const FIRST = ['walk', 'hear', 'find', 'hit', 'search', 'guard', 'floored'];

export class Killer extends Chapter {
  readonly id = 'killer';
  /** The one he hunts, and the one who comes to help. */
  private readonly prey: Player;
  private readonly friend: Player;
  private legs = new Map<Player, Body>();
  private readonly spots: Record<'start' | 'totem' | 'walkA' | 'walkB' | 'shore' | 'sea' | 'plants' | 'wood' | 'lie', Spot>;
  /** Seconds of a step that takes a while. */
  private spent = 0;
  private toA = true;
  private threw = -99;
  /** Coconuts so far, not counting one that floored him. */
  private misses = -1;
  private rises = false;
  private pulled = false;
  /** The friend has just lost two hearts at once. */
  private torn = false;
  /** When somebody's hand was on him, or 0. */
  private taken = 0;
  /** For so long the friend has been bending over him. */
  private bent = 0;
  private beside?: Vec2;
  /** The friend was hit in this step. */
  private struck = false;
  private hid = -99;
  private looksRound = 0;
  private fell = new Map<Player, number>();
  private scattered = false;
  private was = '';
  /** It is another of the four this time. */
  private again = false;

  constructor(game: Game, bots: Bots, pick: string | undefined, end: (done: boolean) => void) {
    super(game, bots, pick, end);
    const w = game.world;
    [, this.prey, this.friend] = w.players;
    for (const p of [this.prey, this.friend]) this.legs.set(p, new Body(game, bots.planner, bots.rng, p, 1));
    this.spots = {
      start: clear(-34, -2), totem: clear(-26, 4), walkA: clear(-7, -7), walkB: clear(-6, 7), shore: clear(1, -5),
      sea: { ...near(pierPoint(8, -7), (p) => landHeight(p.x, p.z) < -1.3), y: 0 }, plants: near(clear(-18, 0), (p) => safe(p) && thick(p)), wood: clear(-28, 8), lie: clear(-20, -3),
    };
    w.nests = [];
    for (const i of w.items) {
      if (i.holder !== ON_GROUND) continue;
      game.physics.takeItem(i.id);
      Object.assign(i, { holder: isPart(i) ? IN_BOAT : GONE, hot: 0, lost: 0 });
    }
    Object.assign(w, { phase: 'play', killerLook: this.look, killerWait: 0 });
  }

  private get look(): KillerLook {
    return this.pick === 'clown' || this.pick === 'hermit' || this.pick === 'junkman' ? this.pick : 'fisherman';
  }

  override begin(from?: string): this {
    const { me, spots, prey, friend, game } = this;
    this.again = from === 'trick';
    this.stand(me, from ? near(clear(-14, 2), (p) => safe(p) && !lush(p)) : spots.start);
    // Not straight at it: looking round comes first.
    me.yaw = me.aim = angleTo(me, from ? spots.walkB : spots.totem) + (from ? 0 : 1.15);
    this.stand(prey, spots.walkA);
    this.stand(friend, { ...pierPoint(14, 0.8), y: 1.2 });
    this.lay(game.totem.id, from ? spots.wood : spots.totem);
    return super.begin(from);
  }

  // --- The steps ------------------------------------------------------------------------------------------------------

  protected steps(): Step[] {
    const { prey, friend, spots } = this;
    const w = this.game.world;
    const [a, b] = [prey.name, friend.name];
    // While he stands and listens the ear hangs over the steps: this is what they look like.
    const ear = (): Sign | undefined => (this.me.speed < 0.4 && this.me.limp <= 0 && treads(prey) && dist(prey, this.me) > FOUND ? { ...over(prey, 'ear'), hurry: true } : undefined);
    const on = (p: Player, picture: string, more: Partial<Sign> = {}): Sign | undefined =>
      p.status !== 'up' || p.hiding >= 0 || p.limp > 0 || (more.key === undefined && dist(p, this.me) < ARM) ? undefined : { at: { x: p.x, y: p.y + 2.3, z: p.z }, picture, ...more };
    const over = (at: Spot, picture: string): Sign => ({ at: { ...at, y: at.y + 1.5 }, picture });
    const all: Step[] = [
      {
        id: 'walk', say: 'Tonight you hunt. Come here.', help: 'You wake up slowly. The big stone head, over here.',
        begin: () => void (w.killerWait = WAKES),
        done: () => dist(this.me, spots.totem) < 3.6 && w.killerWait <= 0,
        sign: () => over(spots.totem, 'totem'),
      },
      {
        id: 'hear', say: 'Stand still. Listen.', help: 'Do not move. You see their steps in the mist.',
        done: () => {
          const { me } = this;
          if (me.speed < 0.4 && me.limp <= 0 && treads(prey) && dist(me, prey) < carries(w, prey)) this.spent += TICK;
          return this.spent >= HEARD;
        },
        sign: ear,
      },
      {
        id: 'find', say: `${a} walks there. Find ${a}.`, help: 'Stand still and see where the steps are.',
        done: () => dist(this.me, prey) < FOUND && clearLine(this.me, prey),
        sign: ear,
      },
      {
        id: 'hit', say: `Hit ${a}. Then run after ${a}.`, help: 'Get close first. A blow into the air makes you slow.', finger: 'Push the stick all the way. Get close, then hit.',
        begin: () => void (prey.hp = 3),
        keep: () => this.spare(prey, 1),
        done: () => prey.hp < 2,
        sign: () => on(prey, prey.hp < 3 ? 'run' : 'swipe'),
      },
      ...this.own(on, over),
      {
        id: 'search', say: `${a} hides in a bush. Pull ${a} out.`, help: 'Go to the bush. Look inside.',
        begin: () => void (prey.hp = 1),
        // They tremble in there until he comes, and nobody strikes them on the way: it is the bush that he learns now.
        keep: () => void (prey.hiding < 0 && prey.status === 'up' && (prey.safe = Math.max(prey.safe, 0.3))),
        done: () => prey.status === 'down',
        sign: () => {
          const bush = HIDING_SPOTS[prey.hiding];
          return bush && { at: { x: bush.x, y: bush.y + 1.7, z: bush.z }, picture: 'search', key: 'KeyE', reach: REACH };
        },
      },
      {
        id: 'guard', say: `Three hits. Now wait: ${b} comes to help.`, help: `Hit ${b}.`,
        done: () => this.struck,
        sign: () => on(friend, 'swipe'),
      },
      {
        id: 'floored', say: `${b} throws coconuts. Get up again.`, help: 'On the ground? Jump, again and again.',
        begin: () => { this.threw = this.now - THROWS + 2.5; this.misses = -1; },
        keep: () => { if (this.me.limp > 0) this.misses = -1; },
        done: () => this.rises && this.me.limp <= 0,
      },
      {
        id: 'boat', say: `${b} starts the boat. Nobody leaves me.`, help: `End of the pier. Hit ${b}.`,
        begin: () => void (w.engine = 0.3),
        done: () => this.struck,
        sign: () => on(friend, 'boat'),
      },
    ];
    return this.again ? all.filter((s) => !FIRST.includes(s.id)) : all;
  }

  /** What only this one can do. */
  private own(on: (p: Player, picture: string, more?: Partial<Sign>) => Sign | undefined, over: (at: Spot, picture: string) => Sign): Step[] {
    const { friend, spots } = this;
    const b = friend.name;
    const ready = () => this.me.trick <= 0;
    const trick = (picture: string): Sign => ({ at: { x: this.me.x, y: this.me.y + 2.6, z: this.me.z }, picture, ...(ready() && { key: 'KeyF' as const, reach: 9 }) });
    const gone = (guise: number) => () => {
      if (this.me.guise === guise) this.spent += TICK;
      return this.spent >= HIDDEN;
    };
    if (this.look === 'fisherman') return [
      { id: 'trick', say: 'The sea hides you. Go in.', help: 'Deeper. Until you are gone.', done: gone(SUNK), sign: () => ({ ...over(spots.sea, 'waves'), hurry: true }) },
      {
        id: 'hook', say: `There is ${b}, on the beach. Throw your hook.`, help: `Look at ${b}. Then throw. It flies far.`,
        begin: () => void (this.pulled = false), done: () => this.pulled, sign: () => on(friend, 'hook', { key: 'KeyF', reach: 12 }),
      },
    ];
    if (this.look === 'clown') return [
      { id: 'trick', say: 'Put on a friend\'s face.', help: 'Your own trick. Try it.', done: () => masked(this.me), sign: () => (masked(this.me) ? undefined : trick('mask')) },
      {
        id: 'greet', say: `${b} thinks you are a friend. Walk up. Hit.`, help: 'Not the face? Put it on again, then hit.',
        done: () => this.struck, sign: () => (this.disguised ? on(friend, 'swipe') : trick('mask')),
      },
    ];
    if (this.look === 'junkman') {
      const lies = () => posing(this.me);
      // The very part that the boat lacks now (lacks): that is what he turns into.
      const part = () => this.game.world.items.find(isPart)!.kind;
      const place = (): Sign => ({ at: { ...spots.lie, y: spots.lie.y + 2.1 }, picture: part(), ...(ready() && { key: 'KeyF' as const, reach: 3 }) });
      return [
        { id: 'trick', say: 'They need boat parts. Turn into a boat part.', help: 'Go to the sign. There, turn into a part.', done: () => lies() && dist(this.me, spots.lie) < PLACE, sign: () => (lies() ? undefined : place()) },
        {
          id: 'lure', say: `Do not move. ${b} grabs the ${part() === 'fuel can' ? 'can' : part()} and gets hurt.`, help: `Turn into a part again. ${b} comes to you.`,
          begin: () => void (this.taken = this.bent = 0),
          // First the hand on the part, then what it costs, and time to see both.
          done: () => this.taken > 0 && this.now - this.taken > HOLDS + COSTS,
          sign: () => (this.taken ? { at: lies() ? { x: this.me.x, y: this.me.y + 1.35, z: this.me.z } : { x: friend.x, y: friend.y + 1.5, z: friend.z }, picture: 'take', badge: 'no heart' }
            : lies() && (this.bent > 0 || dist(friend, this.me) < ARM) ? { at: { x: this.me.x, y: this.me.y + 1.35, z: this.me.z }, picture: 'take' } : lies() ? on(friend, 'take', { hurry: true }) : place()),
        },
        {
          id: 'leap', say: `Again. When ${b} stops, burst out and hit.`, help: `Turn into a part. Look at ${b}. Then hit.`,
          done: () => this.struck, sign: () => (lies() || this.disguised ? on(friend, 'swipe', { hurry: true }) : place()),
        },
      ];
    }
    return [
      { id: 'trick', say: 'Stand still between the plants. You are gone.', help: 'Into the green. Do not move.', done: gone(UNSEEN), sign: () => ({ ...over(spots.plants, 'hide'), hurry: true }) },
      { id: 'ambush', say: `Wait. ${b} walks past. Hit.`, help: `Into the green again. Let ${b} come close.`, done: () => this.struck, sign: () => (this.disguised ? on(friend, 'swipe') : over(spots.plants, 'hide')) },
      {
        id: 'snare', say: `Lay a trap in ${b}'s way.`, help: `Your own trick. ${b} will step in it.`,
        done: () => friend.snared > 0,
        sign: () => (this.snare ? { at: { x: this.snare.x, y: this.snare.y + 0.9, z: this.snare.z }, picture: 'snare' } : trick('snare')),
      },
    ];
  }

  private get snare() {
    return this.game.world.items.find((i) => i.kind === 'snare' && i.holder === ON_GROUND);
  }
  /** Gone, or in a borrowed face, or only just out of it. */
  private get disguised(): boolean {
    return this.now - this.hid < FROM_HIDING;
  }

  // --- For the session --------------------------------------------------------------------------------------------------

  override press(p: Player, input: Input): void {
    // Getting up by yourself, not lying there until it is over.
    if (p === this.me && p.limp > 0 && input.jump) this.rises = true;
  }

  override think(p: Player): Input {
    const body = this.legs.get(p);
    if (!body || p.status !== 'up') return idleInput(p.aim);
    if (this.free) return this.bots.think(p);
    Object.assign(body.orders, { to: undefined, look: undefined, use: false, stop: 0.8, run: false, panic: false });
    if (p === this.prey) this.runs(body);
    else this.helps(body);
    body.lost = false;
    return body.drive();
  }

  override tick(): void {
    // The base throws the events away that it does not know.
    this.pulled ||= this.game.events.some((e) => e.type === 'hook' && e.hit >= 0);
    if (!this.taken && this.game.events.some((e) => e.type === 'sound' && e.name === 'snap')) this.taken = this.now;
    super.tick();
  }

  protected override keep(): void {
    const { game, me, prey, friend, step } = this;
    const w = game.world;
    if (!this.free) this.bots.planner.tick();
    w.belly = 40;
    w.sailing = 0;
    if (step !== 'walk') w.killerWait = 0;
    game.totem.hot = 0.5;
    me.trick = Math.min(me.trick, TRICK_WAIT);
    // His gift would lie at his feet, and the big button would offer that instead of the blow.
    if (!this.free) for (const i of w.items) if (i.fake && i.holder === ON_GROUND) {
      game.physics.takeItem(i.id);
      i.holder = GONE;
    }
    if (masked(me) || posing(me) || me.guise === UNSEEN) this.hid = this.now;
    // It never leaves here. Whoever starts it has to begin again.
    if (w.engine > 0.94) w.engine = 0.35;
    if (step !== this.was) {
      this.was = step;
      this.spent = 0;
      this.struck = this.rises = false;
      if (friend.status === 'up' && !this.torn) friend.hp = 3;
      if (step !== 'boat') w.engine = 0;
      // They patched themselves up meanwhile, and there are two to play with again.
      if (!['guard', 'floored'].includes(step) && prey.status !== 'up') Object.assign(prey, { status: 'up', hp: 3, bleed: 0, hold: 0, safe: 2 });
    }
    this.lacks();
    if (step !== 'lure' || !posing(me)) [this.bent, this.beside] = [0, undefined];
    // Down on a knee, with both hands at it.
    else if (this.bent > 0) friend.hold = this.bent;
    if (this.free) return this.wakes();
    if (prey.status === 'down') prey.bleed = 30;
    // With nobody on their feet a match is over, so this one never falls. One heart is gone for a moment, and grows back.
    if (friend.hp >= 3) this.torn = false;
    else {
      const counts = ['greet', 'ambush', 'leap'].includes(step) ? this.disguised : step === 'boat' ? dist(friend, BOAT) < 14 : true;
      if (friend.safe > 2.5 && counts && !(this.torn && friend.hp === 1)) this.struck = true;
      // With a hand on the Junkman it is two at once, and that stays to be seen, also into the next step. It counts only once.
      this.torn = friend.hp === 1 && friend.safe > 0.5;
      friend.hp = friend.safe > 0.5 ? (this.torn ? 1 : 2) : 3;
    }
    // Their light would find the Hermit before he has struck once.
    prey.lantern = friend.lantern = !(this.look === 'hermit' && ['trick', 'ambush'].includes(step));
    // Both hands at the part, and nothing else in them.
    if (this.bent > 0) friend.lantern = false;
    if (this.bent > BENDS) {
      if (!this.taken) game.events.push({ type: 'sound', name: 'snap', x: me.x, z: me.z });
      this.taken ||= this.now;
      friend.hp = 1;
    }
    // Before he hunts the first one nobody loses anything.
    if (['walk', 'hear', 'find'].includes(step)) prey.hp = 3;
    // Nor while he learns his trick: the last heart is for the bush.
    if (!this.free && !FIRST.includes(step)) prey.hp = Math.max(prey.hp, 2);
  }

  /** While the Junkman learns his trick the boat lacks a part, or there would be none for him to be. It lies far from him, where nobody goes. */
  private lacks(): void {
    if (this.look !== 'junkman') return;
    const { game, me } = this;
    const part = game.world.items.find(isPart)!;
    const now = !this.free && !FIRST.includes(this.step) && this.step !== 'boat';
    if (!now) {
      if (part.holder !== ON_GROUND || this.free) return;
      game.physics.takeItem(part.id);
      part.holder = IN_BOAT;
    } else if (!posing(me) && (part.holder !== ON_GROUND || dist(part, me) < APART)) {
      this.lay(part.id, [clear(-75, 0), clear(-30, 60), clear(-30, -60)].sort((a, b) => dist(b, me) - dist(a, me))[0]);
    }
  }

  /** No more than one lesson's worth of hits while its line is still read. */
  private spare(p: Player, hp: number): void {
    if (p.hp <= hp) p.safe = Math.max(p.safe, 0.3);
  }

  // --- The one he hunts ------------------------------------------------------------------------------------------------

  private runs(body: Body): void {
    const { prey, me, step, spots } = this;
    const o = body.orders;
    if (step === 'search') {
      if (prey.hiding >= 0) return;
      const bush = HIDING_SPOTS.filter((h) => h.kind === 'bush').map((h) => ({ h, d: dist(h, prey) })).sort((a, b) => a.d - b.d)[0].h;
      Object.assign(o, { to: bush, stop: 1.1, run: true });
      if (reach(prey, bush) < 1.6) o.press.push('tapUse');
      return;
    }
    // In bursts: whoever is new to it has to be able to catch up.
    if (step === 'hit' && prey.hp < 3) return void Object.assign(o, { to: this.apart(prey), stop: 1, panic: true, run: dist(prey, me) < 13 && this.now % 2 < 1.1 });
    if (dist(prey, this.toA ? spots.walkA : spots.walkB) < 1.4) this.toA = !this.toA;
    Object.assign(o, { to: this.toA ? spots.walkA : spots.walkB, stop: 1 });
  }

  /** Where to run from him without leaving the beach. */
  private apart(p: Player): Spot {
    const { walkA, walkB, plants, start, wood } = this.spots;
    const much = (s: Spot) => dist(s, this.me) - dist(s, p) * 0.8 - (dist(s, p) < 3 ? 50 : 0);
    return [walkA, walkB, plants, start, wood].sort((a, b) => much(b) - much(a))[0];
  }

  // --- The one who helps -----------------------------------------------------------------------------------------------

  private helps(body: Body): void {
    const { friend, prey, me, step, spots } = this;
    const o = body.orders;
    const go = (to: Vec2, stop = 0.8, run = false) => Object.assign(o, { to, stop, run });
    if (step === 'guard') {
      go(prey, 1.3, dist(friend, prey) > 8);
      if (!body.arrived() || prey.heldBy >= 0) return;
      if (friend.hold > HELPS) this.looksRound = this.now + LOOKS;
      const looks = this.now < this.looksRound;
      o.look = angleTo(friend, looks ? me : prey);
      o.use = !looks;
    } else if (step === 'floored') this.throws(body);
    else if (step === 'trick' && this.look === 'fisherman' || step === 'hook') {
      go(spots.shore, 0.6);
      if (body.arrived()) o.look = angleTo(friend, me);
    } else if (step === 'greet') {
      // To a face they know they turn round. From the clown himself they step back.
      if (!this.disguised && dist(friend, me) < 6) go(this.apart(friend), 1, true);
      else o.look = angleTo(friend, me);
    } else if (step === 'ambush') {
      // Up and down, close by the place where he stands and cannot be seen.
      const a = angleTo(me, spots.walkB) + (this.toA ? 1 : -1) * 1.3;
      const past = { x: me.x + Math.sin(a) * 4, z: me.z + Math.cos(a) * 4 };
      if (!this.disguised) return void go(spots.walkB);
      if (dist(friend, past) < 1.6) this.toA = !this.toA;
      go(past);
    } else if (step === 'lure' && posing(me)) {
      // Beside it as he sees it, or the part would hide their hands.
      // The place is chosen once: he may look about meanwhile.
      this.beside ??= dist(friend, me) < 2.4 ? { x: me.x - Math.cos(me.aim) * 0.75, z: me.z + Math.sin(me.aim) * 0.75 } : undefined;
      go(this.beside ?? me, 0.3);
      if (dist(friend, me) > 1.6 || friend.speed > 0.6) return;
      o.to = undefined;
      o.look = angleTo(friend, me);
      if (reach(friend, me) < REACH * 0.8 && Math.abs(Math.sin(o.look - friend.aim)) < 0.4) this.bent += TICK;
      if (this.bent > BENDS + HOLDS) {
        // The same two hearts, not two more.
        friend.hp = 3;
        o.press.push('tapUse');
      }
    } else if (step === 'leap' && (posing(me) || this.disguised)) {
      // Close enough to be caught, and never a hand on it.
      go(me, 2.6);
      if (dist(friend, me) < 4) o.look = angleTo(friend, me);
    } else if (step === 'snare' && this.snare) go(this.snare, 0.1);
    else if (step === 'boat') {
      go(pierPoint(21), 1, true);
      o.use = dist(friend, BOAT) < BOAT_REACH - 0.4;
    } else go(this.look !== 'fisherman' && ['trick', 'snare', 'lure', 'leap'].includes(step) ? spots.walkB : pierPoint(14, 0.8), 1);
  }

  /** Until he has lain there once and got up by himself, also with him at their heels. Till the next one they keep away. */
  private throws(body: Body): void {
    const { friend, me } = this;
    const o = body.orders;
    const far = dist(friend, me);
    const due = this.now - this.threw > THROWS && me.limp <= 0;
    // Round a tree, and nearer after every miss: from the same place the next one would miss as well.
    if (!clearLine(friend, me)) return void Object.assign(o, { to: me, stop: 2, run: true });
    const from = Math.max(2.5, 11 - 3 * Math.max(0, this.misses));
    if (far > from) return void Object.assign(o, { to: me, stop: from - 1.5, run: true });
    if (!due && this.misses < 1 && far < 7) return void Object.assign(o, { to: this.apart(friend), stop: 1, run: true });
    const look = angleTo(friend, me);
    Object.assign(o, { look, panic: true });
    if (!due || Math.abs(Math.atan2(Math.sin(look - friend.aim), Math.cos(look - friend.aim))) > 0.08) return;
    friend.food = 1;
    this.threw = this.now;
    this.misses++;
    o.press.push('feed');
  }

  // --- After the last step ---------------------------------------------------------------------------------------------------

  /** The real computer friends take over, with something to do. Nobody stays dead, and it never ends. */
  private wakes(): void {
    const { prey, friend, game, fell } = this;
    const both = [prey, friend];
    for (const p of both) {
      if (p.status === 'up') { fell.delete(p); continue; }
      const since = fell.get(p) ?? this.now;
      fell.set(p, since);
      // Before the other one can fall too, this one is back.
      const last = both.some((q) => q !== p && q.status === 'up' && q.hp < 2);
      if (p.status === 'down' && !last && this.now - since < 25) continue;
      Object.assign(p, { status: 'up', hp: 3, bleed: 0, hold: 0, safe: 3, limp: 0 });
      this.stand(p, [clear(-30, 6), clear(-6, 7), clear(-8, -8)].sort((a, b) => dist(b, this.me) - dist(a, this.me))[0]);
      fell.delete(p);
    }
    if (this.scattered && !(game.boatReady() && game.world.engine > 0.9)) return;
    // The parts lie about on the beach again.
    this.scattered = true;
    game.world.engine = 0;
    game.world.items.filter(isPart).forEach((i, n) => {
      i.stuck = 0;
      for (const p of game.world.players) if (p.carry === i.id) p.carry = -1;
      this.lay(i.id, [clear(-24, -10), clear(-14, 9), clear(-32, 10)][n % 3]);
    });
  }

  // --- Hands ------------------------------------------------------------------------------------------------------------------

  private stand(p: Player, at: Spot): void {
    Object.assign(p, { x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, hiding: -1, grounded: true, pose: Pose.stand, poseTime: 0 });
  }

  private lay(id: number, at: Spot): void {
    const { physics, world } = this.game;
    physics.takeItem(id);
    Object.assign(world.items[id], { holder: ON_GROUND, hot: 0, lost: 0, x: at.x, y: at.y + 0.1, z: at.z });
    physics.placeItem(id, at.x, at.y + 0.1, at.z);
  }
}

const ground = (p: Vec2) => floorAt(p.x, p.z, landHeight(p.x, p.z) + 0.5, 0.3).y;
/** Open, dry, and not so close to a hiding place that E could mean two things. */
const safe = (p: Vec2) => open(p) && landHeight(p.x, p.z) > 0.35 && HIDING_SPOTS.every((h) => dist(h, p) > REACH + 0.5);
/** Green enough all round, so that half a step beside it he is gone as well. */
const thick = (p: Vec2) => lush(p) && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => lush({ x: p.x + Math.sin(k * 0.785) * 0.8, z: p.z + Math.cos(k * 0.785) * 0.8 }));
function near(at: Vec2, fine: (p: Vec2) => boolean): Spot {
  for (let r = 0; r < 14; r += 0.6) {
    for (let k = 0; k < 12; k++) {
      const p = { x: at.x + Math.sin(k * 0.524) * r, z: at.z + Math.cos(k * 0.524) * r };
      if (fine(p)) return { ...p, y: ground(p) };
      if (!r) break;
    }
  }
  return { ...at, y: ground(at) };
}
/** Clear ground, measured from the foot of the pier: `out` to sea, `side` across. */
const clear = (out: number, side: number) => near(pierPoint(out, side), safe);

export const KILLER: ChapterCard = {
  id: 'killer',
  title: 'Killer',
  map: FIRST_MAP,
  size: FIRST_SIZE,
  picks: ['fisherman', 'clown', 'hermit', 'junkman'],
  seats: (me) => {
    const free = [0, 1, 2, 3, 4, 5, 6, 7].filter((l) => l !== me.look % 8);
    const names = ['Gary', 'Linda', 'Kevin'].filter((n) => n !== me.name);
    return [{ ...me, bot: false, wants: 'killer' }, ...[0, 1].map((i): Seat => ({ name: names[i], bot: true, look: free[i * 3], wants: 'survivor' }))];
  },
  open: (game, bots, pick, end) => new Killer(game, bots, pick, end),
};
