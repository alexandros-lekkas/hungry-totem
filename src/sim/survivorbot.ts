/** How computer survivors, and the traitor among them, spend a night on the island. */
import { spared } from './prizes';
import { isGadget, pocketOf } from './gadgets';
import { useOf } from './uses';
import { ABOARD, AT_HAND, BITE, BOAT_REACH, CAST_OFF, IN_BOAT, ON_GROUND, isFood, isJammed, isPart, nearestSpot, needed, sailTime, type GameEvent, type Item, type Player } from './game';
import { BOAT, DECOR, HELM, HIDING_SPOTS, LOCKS, PIER_SIZE, PLACES, SPOTS, clamp, clearLine, dist, pierPoint, shoreRadius, storey, type Vec2 } from './island';
import { Pose, angleBetween, reach, RUNS, runs } from './move';
import { HIMSELF, SUNK, UNSEEN, WATCHED, decoyOf, isOneTooMany, lightOf, posing } from './gimmick';
import { lying, mealFor } from './meal';
import { clearWalk, open } from './path';
import { HOLDS, perchOf } from './trees';
import { Body, angleTo, type Goal } from './botbody';
import type { Bots, Brain, Haunt } from './bots';
import { nearestFirst } from './killerbot';
import { Fixer } from './fixerbot';
import { isKnot } from './knots';
import { Cracker } from './vaultbot';
import { fanOf, type Fan } from './twists/fans';
import { Gunner } from './gunnerbot';
import { Flyer } from './balloonbot';
import { Sapper } from './powderbot';
import { SIGN_SEEN, Tracker } from './trackerbot';
import { MOVED } from './bored';
import { cannonFor, lit } from './cannon';
import { theGun } from './shot';
import { nooseAhead } from './noose';
import { Deal, OFFER_TIME, isAsked, listener } from './weight';

type Job =
  | { do: 'explore'; haunt: Haunt; route: Vec2[]; pause: number }
  | { do: 'fetch'; item: number; shown: number }
  | { do: 'deliver' }
  | { do: 'free'; item: number }
  | { do: 'crack'; item: number }
  | { do: 'trail'; nest: number }
  | { do: 'wait'; until: number }
  | { do: 'boat' }
  | { do: 'night' }
  | { do: 'fly' }
  | { do: 'rescue'; who: number }
  | { do: 'feed' }
  | { do: 'follow'; who: number; /** Up or down to them. */ loft?: boolean; until: number; side: number; at?: Vec2; still: number; far?: number }
  | { do: 'lead'; who: number; item: number; until: number }
  /** Near a friend who hides: into a place of its own, or looking out from a few steps away. */
  | { do: 'cover'; who: number; until: number; spot: number; to: Goal; next: number; tries?: number }
  | { do: 'rob'; until: number }
  | { do: 'stash'; to: Vec2; until: number }
  /** `unsure`: only going by the mark. */
  | { do: 'catch'; who: number; until: number; unsure?: boolean }
  | { do: 'confess'; who: number; until: number };

interface Threat extends Vec2 {
  y: number;
  vx: number;
  vz: number;
  aim: number;
  seen: number;
}

const FAR = 999;
/** Errands nobody drops halfway for another errand. */
const SMALL = new Set(['explore', 'follow', 'feed']);

export class SurvivorBrain implements Brain {
  readonly body: Body;
  private readonly fixer: Fixer;
  private gunner: Gunner;
  private readonly sapper: Sapper;
  private readonly cracker: Cracker;
  private readonly tracker: Tracker;
  readonly fan?: Fan;
  private readonly flyer: Flyer;
  job?: Job;
  /** What it is up to, for the test bench. */
  mood = 'new';
  // Who they are.
  private nerve: number;
  private calm: number;
  private social: number;
  private greedy: number;
  // What they know.
  private threat?: Threat;
  private notice = 0;
  private known = new Map<number, { x: number; z: number; y: number }>();
  private banned = new Map<string, number>();
  private visited = new Map<Haunt, number>();
  private fallen = new Map<number, Vec2 & { y: number }>();
  // What they are in the middle of.
  private startled = 0;
  private fleeing = false;
  private hearts = 3;
  /** When it last got hurt. */
  private hurt = -99;
  /** It was dragged out of a hiding place. No more of those until then. */
  private exposed = 0;
  private jobFrom = 0;
  /** Rubbing its eyes until then. */
  private dozy = -1;
  /** Did something for the others, so a traitor has a good name to lose. */
  private useful = false;
  private boldUntil = 0;
  private shyUntil = 0;
  private helpUntil = -99;
  /** On its own with nothing to show for it since then. */
  private aloneSince = 0;
  private lurking = 0;
  /** When it put the last part down for somebody else to fit. */
  private offered = 0;
  private refuge?: { to: Goal; until: number; spot: number };
  private lookBack = 0;
  private breath = 0;
  private hid = 0;
  private patience = 0;
  private uneasy = 0;
  private uneasyNext = 0;
  private lampBack = 0;
  /** Birds went up there: he has run past. */
  private rumour?: { at: Vec2; until: number };
  private throwNext = 0;
  private windup = false;
  private gaze = 0;
  private gazeTime = 0;
  private tipped?: { place: Vec2; until: number; /** Everybody was told, so it is worth the way. */ all?: boolean };
  /** The last flight of moths it has made up its mind about. */
  private flight = -1;
  private totemSince = -99;
  private totemNext = 0;
  private followNext: number;
  /** It takes people a while to see what the marks on the ground are for. */
  private trailFrom: number;
  private greeted = 0;
  private boatSince = -1;
  // The traitor's side of things.
  private turn: number;
  private robNext = 0;
  private hopNext = 0;
  private robbed = -99;
  private harm = 0;
  /** How long it thinks about the totem's offer. */
  private ponder = 0;
  /** Has signed, how often it was helped up since, and whether it would rather not have. */
  private signed = false;
  private pitied = 0;
  private sorry = false;
  /** No more suspicions until then. */
  private doubts = 0;
  // What everyone can see on the screen.
  private fitted = 0;
  private alarm = 0;
  private readonly wise = new Map<number, boolean>();
  /** The rope loop they mean to undo, and until when. */
  private loop = { id: -1, until: 0 };

  constructor(private bots: Bots, private p: Player) {
    const { rng } = bots;
    this.body = new Body(bots.game, bots.planner, rng, p, 0.8 + rng() * 0.45);
    this.fixer = new Fixer(bots, p, this.body, this.known);
    this.cracker = new Cracker(bots, p, this.body, this.known);
    this.tracker = new Tracker(bots, p, this.body, this.known);
    this.nerve = rng();
    this.calm = rng();
    this.gunner = new Gunner(bots, p, this.body, this.known, this.calm);
    this.sapper = new Sapper(bots, p, this.body, this.calm);
    this.social = rng();
    this.greedy = rng();
    this.fan = fanOf(bots, p, this.body, this.greedy);
    this.flyer = new Flyer(bots, p, this.body, this.greedy, this.social);
    this.followNext = 15 + rng() * 40;
    this.turn = 60 + rng() * 70;
    this.trailFrom = 35 + rng() * 110;
  }

  private get now() {
    return this.bots.now;
  }
  private get world() {
    return this.bots.game.world;
  }
  private get o() {
    return this.body.orders;
  }

  /** Whose flare it saw, until it finds the time to go. */
  private called?: { who: number; until: number };
  hear(e: GameEvent): void {
    if (e.type === 'tip' && e.to === this.p.id) {
      // The totem names a place. It lies more when it is hungry, and people learn to doubt it.
      if (!/fuel can|battery|propeller/i.test(e.text)) return;
      const all = e.text.toLowerCase().includes(this.bots.game.helped?.kind ?? '-');
      const place = (all && e.place === 'locked house' ? LOCKS[0] : undefined) ?? PLACES.find((q) => q.name === e.place || e.text.includes(q.name));
      if (place && this.bots.chance(0.8)) this.tipped = { place, until: this.now + (all ? 120 : 90), all };
    } else if (e.type === 'ping' && e.why === 'redstar') {
      // A red star over a friend: come here. Not everybody does.
      const flare = this.world.items.find((i) => i.kind === 'flare' && i.stuck > 0 && dist(i, e) < 3);
      if (flare && flare.thrower !== this.p.id && dist(e, this.p) < 140 && this.bots.chance(0.35 + this.social * 0.5)) this.called = { who: flare.thrower, until: this.now + 25 };
    } else if (e.type === 'ping' && e.why === 'flare') {
      // Somebody up there has seen him.
      if (dist(e, this.p) < 45 && !(this.threat && this.now - this.threat.seen < 4)) this.threat = { x: e.x, z: e.z, y: this.p.y, vx: 0, vz: 0, aim: 0, seen: this.now };
    } else if (e.type === 'ping' && e.why === 'boat') {
      // The boat makes a noise, and one part fewer is in it: someone just took it.
      const fitted = this.world.items.filter((i) => i.holder === IN_BOAT).length;
      if (fitted < this.fitted) this.alarm = this.now + 24;
      this.fitted = fitted;
    } else if (e.type === 'sound' && e.name === 'flock') {
      const d = dist(e, this.p);
      if (d < 150 && this.bots.chance(0.75)) this.rumour = { at: { x: e.x, z: e.z }, until: this.now + 30 };
    } else if (e.type === 'sound' && (e.name === 'hit' || e.name === 'swing') && dist(e, this.p) < 14 && dist(e, this.p) > 3) {
      this.uneasyNext = Math.min(this.uneasyNext, this.now);
    }
  }

  think(): void {
    const { p, o, world } = this;
    o.use = false;
    o.look = undefined;
    o.shun = undefined;
    // From within it there is no way round, only away.
    const { rumour } = this;
    o.round = rumour && this.now < rumour.until && dist(p, rumour.at) > 25 ? rumour.at : undefined;
    o.panic = false;
    o.pitch = 0;
    o.grab = false;
    if (world.phase !== 'play') {
      this.body.halt();
      this.mood = 'waking';
      this.lookAbout(1.3, 1.2);
      return;
    }
    if (this.dozy < 0) this.dozy = this.now + this.bots.rng() ** 2 * 6;
    this.watch();
    this.consider();
    if (this.now < this.dozy && this.heartbeat() <= 0) {
      this.body.halt();
      return this.lookAbout(1.6, 0.9);
    }
    this.lamp();
    if (p.hiding >= 0) return this.hidden();
    if (p.seat) {
      this.mood = 'in the basket';
      return this.flyer.aboard(this.heartbeat());
    }
    if (p.pose >= Pose.barrel) {
      // Whoever sat in it has left the match to the computer: off it goes, away from him.
      this.mood = 'in the cannon';
      this.body.halt();
      if (this.threat) o.look = angleTo(p, this.threat) + Math.PI;
      if (p.pose === Pose.barrel && !lit(world) && p.poseTime > 1.5) o.press.push('tapUse');
      return;
    }
    if (this.sapper.flees()) return void (this.mood = 'powder');
    const cage = this.cracker.trapped();
    const prize = this.heartbeat() <= 0 ? this.cracker.prize(cage) : undefined;
    if (prize && this.allowed(`fetch${prize.id}`)) {
      this.known.set(prize.id, { x: prize.x, y: prize.y, z: prize.z });
      if (this.job?.do !== 'fetch' || this.job.item !== prize.id) this.job = { do: 'fetch', item: prize.id, shown: 0 };
    } else if (cage >= 0) {
      this.mood = 'shut in';
      return this.cracker.escape(cage);
    }
    if (this.gunner.shoots(this.guess(), this.threat ? this.now - this.threat.seen : 99, this.wicked())) return void (this.mood = 'aim');
    if (this.feedsHim()) return void (this.mood = 'feeds him');
    if (this.danger()) return;
    if (this.untie() || this.sparks() || this.unloop()) return;
    if (p.role !== 'traitor' && this.share()) return;
    if (this.wary()) return;
    if (this.bait()) return;
    if (this.cracker.aside()) return void (this.mood = 'looks on');
    if (p.role === 'traitor') this.whisper();
    this.pocket();
    if (this.gunner.loads(this.heartbeat() <= 0 && world.sailing <= 0)) return void (this.mood = 'load');
    if (this.sapper.opens(this.known, this.heartbeat() <= 0 && world.sailing <= 0)) return void (this.mood = 'powder');
    this.work();
  }

  /** What is in the pocket, when its moment has come (uses.ts). Not somebody else's, whose person is only away. */
  private pocket(): void {
    const { p, world, bots } = this;
    const item = bots.minded.has(p.id) ? undefined : pocketOf(world, p);
    const how = { near: this.heartbeat(), unseen: this.threat ? this.now - this.threat.seen : 99, chance: (n: number) => bots.chance(n) };
    if (item && useOf(item.kind)?.bot?.(world, p, how)) this.o.press.push('gadget');
  }

  private laid = -1;
  /** He lies there and the totem is in its arms: to him, and in with him. Not everybody dares, and a traitor looks on. */
  private feedsHim(): boolean {
    const { p, o, world } = this;
    const k = world.items[p.carry]?.kind === 'totem' && p.role === 'survivor' ? lying(world) : undefined;
    if (!k || dist(p, k) > 9 || p.limp > 0) { this.laid = -1; return false; }
    if (this.laid < 0) this.laid = this.now + 0.3 + this.bots.rng() * 0.6 + (this.nerve < 0.25 ? 9 : 0);
    // What is left of his nap, and the way there.
    if (this.laid > this.now + 1 || dist(p, k) - 2.5 > k.limp * 6) return false;
    o.panic = true;
    o.look = angleTo(p, k);
    // A moment to understand what has happened.
    if (this.now < this.laid) {
      this.body.halt();
      return true;
    }
    o.to = k;
    o.stop = 1.2;
    o.run = true;
    if (mealFor(world, p)) o.press.push('tapUse');
    return true;
  }

  /** A traitor with a musket, a friend close to the killer, and the best excuse there is. */
  private wicked(): boolean {
    return this.p.role === 'traitor' && !this.p.caught && this.due;
  }

  // --- Eyes, ears and memory -----------------------------------------------------------

  private get killer(): Player | undefined {
    const k = this.bots.game.killer;
    return k && k.status === 'up' && !this.fooled(k) ? k : undefined;
  }

  private guise = HIMSELF;
  /** Seen through until then. */
  private onto = 0;
  private doubt = 0;
  /** A friend with no name who squeaks, a bush that was empty a moment ago. It takes a while to see it. */
  private fooled(k: Player): boolean {
    const now = k.guise ?? HIMSELF;
    if (now !== this.guise) {
      // Nobody is fooled who watched him do it.
      const watched = (!!this.threat && this.now - this.threat.seen < 1.2) || this.bots.sees(this.p, k, 20, 0.9);
      this.onto = watched ? this.now + (now === UNSEEN ? WATCHED : 20) : 0;
      this.doubt = 0;
      this.guise = now;
      this.lure = undefined;
    }
    if (now === HIMSELF || this.now < this.onto) return false;
    const d = dist(k, this.p);
    if (now === SUNK) return d > 9 || !this.bots.sees(this.p, k, 9, 0.9);
    if (now === UNSEEN || posing(k)) return true;
    if (this.now !== this.asked && d < 9 && this.bots.sees(this.p, k, 9, 1)) this.doubt += 0.1 * (0.6 + this.calm);
    this.asked = this.now;
    if (this.doubt > 3) this.onto = this.now + 20;
    return true;
  }
  private asked = -1;

  /** What it makes of a thing that lies there too handily: not close enough yet, or it wants it, leaves it, or kicks it first. */
  private lure?: 'want' | 'leave' | 'kick';
  private lured = 0;
  /** The Junkman lies there. It sees a part, and may hear it rattle once it is near. */
  private bait(): boolean {
    const { p, o, bots } = this;
    const thing = decoyOf(this.world);
    if (!thing || p.role === 'killer' || this.now < this.onto || p.carry >= 0 || p.grip >= 0 || !bots.game.canTake(p, thing)) return false;
    const d = dist(p, thing);
    if (!this.lure) {
      // From further off it is the light it sees, like that over any other part (trackerbot.ts).
      const light = lightOf(this.world);
      if (!bots.sees(p, thing, isPart(thing) ? 21 : 12, 1)
        && !(light && d < SIGN_SEEN && !bots.claimed('trail lure', p.id) && bots.sees(p, { ...light, y: light.y + 5 }, SIGN_SEEN, 0.8) && bots.chance(0.12))) return false;
      [this.lure, this.lured] = ['want', this.now];
      this.wits = bots.chance(0.25 + this.calm * 0.4);
      // Some see it at once, others only when they already bend down.
      this.sharp = bots.range(2.6, 7);
    }
    bots.claim('trail lure', p.id, 3);
    // Near enough to see it breathe, or they know who has the real one.
    if (this.wits && this.lure === 'want' && (d < this.sharp || isOneTooMany(this.world))) this.lure = this.nerve > 0.55 ? 'kick' : 'leave';
    if (this.lure === 'leave' || this.now - this.lured > 25) {
      // They know him now, and keep away.
      this.onto = this.now + 20;
      return false;
    }
    this.mood = 'bait';
    o.to = { x: thing.x, z: thing.z, y: thing.y };
    o.stop = this.lure === 'kick' ? 1.15 : 1.3;
    o.run = d > 15 && p.stamina > 45;
    if (d > 3) return true;
    o.look = angleTo(p, thing);
    if (Math.abs(angleBetween(p.aim, o.look)) > 0.5) return true;
    if (this.lure === 'kick') {
      if (d < 1.6) o.press.push('act');
    } else if (reach(p, thing) < 1.75) {
      this.body.halt();
      o.press.push('tapUse');
    }
    return true;
  }
  private wits = false;
  private sharp = 7;

  /** The pounding heart everyone gets when the killer is near. It says how close, not where. */
  private heartbeat(): number {
    const k = this.killer;
    return k && this.world.killerWait <= 0 ? Math.max(0, 1 - dist(k, this.p) / 22) : 0;
  }

  private watch(): void {
    const { p, bots } = this;
    const k = this.killer;
    // The ground has him, all over the island one can hear it. Whatever he was guarding is free for a while.
    if (k && k.under > 0 && k.under < MOVED && this.threat) {
      this.threat = undefined;
      this.notice = 0;
      this.fleeing = false;
    }
    if (k) {
      const d = dist(p, k);
      const sharp = !!this.threat && this.now - this.threat.seen < 2;
      // Nor through the floor of an upstairs.
      if ((d < 2 && Math.abs(k.y - p.y) < 1.8) || bots.sees(p, k, 34, sharp ? 1.5 : 1)) {
        this.notice += sharp ? 1 : 0.1 * clamp(20 / Math.max(d, 3), 0.7, 5) * (0.7 + this.calm * 0.5);
        if (this.notice >= 1) this.threat = { x: k.x, z: k.z, y: k.y, vx: k.vx, vz: k.vz, aim: k.aim, seen: this.now };
      } else {
        this.notice = Math.max(0, Math.min(1, this.notice) - 0.04);
        // Boots behind you, and you can hear from which side.
        if (this.world.killerWait <= 0 && k.grounded && d < (runs(k) ? 13 : k.speed > 1.5 ? 7.5 : 0) && bots.chance(0.1 + this.calm * 0.1)) {
          this.notice = 1;
          const off = d * 0.15;
          this.threat = { x: k.x + bots.range(-off, off), z: k.z + bots.range(-off, off), y: k.y, vx: k.vx, vz: k.vz, aim: k.aim, seen: this.now };
        }
      }
      if (p.hp < this.hearts && d < 14) {
        // That hurt. Whatever it was doing can wait.
        this.hurt = this.now;
        this.notice = 1;
        this.threat = { x: k.x, z: k.z, y: k.y, vx: k.vx, vz: k.vz, aim: k.aim, seen: this.now };
        if (this.now - this.hid < 25) this.exposed = this.now + 80;
        if (!this.fleeing) {
          this.fleeing = true;
          this.refuge = undefined;
          this.breath = 0;
          this.startled = this.now;
          this.lookBack = this.now + 1 + bots.rng();
        }
      }
    }
    this.hearts = p.hp;
    for (const i of this.world.items) {
      const seenAt = this.known.get(i.id);
      if (i.holder === ON_GROUND && i.lost <= 0) {
        const far = isPart(i) ? 21 : i.kind === 'totem' ? 24 : i.kind === 'musket' ? 20 : 12;
        if (reach(p, i) < 1.8 || bots.sees(p, i, far, 1)) {
          this.known.set(i.id, { x: i.x, z: i.z, y: i.y });
          continue;
        }
      }
      // It is not where it was.
      if (seenAt && dist(seenAt, p) < 7 && dist(seenAt, i) + (i.holder === ON_GROUND ? 0 : FAR) > 2.5 && bots.sees(p, seenAt, 7, 1.2)) this.known.delete(i.id);
      if (i.holder === IN_BOAT) this.known.delete(i.id);
    }
    for (const i of this.world.items) {
      if (i.kind !== 'snare' && !i.fake) continue;
      if (i.holder !== ON_GROUND) {
        this.wise.delete(i.id);
        this.body.minding.delete(i.id);
      }
      if (i.holder !== ON_GROUND || dist(i, p) > 6) continue;
      // Some people look where they put their feet.
      if (!this.wise.has(i.id) && bots.sees(p, i, 5, 0.8)) {
        const wise = bots.chance(0.3 + this.calm * 0.45);
        this.wise.set(i.id, wise);
        if (wise) this.body.minding.add(i.id);
        if (wise) this.ban(`fetch${i.id}`, 60);
      }
    }
    // A young tree bent down to the road says enough to whoever knows it.
    this.world.nooses?.forEach((n, i) => {
      const id = -1 - i;
      if (n.off) this.body.minding.delete(id);
      else if (!this.wise.has(id) && dist(n, p) < 6 && bots.sees(p, n, 5, 0.8)) {
        this.wise.set(id, bots.chance(0.3 + this.calm * 0.45));
        if (this.wise.get(id)) {
          this.body.minding.add(id);
          // Some let the tree up for whoever comes after them.
          if (bots.chance(0.4)) this.loop = { id: i, until: this.now + 8 };
        }
      }
    });
    // The totem is on everyone's map, and so are the parts under a blood moon.
    for (const i of this.world.items) {
      if (i.holder === ON_GROUND && i.lost <= 0 && (i.kind === 'totem' || (this.world.bloodMoon && isPart(i)))) this.known.set(i.id, { x: i.x, z: i.z, y: i.y });
    }
    for (const q of this.world.players) {
      if (q === p) continue;
      if (q.status !== 'down') this.fallen.delete(q.id);
      // The screen marks a friend who is down.
      else this.fallen.set(q.id, { x: q.x, z: q.z, y: q.y });
      // People standing together tell each other what they found.
      if (q.status === 'up' && q.role !== 'killer' && dist(q, p) < 7 && this.now % 2 < 0.11) {
        const friend = this.bots.mind(q.id);
        if (friend instanceof SurvivorBrain && friend.p.role === 'survivor') for (const [id, at] of friend.known) if (isPart(this.world.items[id]) &&!this.known.has(id)) this.known.set(id, at);
      }
    }
  }

  private guess(): Threat | undefined {
    const t = this.threat;
    if (!t) return undefined;
    const gone = Math.min(this.now - t.seen, 1.6);
    return { ...t, x: t.x + t.vx * gone, z: t.z + t.vz * gone };
  }

  /** Lantern out while hunted. Light again once it has been quiet for a bit. */
  private lamp(): void {
    const { p } = this;
    const t = this.threat;
    const hot = t && this.now - t.seen < 3;
    if (hot || p.hiding >= 0) this.lampBack = this.now + 3 + this.calm * 5;
    const want = this.now > this.lampBack && this.heartbeat() < 0.3;
    // Not everyone thinks of it straight away.
    if (p.lantern !== want && this.bots.chance(want ? 0.1 : 0.04 + this.calm * 0.12)) this.o.press.push('lantern');
  }

  // --- Danger ----------------------------------------------------------------------------

  private danger(): boolean {
    const { p, o, bots } = this;
    const k = this.killer;
    const t = this.guess();
    if (!k || !t) return false;
    const gone = this.now - t.seen;
    const d = dist(p, t);
    const helpless = k.limp > 0.8 || k.stun > 0.8 || this.world.killerWait > 2;
    const closing = (t.vx * (p.x - t.x) + t.vz * (p.z - t.z)) / Math.max(d, 1);
    const facing = Math.abs(angleBetween(t.aim, angleTo(t, p))) < 0.6;
    const after = facing && closing > 2;
    // The boat goes in a moment. Nothing matters more than being on it.
    const { sailing } = this.world;
    const toBoat = dist(p, BOAT);
    const lastCall = sailing < 6 + toBoat / 4.5 && (d > 5 || sailing < 2 + toBoat / 5.5);
    const aboard = toBoat < 6 && (sailing < 12 || (d > 9 && this.now - this.hurt > 5));
    // Whichever it is, stay with it for a moment.
    const bold = this.now < this.boldUntil ? d > 2.4 : (lastCall || aboard) && (this.now > this.shyUntil || sailing < 2 + toBoat / 5.5);
    if (sailing > 0 && !(p.role === 'traitor' && this.due) && bold) {
      if (this.now > this.boldUntil) this.boldUntil = this.now + 3;
      this.fleeing = false;
      if (toBoat < 6 && p.food > 0) this.lob(t, d, gone);
      return false;
    }
    if (this.fleeing) {
      // Keep going until it has been quiet for a while.
      if (gone > 3 + this.calm * 2.5 && this.heartbeat() < 0.45) return this.rest();
      if (gone < 0.5 && d > 26 && !after) return this.rest();
    } else {
      // One heart left makes anyone jumpy.
      // Nobody walks up to it either, whatever lies behind it.
      const towards = p.speed > 1 && Math.abs(angleBetween(this.body.wayTo, angleTo(p, t))) < 0.9;
      const scare = helpless ? 4 : (after ? 21 : facing ? 16 : 11.5) - this.nerve * 4 + (3 - p.hp) * 1.5 + (towards ? 4 : 0);
      // Out of sight, but the heart says it is right here and it was seen a moment ago.
      const beat = this.heartbeat();
      const near = gone > 1.5 && gone < 8 && beat > 0.5 ? (1 - beat) * 22 : gone > 1.5 ? FAR : d;
      if (near > scare) return this.distract(t, d, gone);
      this.fleeing = true;
      this.shyUntil = this.now + 3;
      this.refuge = undefined;
      this.breath = 0;
      // Caught off guard: a moment of staring at it.
      this.startled = this.now + (d < 6 ? 0.1 : 0.2) + bots.rng() * 0.4 * (1.2 - this.calm * 0.6);
      this.lookBack = this.now + 0.8 + bots.rng();
    }
    this.mood = 'flee';
    o.panic = true;
    if (this.now < this.startled) {
      this.body.halt();
      o.look = angleTo(p, t);
      return true;
    }
    if (this.cornered(gone)) return true;
    // A fed totem bites for you. Anything else is only in the way.
    const guarded = this.world.items[p.carry]?.kind === 'totem' && this.world.belly >= BITE;
    if (p.carry >= 0 && d < 11 && gone < 1 && !guarded) {
      const held = this.world.items[p.carry];
      // A totem that sounds well fed looks after whoever holds it.
      const safe = held.kind === 'totem' && this.world.belly > 52 + (1 - this.calm) * 12;
      if (!safe && !this.gunner.armed) {
        this.known.set(held.id, { x: p.x, z: p.z, y: p.y });
        o.press.push('drop');
      }
    }
    if (this.sapper.traps(t, d, gone)) return true;
    this.lob(t, d, gone);
    this.run(t, d, gone);
    return true;
  }

  /** It is after somebody else, and there is food in the bag: throw it at the back of its head. */
  private distract(t: Threat, d: number, gone: number): boolean {
    const { p, o, bots } = this;
    if (gone > 0.6 || d > 24 || p.food <= 0 || p.carry >= 0 || p.hp < 2 || this.nerve < 0.25 || this.now < this.throwNext || this.killer!.limp > 0) return false;
    if (p.role === 'traitor' && this.due) return false;
    // One go at it, not on and off.
    if (this.now > this.helpUntil + 1 && this.now < this.helpUntil + 9) return false;
    const friend = bots.near(t, 13, (q) => q !== p && q.role !== 'killer' && !q.caught && q.status === 'up' && q.hiding < 0 && Math.abs(angleBetween(t.aim, angleTo(t, q))) < 0.7);
    if (!friend) return false;
    this.mood = 'distract';
    if (this.now > this.helpUntil + 9) this.helpUntil = this.now + 5;
    o.to = { x: t.x, z: t.z };
    o.stop = 10;
    o.run = p.stamina > 30;
    if (d < 13) {
      this.body.halt();
      this.lob(t, d, gone, 14);
    }
    return true;
  }

  /** Something to throw, and time to turn round. */
  private lob(t: Threat, d: number, gone: number, near = this.p.role === 'traitor' ? 14 : 9.5): void {
    const { p, o } = this;
    if (p.food <= 0 || p.carry >= 0 || this.now < this.throwNext || d < 2.5 || d > near || gone > 0.2 || this.killer!.limp > 0) return;
    o.look = angleTo(p, { x: t.x + (t.vx * d) / 16, z: t.z + (t.vz * d) / 16 }) + (1 - this.calm) * 0.1 * Math.sin(this.now * 3);
    if (Math.abs(angleBetween(p.aim, o.look)) > 0.12) return;
    o.press.push('feed');
    this.throwNext = this.now + (1.8 + this.bots.rng() * 2.5) * (1 + this.bots.ease);
  }

  /** Too close to run. */
  private cornered(gone: number): boolean {
    const { p, o, bots } = this;
    const k = this.killer!;
    const d = dist(p, k);
    // It lifts its arm: jump out of the way, if you see it in time.
    if (k.windup > 0 && k.windup <= 0.34 && !this.windup) {
      this.windup = true;
      if (d < 3.6 && gone < 0.3 && p.stamina > 20 && p.grounded && bots.chance((0.16 + this.calm * 0.2) * (1 - bots.ease * 0.6))) {
        const side = angleTo(k, p) + (bots.chance(0.5) ? 0.9 : -0.9);
        const to = { x: p.x + Math.sin(side) * 5, z: p.z + Math.cos(side) * 5 };
        if (clearWalk(p, to)) {
          o.to = to;
          o.stop = 0.5;
          o.run = true;
          o.press.push('dive');
          this.refuge = { to, until: this.now + 0.7, spot: -1 };
          return true;
        }
      }
    }
    // An arm that far back means the hook is coming, straight at where you are going.
    if (k.windup > 0.34 && !this.windup && d < 14) {
      this.windup = true;
      if (gone < 0.3 && bots.chance((0.25 + this.calm * 0.35) * (1 - bots.ease * 0.6))) {
        const side = angleTo(k, p) + (bots.chance(0.5) ? 1.5 : -1.5);
        const to = { x: p.x + Math.sin(side) * 4, z: p.z + Math.cos(side) * 4 };
        if (clearWalk(p, to)) this.refuge = { to, until: this.now + 0.6, spot: -1 };
      }
    }
    if (k.windup <= 0) this.windup = false;
    const trapped = p.speed < 1.2 && this.now > this.startled + 0.8;
    if (d < 2 && gone < 0.4 && k.limp <= 0 && (trapped || (this.nerve > 0.75 && p.tired))) {
      this.body.halt();
      o.look = angleTo(p, k);
      if (Math.abs(angleBetween(p.aim, o.look)) < 0.5 && bots.chance(0.55)) o.press.push('act');
      return !trapped || bots.chance(0.5);
    }
    return false;
  }

  private run(t: Threat, d: number, gone: number): void {
    const { p, o, bots } = this;
    const r = this.refuge;
    // Out of sight beside a hiding place: get in.
    const boards = perchOf(nearestSpot(p)) && d > 8 && gone > 0.6;
    if ((boards || gone > (d < 16 ? 2 : 0.9)) && d > 5.5 && this.heartbeat() < 0.68 && p.carry < 0 && this.now > this.hid + 12 && this.now > this.exposed) {
      const spot = nearestSpot(p);
      if (spot >= 0 && !this.world.players.some((q) => q.hiding === spot)) {
        o.press.push('tapUse');
        this.hid = this.now;
        this.patience = 10 + this.calm * 10;
      }
    }
    const tree = this.upATree(t, d, gone);
    if (tree) this.refuge = tree;
    else if (r && perchOf(r.spot) && gone < 0.3) {
      this.refuge = undefined;
      this.treeNext = this.now + 2;
    }
    const blocked = !tree && r && d < 8 && gone < 1 && Math.abs(angleBetween(angleTo(p, r.to), angleTo(p, t))) < 0.8;
    if (!this.refuge || this.now > this.refuge.until || (dist(p, this.refuge.to) < 1.8 && !perchOf(this.refuge.spot)) || this.body.lost || (blocked && this.now > r.until - 2.2)) {
      this.body.lost = false;
      this.refuge = this.escape(t, d, gone);
    }
    const { to, spot } = this.refuge!;
    o.to = to;
    o.stop = spot >= 0 ? 1.2 : 0.8;
    o.shun = d < 14 ? { x: t.x, z: t.z } : undefined;
    const close = Math.hypot(t.vx, t.vz) > RUNS ? 17 : 11;
    o.run = d < close && (gone < 2.5 || p.stamina > 40);
    // A look over the shoulder.
    if (o.look === undefined && this.now > this.lookBack) {
      if (this.now < this.lookBack + 0.45) o.look = this.body.wayTo + clamp(angleBetween(this.body.wayTo, angleTo(p, t)), -2.3, 2.3);
      else this.lookBack = this.now + 1.2 + bots.rng() * 2;
    }
    if (p.grounded && d < 7 && p.speed > 6 && bots.chance(0.012)) o.press.push('dive');
  }

  private treeNext = 0;
  /** He is out of sight, and boards are nailed to a tree close by: up. It takes a while, so not where he might come round the corner. */
  private upATree(t: Threat, d: number, gone: number): { to: Goal; until: number; spot: number } | undefined {
    const { p, bots } = this;
    if (this.now < this.treeNext || gone < 0.6 || d < 8 || p.carry >= 0 || p.grip >= 0 || this.heartbeat() > 0.66 || this.now < this.hid + 12 || this.now < this.exposed) return undefined;
    let far = 12;
    let spot = -1;
    HIDING_SPOTS.forEach((h, i) => {
      const away = dist(h, p);
      if (h.kind !== 'perch' || away >= far || dist(t, h) < away + 4 || clearLine(t, h) || this.world.players.some((q) => q.hiding === i)) return;
      [far, spot] = [away, i];
    });
    if (spot < 0) return undefined;
    // Not everybody thinks of it, and nobody thinks about it twice in one chase.
    this.treeNext = this.now + 10;
    const h = HIDING_SPOTS[spot];
    return bots.chance(0.8) ? { to: { x: h.x + Math.sin(h.turn) * 0.5, z: h.z + Math.cos(h.turn) * 0.5, y: h.y }, until: this.now + 1.5 + far / 4, spot } : undefined;
  }

  /** Where to? Out of sight, not past the killer, not into the sea. */
  private escape(t: Threat, d: number, gone: number): { to: Goal; until: number; spot: number } {
    const { p, bots } = this;
    let best: { to: Goal; until: number; spot: number } = { to: { x: 0, z: 0 }, until: this.now + 1, spot: -1 };
    let bestScore = -Infinity;
    const away = angleTo(t, p);
    const others = this.world.players.filter((q) => q !== p && q.role !== 'killer' && q.status === 'up' && dist(q, p) < 20);
    const consider = (to: Goal, bonus: number, hold: number, spot = -1) => {
      if (!open(to)) return;
      const mine = dist(p, to);
      const its = dist(t, to);
      let score = bonus + Math.min(its, 26) * 0.8 - mine * 0.12 + Math.cos(angleBetween(away, angleTo(p, to))) * 6 + bots.rng() * 3;
      if (its < mine * 0.95) score -= 16;
      if (!clearLine(t, to)) score += 5;
      if (clearWalk(p, to)) score += 3;
      if (Math.hypot(to.x, to.z) > shoreRadius(Math.atan2(to.z, to.x)) - 8) score -= 5;
      for (const q of others) if (dist(q, to) < 6) score -= 2.5;
      if (score > bestScore) {
        bestScore = score;
        best = { to, until: this.now + hold, spot };
      }
    };
    for (let i = -5; i <= 5; i++) {
      const a = away + i * 0.36 + bots.range(-0.1, 0.1);
      for (const far of [11, 19]) consider({ x: p.x + Math.sin(a) * far, z: p.z + Math.cos(a) * far }, 0, 1.6 + bots.rng());
    }
    // Round the back of a house or a boulder, keeping it in between.
    const behind = (c: Vec2, size: number) => {
      const a = angleTo(t, c);
      const to = { x: c.x + Math.sin(a) * size, z: c.z + Math.cos(a) * size };
      consider(to, p.tired || p.stamina < 30 ? 6 : 1.5, 0.7);
    };
    for (const s of SPOTS) if (s.gaps.length && dist(s, p) < 24) behind(s, 5.2);
    if (d < 11) for (const c of DECOR) if (c.kind === 'boulder' && Math.abs(c.x - p.x) < 9 && Math.abs(c.z - p.z) < 9) behind(c, 3.4 * c.scale);
    // Hiding only works when nobody watches you do it.
    if ((gone > 0.8 || d > 24) && this.now > this.exposed) {
      HIDING_SPOTS.forEach((h, i) => {
        const far = dist(h, p);
        if (far > 20 || this.world.players.some((q) => q.hiding === i)) return;
        const a = angleTo(h, p);
        const near = { x: h.x + Math.sin(a) * 1.3, z: h.z + Math.cos(a) * 1.3, y: h.y };
        consider(near, (gone > 0.3 ? 5 : 1) + (1 - this.nerve) * 4, 2 + far / 5, i);
      });
    }
    return best;
  }

  /** Got away. Stop, turn round, breathe. */
  private rest(): boolean {
    const { p, o } = this;
    if (!this.breath) this.breath = this.now + 1.2 + this.bots.rng() * 1.8;
    if (this.now > this.breath) {
      this.fleeing = false;
      this.refuge = undefined;
      this.uneasyNext = this.now + 5;
      return false;
    }
    this.mood = 'catch breath';
    this.body.halt();
    if (this.threat) o.look = angleTo(p, this.threat) + Math.sin(this.now * 1.7) * 0.5;
    return true;
  }

  /** Heart pounding, nothing to see. */
  private wary(): boolean {
    const { p, o, bots } = this;
    const beat = this.heartbeat();
    if (this.world.sailing > 0) return false;
    if (this.now < this.uneasy) {
      this.mood = 'listen';
      this.body.halt();
      this.lookAbout(beat > 0.5 ? 3 : 2.2, beat > 0.5 ? 0.35 : 0.5);
      // Better in a cupboard than out here, some think.
      const spot = nearestSpot(p);
      if (beat > 0.35 && beat < 0.7 && spot >= 0 && p.carry < 0 && this.nerve < (p.hp < 2 ? 0.9 : 0.6) && this.now > this.hid + 12 && this.now > this.exposed && !this.world.players.some((q) => q.hiding === spot) && bots.chance(0.25)) {
        o.press.push('tapUse');
        this.hid = this.now;
        this.patience = 7 + this.calm * 9;
      }
      return true;
    }
    if (beat > 0.2 + this.nerve * 0.25 && this.now > this.uneasyNext) {
      // The harder it beats, the less anyone stands about.
      this.uneasy = this.now + (0.8 + bots.rng() * 1.3) * (beat > 0.5 ? 0.45 : 1);
      this.uneasyNext = this.uneasy + 5 + this.nerve * 9;
      return true;
    }
    return false;
  }

  private hidden(): void {
    const { o } = this;
    this.mood = 'hide';
    // Out again it does not look for the next one.
    if (this.job?.do === 'cover') Object.assign(this.job, { spot: -1, to: { x: this.p.x, z: this.p.z }, next: this.now + 4 });
    this.body.halt();
    this.fleeing = false;
    this.breath = 0;
    this.lookAbout(0.7, 1.6);
    const inside = this.now - this.hid;
    const beat = this.heartbeat();
    // Wait until the heart slows down, then a little longer.
    const quiet = beat < 0.15 && inside > 3.5 + this.calm * 4;
    const bored = inside > this.patience && beat < 0.55;
    // The bough creaks: down before it breaks.
    if (perchOf(this.p.hiding) && inside > HOLDS - 5) return void o.press.push('tapUse');
    if (!quiet && !bored) return;
    if (!this.bots.chance(0.12)) return;
    o.press.push('tapUse');
    // Peek out before going anywhere.
    this.uneasy = this.now + 0.9 + this.bots.rng();
    this.uneasyNext = this.uneasy + 4;
    this.hid = Math.max(this.hid, this.now - 10);
  }

  // --- Work ------------------------------------------------------------------------------

  private work(): void {
    if (this.body.lost) {
      this.body.lost = false;
      if (this.job) this.ban(keyOf(this.job), 25);
      this.job = undefined;
    }
    this.tucked();
    const better = this.choose();
    // Having made up its mind it sticks to that for a while, unless something matters more.
    if (better && !(this.job && SMALL.has(this.job.do) && SMALL.has(better.do) && this.now - this.jobFrom < 5)) {
      this.job = better;
      this.jobFrom = this.now;
    }
    const { job } = this;
    if (!job) return this.body.halt();
    this.mood = job.do;
    this.o.run = false;
    if (this.carryOn(job)) return;
    // Over before it began: not that again straight away.
    if (this.now - this.jobFrom < 1.5 && this.allowed(keyOf(job))) this.ban(keyOf(job), 6);
    this.job = undefined;
  }

  private get helped(): number {
    return this.bots.game.weight.acts.filter((a) => a.what === 'back' && a.to === this.p.id).length;
  }

  /** The totem asks. The lonely, the greedy and the badly hurt say yes. */
  private consider(): void {
    const { p, bots, o } = this;
    // Somebody's own body while they are away: the answer is theirs, and nobody may see from it what they said.
    if (bots.minded.has(p.id)) return;
    if (p.role === 'traitor' && !this.signed) {
      this.turn = Math.min(this.turn, this.now + 5 + bots.rng() * 20);
      // It has had time to earn a good name.
      this.useful = true;
      this.pitied = this.helped;
    }
    this.signed = p.role === 'traitor';
    if (!isAsked(p.deal)) return void (this.ponder = 0);
    this.ponder ||= OFFER_TIME - bots.range(2, 7);
    if (p.dealTime > this.ponder || p.dealTime <= 0) return;
    const yes = 0.05 + this.greedy * 0.45 + (1 - this.social) * 0.35 + (p.hp === 1 ? 0.12 : 0) + (p.deal === Deal.left ? 0.2 : 0);
    o.press.push(yes > 0.5 ? 'feed' : 'tapUse');
    this.ponder = -1;
  }

  /** Tells a friend, and pays for it. */
  private confess(job: Job & { do: 'confess' }): boolean {
    const { p, o, world } = this;
    const q = world.players[job.who];
    if (p.role !== 'traitor' || this.now > job.until || q.status !== 'up' || q.hiding >= 0 || dist(p, q) > 40) return false;
    if (p.carry >= 0) o.press.push('drop');
    o.to = q;
    o.stop = 1.2;
    o.look = angleTo(p, q);
    if (reach(p, q) < 1.8) this.body.halt();
    o.use = listener(world.players, p) === q;
    return true;
  }

  /** A hurt friend close by, and food in the bag: only somebody else can heal them with it. */
  private share(): boolean {
    const { p, o, bots } = this;
    if (bots.minded.has(p.id) || p.food <= 0 || p.carry >= 0 || p.grip >= 0 || this.now < this.throwNext || this.heartbeat() > 0.1 || this.social < 0.25 || dist(p, bots.game.totem) < 3.5) return false;
    const q = bots.near(p, 8, (f) => f.role !== 'killer' && f.status === 'up' && f.hp < 3 && f.hp <= p.hp && f.hiding < 0 && f.carry < 0 && f.grip < 0 && f.limp <= 0 && !f.caught && bots.sees(p, f, 8, 1.5));
    if (!q || dist(p, q) < 2) return false;
    this.mood = 'share';
    this.body.halt();
    o.look = angleTo(p, { x: q.x + (q.vx * dist(p, q)) / 15, z: q.z + (q.vz * dist(p, q)) / 15 });
    if (Math.abs(angleBetween(p.aim, o.look)) > 0.1) return true;
    o.press.push('feed');
    this.throwNext = this.now + 6;
    return true;
  }

  /** Time for a traitor to show its other side. Being useful first makes it hurt more. */
  private get due(): boolean {
    // Two bad turns are enough: the others must be able to win.
    return !this.bots.minded.has(this.p.id) && this.now > this.turn + (this.useful ? 0 : 45) && (this.harm < 2 || this.now - this.robbed < 80);
  }

  private carryOn(job: Job): boolean {
    switch (job.do) {
      case 'explore': return this.explore(job);
      case 'fetch': return this.fetch(job);
      case 'deliver': return this.deliver();
      case 'free': {
        const worried = this.heartbeat() > 0.15 + this.nerve * 0.2;
        const on = this.fixer.step(this.world.items[job.item], worried);
        if (!on) this.ban(keyOf(job), worried ? 15 : 3);
        return on;
      }
      case 'crack': {
        const worried = this.heartbeat() > 0.3 + this.nerve * 0.25;
        const on = this.cracker.step(this.world.items[job.item], worried);
        if (!on) this.ban(keyOf(job), worried ? 12 : 1);
        return on;
      }
      case 'trail': return this.tracker.step();
      case 'night': {
        const on = this.fan!.step();
        if (!on) this.fan!.over();
        return on;
      }
      case 'fly': {
        const on = this.flyer.step();
        if (!on) this.flyer.over();
        return on;
      }
      case 'wait': return this.wait(job);
      case 'boat': return this.boat();
      case 'rescue': return this.rescue(job);
      case 'feed': return this.feed();
      case 'follow': return this.follow(job);
      case 'lead': return this.lead(job);
      case 'cover': return this.cover(job);
      case 'rob': return this.rob(job);
      case 'stash': return this.stash(job);
      case 'catch': return this.catch(job);
      case 'confess': return this.confess(job);
    }
  }

  private ban(key: string, seconds: number): void {
    this.banned.set(key, this.now + seconds);
  }
  private allowed(key: string): boolean {
    return (this.banned.get(key) ?? 0) < this.now;
  }

  /** People who play for real and are still in it. */
  private human(far = Infinity): Player | undefined {
    return this.bots.near(this.p, far, (q) => !q.bot && q.role !== 'killer' && q.status === 'up');
  }

  /** Somebody is on the way to them already, from much further off. */
  private nearer(id: number, at: Vec2, d: number): boolean {
    const other = this.world.players.find((q) => {
      const mind = q !== this.p && q.status === 'up' ? this.bots.mind(q.id) : undefined;
      return mind instanceof SurvivorBrain && mind.job?.do === 'rescue' && mind.job.who === id;
    });
    return !!other && dist(other, at) > d * 1.4 + 8;
  }

  /** The most pressing thing to do, or nothing if the present job is fine. */
  private choose(): Job | undefined {
    const { p, bots, world, job } = this;
    const doing = job?.do;
    const traitor = p.role === 'traitor';
    const { game } = bots;
    const held = world.items[p.carry];

    for (const [id, at] of this.fallen) {
      const q = world.players[id];
      const d = dist(p, at);
      // Nobody comes for a traitor who was found out, and nobody walks back into the arms of the killer.
      if ((q.caught && !traitor) || (this.now - this.hurt < 9 && d > 4)) continue;
      if (doing === 'rescue' || q.heldBy >= 0 || q.bleed < d / 5.5 + 4 || d > 200 || !this.allowed(`rescue${id}`) || (bots.claimed(`rescue${id}`, p.id) && !this.nearer(id, at, d))) continue;
      if (traitor && !this.witness() && bots.chance(0.9)) {
        this.ban(`rescue${id}`, 10);
        continue;
      }
      return { do: 'rescue', who: id };
    }
    if (doing === 'rescue' || doing === 'confess' || (doing === 'catch' && world.sailing <= 0)) return undefined;
    // Helped up by a friend, or the others nearly done and the debt still open: some cannot go through with it.
    if (traitor && !this.sorry && !bots.minded.has(p.id) && (this.helped > this.pitied || (p.deal !== Deal.paid && (game.boatReady() || world.sailing > 0) && this.allowed('sorry')))) {
      this.pitied = this.helped;
      this.ban('sorry', 60);
      this.sorry = bots.chance(0.15 + this.social * 0.4);
    }
    if (traitor && this.sorry && this.heartbeat() < 0.3 && this.allowed('confess')) {
      const friend = bots.near(p, 40, (q) => q.role !== 'killer' && q.status === 'up' && q.hiding < 0);
      if (friend) {
        this.ban('confess', 25);
        return { do: 'confess', who: friend.id, until: this.now + 20 };
      }
    }
    // Wet green hands, near the boat or with a part: some would rather be sure.
    const odd = traitor || p.carry >= 0 || world.sailing > 0 || this.now < this.doubts ? undefined
      : bots.near(p, 12, (q) => q.role !== 'killer' && !q.caught && q.status === 'up' && q.mark >= 2 && (q.mark > 2 || dist(q, BOAT) < 20 || q.carry >= 0) && bots.sees(p, q, 12, 1));
    if (odd) {
      this.doubts = this.now + 40;
      if (bots.chance((odd.mark > 2 ? 0.3 : 0.12) + this.nerve * 0.25)) return { do: 'catch', who: odd.id, until: this.now + 7, unsure: true };
    }
    if (this.now < this.alarm && p.carry < 0 && world.sailing <= 0) {
      const thief = world.players.find((q) => q !== p && q.status === 'up' && q.carry >= 0 && isPart(world.items[q.carry]) && dist(q, p) < 26 && dist(q, BOAT) > 7
        && q.vx * (BOAT.x - q.x) + q.vz * (BOAT.z - q.z) < -1 && bots.sees(p, q, 26, 1.3));
      if (thief) return { do: 'catch', who: thief.id, until: this.now + 12 };
    }
    // Everyone knows who did it by now. Keep that one off the boat.
    // Not with the boat leaving: then everyone looks after their own place on it.
    const crook = traitor || p.carry >= 0 || world.sailing > 0 ? undefined : bots.near(p, 13, (q) => q.caught && q.status === 'up' && (q.carry >= 0 || dist(q, BOAT) < 14) && bots.sees(p, q, 13, 1.4));
    if (crook && this.allowed(`catch${crook.id}`)) {
      this.ban(`catch${crook.id}`, 14 + this.calm * 14);
      return { do: 'catch', who: crook.id, until: this.now + 5 + this.nerve * 5 };
    }

    if (doing === 'fly' && this.flyer.stays()) return undefined;
    if (world.sailing > 0 || game.boatReady()) {
      if (traitor && world.sailing <= 0 && this.harm < 2 && this.now > this.robNext && doing !== 'rob' && this.now > this.turn) return { do: 'rob', until: this.now + 60 };
      return doing === 'boat' || doing === 'rob' ? undefined : { do: 'boat' };
    }
    if (doing === 'boat') this.job = undefined;
    if (held?.kind === 'totem' && doing !== 'feed' && this.now > this.totemSince + 25 + this.greedy * 45) {
      // Heard enough from it for now.
      this.totemNext = this.now + 90;
      this.o.press.push('drop');
    }
    if (held && isPart(held)) {
      if (traitor && this.due && doing !== 'stash' && (this.sly || !this.witness())) {
        if (this.now - this.robbed > 80) this.harm++;
        return { do: 'stash', to: this.nowhere(), until: this.now + 120 };
      }
      return doing === 'deliver' || doing === 'stash' ? undefined : { do: 'deliver' };
    }
    if (traitor && doing !== 'rob' && this.due && this.harm < 2 && this.now > this.robNext && world.items.some((i) => i.holder === IN_BOAT)) return { do: 'rob', until: this.now + 45 + dist(p, BOAT) / 4 };
    if (doing === 'rob' || doing === 'cover' || doing === 'lead' || doing === 'free' || doing === 'crack') return undefined;
    // It owes the totem a friend: go and find one to stand beside, best of all one with a part.
    if (traitor && this.due && p.deal === Deal.tell && p.trick <= 0 && p.carry < 0 && this.now > this.shame) {
      if (doing === 'follow') return undefined;
      const mark = bots.near(p, 170, (q) => q.role !== 'killer' && q.status === 'up' && q.carry >= 0 && isPart(world.items[q.carry])) ?? bots.near(p, 170, (q) => q.role !== 'killer' && q.status === 'up');
      if (mark) return { do: 'follow', who: mark.id, until: this.now + 30 + dist(p, mark) / 4, side: bots.range(-1, 1), still: 0, far: 175 };
    }

    if (held?.kind === 'totem' && [...this.known.keys()].some((i) => isPart(world.items[i]) && dist(this.known.get(i)!, p) < 30)) {
      this.totemNext = this.now + 90;
      this.o.press.push('drop');
    }
    // The last part is for whoever plays for real, if they have not carried any yet.
    const real = traitor || (this.offered && this.now > this.offered + 9) ? undefined : bots.saveLast();
    // Only when they are close enough for it to cost next to nothing.
    const guest = real && dist(p, real) < 45 ? real : undefined;
    if (guest) {
      const last = world.items.find((i) => isPart(i) && i.holder === ON_GROUND && this.known.has(i.id));
      if (last && this.allowed(`lead${last.id}`) && !bots.claimed(`lead${last.id}`, p.id)) return { do: 'lead', who: guest.id, item: last.id, until: this.now + 45 };
      if (doing !== 'wait' && !last && this.allowed('wait') && this.social < 0.3 && dist(p, BOAT) < 50) return { do: 'wait', until: this.now + 20 };
    }
    if (doing === 'wait') return undefined;
    // Caught with it a moment ago, and they are still looking: away from here, not back for more.
    if (traitor && (p.caught || this.now - this.robbed < 45) && this.witness()) this.shame = this.now + 16;
    const ashamed = this.now < this.shame;
    if (ashamed && (doing !== 'explore' || !this.leaving)) {
      this.leaving = true;
      return this.wander(true);
    }
    // Nothing else on its mind until then.
    if (ashamed) return undefined;
    this.leaving = false;
    if (doing === 'night' || doing === 'fly') return undefined;
    if (this.allowed('fly') && this.flyer.wants()) return { do: 'fly' };
    if (this.allowed('night') && this.fan?.wants()) return { do: 'night' };
    // Loaded, it is worth more next to whoever carries a part.
    const ward = guest ? undefined : this.gunner.ward();
    if (ward) return job?.do === 'follow' && job.who === ward.id ? undefined : { do: 'follow', who: ward.id, until: this.now + 60, side: bots.range(-1, 1), still: 0, far: 150 };
    if (held && this.gunner.done()) this.o.press.push('drop');
    const part = guest ? undefined : this.wanted((i) => isPart(i), 260);
    if (part && (doing !== 'fetch' || !isPart(world.items[(job as { item: number }).item]))) return { do: 'fetch', item: part.id, shown: 0 };
    if (doing === 'fetch') return undefined;
    // Locked or wedged: see fixerbot.ts.
    const stuck = guest ? undefined : this.fixer.find();
    if (stuck && this.allowed(`fetch${stuck.id}`) && !(traitor && this.due && !this.witness())) return { do: 'free', item: stuck.id };
    const locked = guest && dist(guest, p) > 30 ? undefined : this.cracker.find();
    if (locked && this.allowed(`crack${locked.id}`) && !(traitor && this.due && !this.witness())) return { do: 'crack', item: locked.id };
    const caller = this.called && this.now < this.called.until && p.carry < 0 ? world.players[this.called.who] : undefined;
    this.called = undefined;
    if (caller?.status === 'up' && caller.role !== 'killer') return { do: 'follow', who: caller.id, until: this.now + 45, side: bots.range(-1, 1), still: 0, far: 150 };
    // A friend with the battery is slow alone.
    const porter = doing === 'follow' || doing === 'trail' ? undefined : bots.near(p, 30, (q) => q.status === 'up' && q.carry >= 0 && (q.load ?? 1) < 1 && !bots.claimed(`with${q.id}`, p.id));
    if (porter && this.social > 0.25) return { do: 'follow', who: porter.id, until: this.now + 40, side: 1, still: 0 };
    if (p.hp < 3) {
      const bandage = this.wanted((i) => i.kind === 'bandage', 45);
      if (bandage) return { do: 'fetch', item: bandage.id, shown: 0 };
    }
    if (p.food < (this.now < 25 ? this.greedy * 1.6 - 0.4 : 1 + this.greedy * 2)) {
      const food = this.wanted(isFood, p.food ? 9 : 16);
      if (food) return { do: 'fetch', item: food.id, shown: 0 };
    }
    const arms = this.wanted((i) => this.gunner.wants(i), 45);
    if (arms) return { do: 'fetch', item: arms.id, shown: 0 };
    // What lies near the way, if they know what to do with it.
    const toy = p.gadget < 0 && !bots.minded.has(p.id) ? this.wanted((i) => isGadget(i) && !!useOf(i.kind)?.bot && !spared(world, i), 25) : undefined;
    if (toy) return { do: 'fetch', item: toy.id, shown: 0 };
    // Everybody sees where the totem is. A few minutes without food and somebody should go.
    const { totem } = game;
    if (doing !== 'feed' && p.food > 0 && this.allowed('feed') && !bots.claimed('feed', p.id) && (totem.holder === ON_GROUND || totem.holder === p.id)) {
      // It gives a heart back to whoever feeds it.
      const hungry = world.belly < 35 + this.greedy * 15 || p.hp < 3;
      if (hungry && dist(totem, p) < (traitor ? 25 : 110)) return { do: 'feed' };
    }
    if (doing === 'feed') return undefined;
    // Shining marks on the ground: something was dragged along here.
    // Early on one of them at a time, or nothing is left for whoever plays for real.
    const late = this.now < this.trailFrom || (this.now < 200 && bots.claimed('trailing', p.id));
    const trail = guest || p.carry >= 0 || (late && doing !== 'trail') || !this.allowed('trail') ? undefined : this.tracker.look();
    if (trail !== undefined) bots.claim('trailing', p.id, 20);
    if (trail !== undefined && doing !== 'trail') return { do: 'trail', nest: trail };
    if (doing === 'trail') return undefined;
    if (p.carry < 0 && this.now > this.totemNext && totem.holder === ON_GROUND && totem.lost <= 0 && dist(totem, p) < 13 && this.known.has(totem.id) && this.greedy > 0.35) return { do: 'fetch', item: totem.id, shown: 0 };

    const drawn = guest || traitor && this.due ? undefined : this.afterMoths(doing);
    if (drawn) return drawn;
    const errand = guest || p.carry >= 0 ? undefined : this.errand(doing);
    if (errand) return errand;

    if (doing !== 'follow' && this.now > this.followNext) {
      this.followNext = this.now + 20 + bots.rng() * 40;
      const real = this.human(60);
      const taken = real && bots.claimed(`with${real.id}`, p.id);
      const friend = real && !taken ? real : bots.near(p, 26, (q) => q.status === 'up' && q.role !== 'killer' && bots.sees(p, q, 26, 1.6));
      if (friend && (traitor || !friend.caught) && (friend === real || this.social > 0.35)) return { do: 'follow', who: friend.id, until: this.now + 25 + this.social * 35, side: bots.range(-1, 1), still: 0 };
    }
    if (doing !== 'explore') this.aloneSince = this.now;
    else if (!traitor && this.now > this.aloneSince + 45 + this.social * 35) {
      // Nothing found for a good while. Ask the totem, or see what the others are up to: the map shows them.
      this.aloneSince = this.now;
      if (p.food > 0 && this.allowed('feed') && !bots.claimed('feed', p.id) && totem.holder === ON_GROUND && dist(totem, p) < 170 && bots.chance(0.5)) return { do: 'feed' };
      const real = this.human(150);
      const busy = bots.near(p, 150, (q) => q.role !== 'killer' && q.status === 'up' && !q.caught && q.carry >= 0 && isPart(world.items[q.carry]));
      const friend = busy ?? (real && !bots.claimed(`with${real.id}`, p.id) ? real : bots.near(p, 150, (q) => q.role !== 'killer' && q.status === 'up' && !q.caught));
      if (friend) return { do: 'follow', who: friend.id, until: this.now + 30 + this.social * 30 + dist(p, friend) / 4.5, side: bots.range(-1, 1), still: 0, far: 165 };
    }
    if (!job) return this.wander();
    return undefined;
  }

  /** Everybody was told the same place. Whoever is only looking about or tagging along sets out, some only if nobody else does. */
  private errand(doing: Job['do'] | undefined): Job | undefined {
    const { p, bots, tipped, job } = this;
    if (!tipped?.all || this.now > tipped.until || (doing !== undefined && doing !== 'explore' && doing !== 'follow')) return undefined;
    const { x, z } = tipped.place;
    const near = bots.haunts.filter((h) => dist(h, tipped.place) < 20).sort((a, b) => dist(a, tipped.place) - dist(b, tipped.place))[0];
    const at = near ? undefined : bots.spot(tipped.place, 14, 6);
    const haunt = near ?? (at && { name: 'told', x, z, points: [at] });
    // Once is enough: whoever is chased off or stays away has the place in mind for the next walk (`wander`).
    this.tipped = { ...tipped, all: false };
    if (!haunt || (job?.do === 'explore' && job.haunt === haunt) || (bots.claimed(`look${haunt.name}`, p.id) && bots.chance(0.5)) || !this.allowed(`explore${haunt.name}`)) return undefined;
    bots.claim(`look${haunt.name}`, p.id, 40);
    return { do: 'explore', haunt, route: nearestFirst(p, haunt.points), pause: 0 };
  }

  /** The moths left the lantern and flew off that way. Some look up, some do not. A stretch that way, eyes open. */
  private afterMoths(doing: Job['do'] | undefined): Job | undefined {
    const { p, bots } = this;
    if (doing !== undefined && doing !== 'explore') return undefined;
    const seen = bots.moths.at(bots.game.world, p);
    if (!seen || seen.n === this.flight || seen.t < 1.2) return undefined;
    this.flight = seen.n;
    if (!bots.chance(0.6)) return undefined;
    for (const far of [45, 30, 18]) {
      const to = bots.spot({ x: p.x + Math.sin(seen.way) * far, z: p.z + Math.cos(seen.way) * far }, 7);
      if (to) return { do: 'explore', haunt: { name: `moths${seen.n}`, ...to, points: [to] }, route: [to], pause: 0 };
    }
    return undefined;
  }

  /** At the pier, waving, until the others come with the rest. */
  private wait(job: Job & { do: 'wait' }): boolean {
    const { p, o } = this;
    if (this.now > job.until) {
      this.ban('wait', 25 + this.bots.rng() * 30);
      return false;
    }
    o.to = pierPoint(1.5 + (p.id % 3) * 2, p.id % 2 ? 0.8 : -0.8);
    o.stop = 0.8;
    o.run = dist(p, o.to) > 25 && p.stamina > 60;
    if (!this.body.arrived()) return true;
    const late = this.human();
    this.lookAbout(1, 1.6, late ? angleTo(p, late) : angleTo(p, pierPoint(-9)));
    if (late && dist(p, late) < 40) this.beckon();
    return true;
  }

  /** The nearest thing of a kind it knows about and could take. */
  private wanted(kind: (i: Item) => boolean, far: number): Item | undefined {
    let best: Item | undefined;
    for (const [id, at] of this.known) {
      const i = this.world.items[id];
      if (!kind(i) || !this.bots.game.canTake(this.p, i) || this.cracker.theirs(i) || !this.allowed(`fetch${id}`) || this.bots.claimed(`fetch${id}`, this.p.id)) continue;
      const d = dist(at, this.p);
      if (d < far) {
        far = d;
        best = i;
      }
    }
    return best;
  }

  private leaving = false;
  private shame = 0;
  private wander(away = false): Job {
    const { p, bots } = this;
    let best = bots.haunts[0];
    let bestScore = -Infinity;
    const told = this.tipped && this.now < this.tipped.until ? this.tipped.place : undefined;
    const t = this.guess();
    for (const h of bots.haunts) {
      const seen = this.visited.get(h);
      const d = dist(h, p);
      let score = -d / 22 + bots.rng() * 3 - (seen === undefined ? 0 : Math.max(0, 7 - (this.now - seen) / 45));
      if (bots.claimed(`look${h.name}`, p.id)) score -= 3 - this.social * 2;
      if (told && dist(told, h) < 3) score += 6;
      if (away && (d < 45 || dist(h, BOAT) < 60)) score -= 12;
      if (!this.allowed(keyOf({ do: 'explore', haunt: h, route: [], pause: 0 }))) score -= 20;
      if (h.name === 'Camp') score -= 1;
      if (t && this.now - t.seen < 40 && dist(t, h) < 25) score -= 4;
      if (this.o.round && dist(this.o.round, h) < 40) score -= 4;
      if (score > bestScore) {
        bestScore = score;
        best = h;
      }
    }
    if (told && dist(told, best) < 3) this.tipped = undefined;
    bots.claim(`look${best.name}`, p.id, 40);
    const route = nearestFirst(p, best.points.filter(() => bots.chance(0.72))).slice(0, 5);
    return { do: 'explore', haunt: best, route: route.length ? route : [best.points[0]], pause: 0 };
  }

  // Each job returns false when it is over.

  private explore(job: Job & { do: 'explore' }): boolean {
    const { p, o, bots } = this;
    const to = job.route[0];
    if (!to) {
      this.visited.set(job.haunt, this.now);
      return false;
    }
    o.to = to;
    o.stop = 1.3;
    const far = dist(p, to);
    // Run between places, walk when looking around.
    o.run = far > 24 && (p.stamina > 70 || (this.striding && p.stamina > 25));
    this.striding = o.run;
    if (!this.body.arrived()) {
      if (this.now < this.passing) this.lookAbout(1.3, 0.5, this.body.wayTo);
      return this.hop();
    }
    // Most people look round while they walk on. They stop where something might be.
    if (!job.pause && job.route.length > 1 && bots.chance(0.7)) {
      this.passing = this.now + 1.1;
      job.route.shift();
      return true;
    }
    if (!job.pause) job.pause = this.now + bots.range(0.4, 1.6);
    this.body.halt();
    this.lookAbout(1.9, 0.6);
    if (this.now > job.pause) {
      job.pause = 0;
      job.route.shift();
    }
    return true;
  }
  private striding = false;
  private passing = 0;

  /** Next to which part it is, since when, and whether it has looked for another way since. */
  private beside = { item: -1, since: 0, last: 0, again: false };
  /** Whatever keeps it from a part it stands next to: after ten seconds another way, after twenty it is somebody else's turn. */
  private stuckBeside(item: Item, d: number): boolean {
    const { now, beside: b } = this;
    if (b.item !== item.id || d > 6 || Math.abs(item.y - this.p.y) > 1.5 || now - b.last > 10) this.beside = { item: item.id, since: now, last: now, again: false };
    else {
      b.last = now;
      if (now - b.since > 20) {
        this.ban(`fetch${item.id}`, 30);
        b.item = -1;
        return true;
      }
      if (now - b.since > 10 && !b.again) {
        b.again = true;
        this.body.again();
      }
    }
    return false;
  }

  private fetch(job: Job & { do: 'fetch' }): boolean {
    const { p, o, bots, world } = this;
    const item = world.items[job.item];
    const at = this.known.get(item.id);
    if (!at || !bots.game.canTake(p, item)) return false;
    bots.claim(`fetch${item.id}`, p.id, 3);
    o.to = isPart(item) ? { ...at, swim: true } : at;
    o.stop = 1.2;
    const d = dist(p, at);
    o.run = isPart(item) && d > 15 && p.stamina > 45;
    if (isPart(item) && this.stuckBeside(item, d)) return false;
    if (d > 3.2) return this.hop();
    if (dist(item, at) > 2.5 || item.holder !== ON_GROUND) {
      this.known.delete(item.id);
      return false;
    }
    // Somebody real is right behind: let them have it.
    const guest = isPart(item) ? this.human(16) : undefined;
    if (guest && guest.hiding < 0 && guest.carry < 0 && job.shown < 9) {
      job.shown += dist(guest, item) < 6 ? 0.05 : 0.1;
      this.beside.item = -1;
      this.stand(item, 1.9);
      o.look = Math.sin(this.now * 1.3) > -0.2 ? angleTo(p, guest) : angleTo(p, item);
      this.beckon();
      return true;
    }
    if (reach(p, item) < 1.75) {
      this.body.halt();
      o.look = angleTo(p, item);
      if (item.hot <= 0 && Math.abs(angleBetween(p.aim, o.look)) < 0.7) o.press.push('tapUse');
      if (item.kind === 'totem') this.totemSince = this.now;
      if (item.holder !== ON_GROUND) return false;
      job.shown += 0.1;
      if (job.shown > 14) this.ban(`fetch${item.id}`, 30);
      return job.shown <= 14;
    }
    return true;
  }

  private deliver(): boolean {
    const { p, o } = this;
    if (p.carry < 0) return false;
    const guest = p.role === 'survivor' && !this.offered && this.heartbeat() <= 0 && dist(p, pierPoint(0)) < 7 ? this.bots.saveLast() : undefined;
    if (guest && dist(p, guest) < 14 && guest.carry < 0) {
      // Here it is, you do it. If they do not want to, so be it.
      this.offered = this.now;
      this.known.set(p.carry, { x: p.x, z: p.z, y: p.y });
      o.press.push('drop');
      return false;
    }
    o.to = HELM;
    o.stop = 0.5;
    // It rattles when you run, so not with the killer about.
    const quiet = this.heartbeat() > 0 || (!!this.threat && this.now - this.threat.seen < 8 && dist(p, this.threat) < 34);
    o.run = !quiet && (p.stamina > 55 || (this.striding && p.stamina > 20));
    this.striding = o.run;
    if (dist(p, BOAT) < BOAT_REACH - 0.4) {
      this.body.halt();
      o.look = angleTo(p, BOAT);
      if (Math.abs(angleBetween(p.aim, o.look)) < 0.5) {
        o.press.push('tapUse');
        this.useful = true;
      }
    }
    return true;
  }

  private boat(): boolean {
    const { p, o, world, bots } = this;
    if (world.sailing <= 0 && !bots.game.boatReady()) return false;
    if (this.boatSince < 0) this.boatSince = this.now;
    if (p.carry >= 0 && world.items[p.carry].kind !== 'totem' && !this.gunner.armed) o.press.push('drop');
    const place = this.pace();
    o.to = place;
    o.stop = 0.7;
    o.run = dist(p, place) > 6 && p.stamina > 15;
    if (world.sailing > 0 && world.sailing < 4 && dist(p, BOAT) < ABOARD - 0.2) {
      // Close enough to be taken along. The way round to the pier may lead away from it again.
      this.body.halt();
      o.look = angleTo(p, BOAT);
      return true;
    }
    if (dist(p, BOAT) > BOAT_REACH + 2.5) return true;
    const guest = this.human();
    const holding = world.players.some((q) => q !== p && q.hold > 0 && dist(q, BOAT) < BOAT_REACH);
    const here = guest && dist(guest, BOAT) < 9;
    const waited = this.now - this.boatSince;
    if (world.sailing <= 0 && p.role === 'survivor') {
      // The engine is for the person playing to start. The rest wait for them, but not all night.
      const patience = here ? 7 : guest ? 40 : 0;
      const hurry = this.heartbeat() > 0.35;
      if (!this.guestTime && here) this.guestTime = this.now;
      // A friend at the other end of the island would not make it in time. Give them a start.
      const far = this.ashore.some((q) => q.status === 'up' && dist(q, BOAT) > sailTime(world.players.length) * 3.2);
      const ready = holding || hurry || (!guest ? !far || waited > 60 : here ? this.now - this.guestTime > patience : waited > patience);
      if (ready && dist(p, BOAT) < BOAT_REACH - 0.2) {
        const helpers = world.players.filter((q) => q !== p && q.hold > 0 && dist(q, BOAT) < BOAT_REACH).length;
        if (helpers < 1 || (p.hold > 0 && helpers < 2)) {
          this.body.halt();
          o.look = angleTo(p, BOAT);
          o.use = true;
          return true;
        }
      } else if (ready && !(holding && this.post?.until)) {
        // Once at their post, stay there while a friend cranks instead of shuttling back to the helm.
        o.to = HELM;
        return true;
      }
    }
    if (world.sailing > 0) {
      if (this.leaveNow()) {
        o.to = HELM;
        o.stop = 0.8;
        if (dist(p, BOAT) > BOAT_REACH - 0.3) return true;
        this.body.halt();
        o.look = angleTo(p, BOAT);
        o.use = true;
        return true;
      }
      if (this.stopThem()) return true;
    }
    if (!this.body.arrived()) return true;
    // Watch the shore. Call the ones who are late.
    const late = guest && !here ? guest : undefined;
    this.lookAbout(0.9, 1.5, late ? angleTo(p, late) : angleTo(p, pierPoint(-6)));
    if (late || world.sailing > 0) this.beckon();
    return true;
  }
  private guestTime = 0;

  private post?: { at: Vec2; until: number };
  /** Nobody stands to attention for a minute: a few steps up the pier, and back. */
  private pace(): Vec2 {
    const { p, world, bots } = this;
    // A place for each of eight to begin with: the second four stand across from the first.
    this.post ??= { at: pierPoint(PIER_SIZE.length - 3.2 - (p.id % 4) * 1.5, ((p.id + (p.id >> 2)) % 2 ? 1 : -1) * 0.8), until: 0 };
    const { post } = this;
    if (dist(p, post.at) > 1.2) post.until = 0;
    else if (!post.until) post.until = this.now + bots.range(2.5, 7);
    else if (this.now > post.until && !(world.sailing > 0 && world.sailing < 6)) {
      for (let i = 0; i < 8; i++) {
        const at = pierPoint(PIER_SIZE.length - bots.range(2.6, 8), bots.range(-1.1, 1.1));
        if (dist(at, p) < 1.5 || world.players.some((q) => q !== p && q.status === 'up' && dist(q, at) < 1.1)) continue;
        this.post = { at, until: 0 };
        break;
      }
    }
    return this.post!.at;
  }

  /** Everyone who is not on the boat yet but still could be. */
  private get ashore(): Player[] {
    return this.world.players.filter((q) => q !== this.p && q.role !== 'killer' && (q.status === 'up' || q.status === 'down') && dist(q, BOAT) > ABOARD);
  }

  /** Wait for the others, or not? */
  private leaveNow(): boolean {
    const { p, world, ashore } = this;
    if (dist(p, BOAT) > 7 || world.sailing < 1 || this.bots.minded.has(p.id)) return false;
    // With everyone here it goes by itself.
    if (!ashore.length) return false;
    if (p.role === 'traitor') {
      // Too few of them aboard is all it wants.
      const crew = world.players.filter((q) => q.role === 'survivor');
      const aboard = crew.filter((q) => (q.status === 'up' || q.status === 'down') && dist(q, BOAT) < ABOARD).length;
      // Not at once: the others get their run for it.
      // Whoever flew counts as well, once the boat takes one of them.
      const flown = aboard ? crew.filter((q) => q.status === 'escaped').length : 0;
      return this.now > this.turn && world.sailing < 45 && aboard + flown < needed(crew.length, world.players.length);
    }
    // It is coming down the pier, and some people think of themselves first.
    const t = this.threat;
    const close = !!t && this.now - t.seen < 2 && dist(t, BOAT) < 17;
    const soon = ashore.some((q) => q.status === 'up' && dist(q, BOAT) < 22);
    if (p.hp === 1 && close) return !soon || this.greedy > 0.5;
    return close && !soon ? this.greedy > 0.35 : close && this.greedy > 0.8;
  }

  /** Somebody at the helm is leaving without a friend who is on the way: off with their hands. */
  private stopThem(): boolean {
    const { p, o, bots, world } = this;
    if (p.role === 'traitor') return false;
    const rogue = world.players.find((q) => q !== p && q.status === 'up' && q.hold > CAST_OFF * 0.7 && dist(q, BOAT) < BOAT_REACH);
    const coming = this.ashore.some((q) => q.status === 'up' && dist(q, BOAT) < 8 + world.sailing * 5);
    if (!rogue || !coming || this.greedy > 0.8) return false;
    o.to = rogue;
    o.stop = 1;
    o.look = angleTo(p, rogue);
    if (dist(p, rogue) < 1.6 && Math.abs(angleBetween(p.aim, o.look)) < 0.4 && bots.chance(0.5)) o.press.push('act');
    return true;
  }

  private rescue(job: Job & { do: 'rescue' }): boolean {
    const { p, o, bots, world } = this;
    const q = world.players[job.who];
    const at = this.fallen.get(job.who);
    if (!at || q.status !== 'down' || q.heldBy >= 0) return false;
    if (bots.claimed(`rescue${job.who}`, p.id) && !this.nearer(job.who, at, dist(p, at))) return false;
    bots.claim(`rescue${job.who}`, p.id, 2);
    if (p.carry >= 0 && dist(p, at) < 6) o.press.push('drop');
    const t = this.guess();
    if ((q.caught && p.role !== 'traitor') || (this.now - this.hurt < 9 && dist(p, at) > 3)) {
      // Hit on the way. Shake it off first.
      this.ban(`rescue${job.who}`, 9);
      return false;
    }
    const guarded = t && this.now - t.seen < 8 && dist(t, at) < 10 + (1 - this.nerve) * 6;
    if (guarded && dist(p, at) > 5) {
      // Wait for it to leave, from behind something.
      const a = angleTo(t, at);
      o.to = { x: at.x + Math.sin(a) * 15, z: at.z + Math.cos(a) * 15 };
      o.stop = 2;
      if (!open(o.to)) this.body.halt();
      if (this.body.arrived()) o.look = angleTo(p, at);
      return q.bleed > 4;
    }
    o.to = reach(p, q) < 6 ? q : at;
    o.stop = 1.2;
    o.run = p.stamina > 12;
    if (reach(p, q) < 1.95) {
      this.body.halt();
      o.look = angleTo(p, q) + (Math.sin(this.now * 1.1) > 0.75 ? 1.4 : 0);
      // The traitor makes a show of it.
      o.use = p.role === 'survivor' || !this.due || !!this.witness();
      if (o.use) this.useful = true;
      return true;
    }
    if (dist(p, at) < 2 && dist(q, at) > 4) this.fallen.delete(job.who);
    return true;
  }

  private feed(): boolean {
    const { p, o, bots, world } = this;
    const { totem } = bots.game;
    if (p.food <= 0 || (world.belly > 88 && p.hp >= 3) ||(totem.holder !== ON_GROUND && totem.holder !== p.id) || totem.lost > 0) return false;
    bots.claim('feed', p.id, 3);
    if (totem.holder !== p.id) {
      o.to = totem;
      o.stop = 1.4;
      o.run = dist(p, totem) > 25 && p.stamina > 60;
      if (reach(p, totem) > 1.9) return this.hop();
      this.body.halt();
      o.look = angleTo(p, totem);
      if (Math.abs(angleBetween(p.aim, o.look)) > 0.4) return true;
    }
    if (bots.chance(0.12)) o.press.push(p.role === 'traitor' ? 'tapUse' : 'feed');
    return true;
  }

  private follow(job: Job & { do: 'follow' }): boolean {
    const { p, o, bots, world } = this;
    const q = world.players[job.who];
    if (q.status !== 'up' || this.now > job.until || dist(p, q) > (job.far ?? 55) || job.still > 11) {
      this.followNext = this.now + 12 + bots.rng() * 30;
      return false;
    }
    const porter = world.items[q.carry]?.kind === 'battery';
    if (!q.bot || porter) bots.claim(`with${q.id}`, p.id, 3);
    // Where a friend would walk: off to one side, a little behind.
    const moving = q.speed > 1;
    if (!job.at || dist(job.at, q) > (porter ? 2.2 : 7) || (!moving && dist(job.at, q) < (porter ? 1 : 2))) {
      const a = q.yaw + Math.PI + job.side * 1.3;
      for (const far of porter ? [1.6] : [4.2, 3, 5.5]) {
        const s = { x: q.x + q.vx * 0.8 + Math.sin(a) * far, z: q.z + q.vz * 0.8 + Math.cos(a) * far };
        if (open(s) && clearWalk(q, s)) {
          job.at = s;
          break;
        }
      }
      job.at ??= { x: q.x, z: q.z };
    }
    o.to = job.at;
    o.stop = 1.2;
    // One of the two is upstairs: to them, not under them or over their head.
    // On the stairs too, or they would turn round at the first step.
    if (storey(q) || storey(p)) job.loft = true;
    else if (Math.abs(q.y - p.y) < 1) job.loft = false;
    if (job.loft) [o.to, o.stop] = [{ x: q.x, z: q.z, y: q.y }, 2];
    const d = dist(p, q);
    o.run = (d > 9 || runs(q)) && p.stamina > 15;
    if (!this.body.arrived()) {
      job.still = 0;
      return true;
    }
    job.still += moving ? 0 : 0.1;
    // Look where they look, and at them now and then. Look back when they look at you.
    const looksAtMe = Math.abs(angleBetween(q.aim, angleTo(q, p))) < 0.35;
    if (looksAtMe || Math.sin(this.now * 0.9 + p.id) > 0.55) {
      o.look = angleTo(p, q);
      if (looksAtMe && d < 6 && this.now > this.greeted) {
        this.greeted = this.now + 14 + bots.rng() * 20;
        this.hopNext = 0;
        this.beckon();
      }
    } else this.lookAbout(1, 1.2, q.aim);
    return true;
  }

  /** When it last saw whom, and who was in a hiding place then. */
  private saw = new Map<number, number>();
  private inside = new Set<number>();
  /** The friend it walks with, or who was beside it a moment ago, is in a barrel now. Nobody stands in front of that and stares. */
  private tucked(): void {
    const { p, bots, world, job } = this;
    const mate = job?.do === 'follow' || job?.do === 'lead' ? world.players[job.who] : undefined;
    let who = mate && mate.hiding >= 0 && dist(p, mate) < 13.5 ? mate : undefined;
    for (const q of world.players) {
      if (q === p || q.role === 'killer' || q.status !== 'up') continue;
      if (q.hiding < 0) {
        this.inside.delete(q.id);
        if (dist(p, q) < 14 && bots.sees(p, q, 14, 1.6)) this.saw.set(q.id, this.now);
      } else if (!this.inside.has(q.id)) {
        this.inside.add(q.id);
        if (this.now - (this.saw.get(q.id) ?? -9) < 1.2 && !bots.claimed(`cover${q.id}`, p.id) && (this.social > 0.4 || this.heartbeat() > 0)) who ??= q;
      }
    }
    if (!who || p.carry >= 0 || world.sailing > 0 || bots.game.boatReady() || (job && job.do !== 'lead' && !SMALL.has(job.do))) return;
    if (job?.do === 'lead') this.ban(`lead${job.item}`, 20);
    this.followNext = this.now + 25 + bots.rng() * 20;
    this.job = { do: 'cover', who: who.id, until: this.now + 9 + bots.rng() * 9, ...this.shelter(who) };
    this.jobFrom = this.now;
  }

  /** With him about, or just to play along: a hiding place of its own. Or else somewhere to look out from. */
  private shelter(q: Player): { spot: number; to: Goal; next: number } {
    const { p, bots } = this;
    const next = this.now + bots.range(2.5, 6);
    if (this.now > this.exposed && this.now > this.hid + 12 && (this.heartbeat() > 0 || bots.chance(0.2 + (1 - this.nerve) * 0.3))) {
      let far = 14;
      let best: { spot: number; to: Goal } | undefined;
      HIDING_SPOTS.forEach((h, spot) => {
        const d = dist(h, p);
        if (d >= far || this.world.players.some((f) => f.hiding === spot)) return;
        const a = angleTo(h, p);
        const to = { x: h.x + Math.sin(a) * 1.3, z: h.z + Math.cos(a) * 1.3, y: h.y };
        if (!open(to)) return;
        far = d;
        best = { spot, to };
      });
      if (best) return { ...(best as { spot: number; to: Goal }), next };
    }
    for (let i = 0; i < 12; i++) {
      const a = bots.range(-Math.PI, Math.PI);
      const far = bots.range(5, 9);
      const to = { x: q.x + Math.sin(a) * far, z: q.z + Math.cos(a) * far };
      if (open(to) && dist(to, p) < 14) return { spot: -1, to, next };
    }
    return { spot: -1, to: { x: p.x, z: p.z }, next };
  }

  private cover(job: Job & { do: 'cover' }): boolean {
    const { p, o, bots, world } = this;
    const q = world.players[job.who];
    if (q.status !== 'up' || this.now > job.until) return false;
    bots.claim(`cover${q.id}`, p.id, 3);
    if (q.hiding < 0) {
      // There you are.
      if (dist(p, q) > 20 || this.social < 0.3) return false;
      this.job = { do: 'follow', who: q.id, until: this.now + 12 + this.social * 15, side: bots.range(-1, 1), still: 0 };
      return true;
    }
    const taken = job.spot >= 0 && world.players.some((f) => f.hiding === job.spot);
    const full = p.carry >= 0 || p.grip >= 0;
    if (taken || (job.spot >= 0 && full) || (job.spot < 0 && this.now > job.next)) Object.assign(job, this.shelter(q));
    o.to = job.to;
    o.stop = job.spot >= 0 ? 0.5 : 0.8;
    o.run = job.spot >= 0 && this.heartbeat() > 0 && p.stamina > 20;
    if (!this.body.arrived()) return true;
    if (job.spot >= 0) {
      o.press.push('tapUse');
      this.hid = this.now;
      this.patience = 6 + this.calm * 8;
      // Somebody was quicker, or something is in the way.
      if ((job.tries = (job.tries ?? 0) + 1) > 12) Object.assign(job, { spot: -1, to: { x: p.x, z: p.z } });
      return true;
    }
    this.lookAbout(1.4, 1, angleTo(q, p));
    return true;
  }

  /** Go and get someone, then show them the way. */
  private lead(job: Job & { do: 'lead' }): boolean {
    const { p, o, bots, world } = this;
    const q = world.players[job.who];
    const item = world.items[job.item];
    const at = this.known.get(item.id);
    if (!at || item.holder !== ON_GROUND || q.status !== 'up') return false;
    if (this.now > job.until) {
      this.ban(`lead${item.id}`, 25);
      return false;
    }
    bots.claim(`lead${item.id}`, p.id, 3);
    const d = dist(p, q);
    const near = dist(q, at) < 7;
    if (near) {
      // A jammed part wants them close to it.
      const jam = isJammed(item) && !isKnot(item) && q.hold > 0;
      if (!jam) this.stand(at, 1.6);
      else if (reach(p, item) < AT_HAND - 0.05) this.body.halt();
      else [o.to, o.stop] = [at, 1];
      o.look = Math.sin(this.now * 1.3) > 0 && q.hold <= 0 ? angleTo(p, q) : angleTo(p, at);
      // They pull, so we pull.
      if (item.stuck > 0 && q.hold > 0) o.use = true;
      else this.beckon();
    } else if (d > 13) {
      o.to = q;
      o.stop = 4;
      o.run = d > 18 && p.stamina > 15;
    } else if (dist(p, at) > dist(q, at) - 6 || d < 7) {
      // Ahead of them, towards the thing.
      o.to = at;
      o.stop = 2;
      o.run = false;
    } else {
      this.body.halt();
      o.look = angleTo(p, q);
      this.beckon();
    }
    return true;
  }

  // --- The traitor -----------------------------------------------------------------------

  /** Someone who could tell on you. */
  private witness(): Player | undefined {
    const { p, bots } = this;
    return bots.near(p, 26, (q) => q.role !== 'killer' && q.status === 'up' && q.hiding < 0 && (dist(p, q) < 6 || clearLine(p, q)));
  }

  private nowhere(): Vec2 {
    const { bots } = this;
    const far = [...bots.haunts].filter((h) => dist(h, BOAT) > 45 && dist(h, BOAT) < 85);
    const h = far.length ? far[Math.floor(bots.rng() * far.length)] : bots.haunts[0];
    return bots.spot(h, 30, 14) ?? h;
  }

  /** A part it stole, or the last one missing: that never goes to the boat, whoever is looking. */
  private get sly(): boolean {
    return this.now - this.robbed < 80 || this.world.items.filter((i) => isPart(i) && i.holder !== IN_BOAT).length <= 1;
  }

  private stash(job: Job & { do: 'stash' }): boolean {
    const { p, o } = this;
    if (p.carry < 0) return false;
    // Company: act as if it is on its way to the boat.
    const caught = this.now - this.robbed < 28;
    o.run = caught && p.stamina > 10;
    if (this.witness() && !this.sly) {
      o.to = HELM;
      if (dist(p, BOAT) < 9) return false;
    } else o.to = job.to;
    o.stop = 1.5;
    // He stands on the way there, and they would run up to him and back for ever: then here will do.
    if (this.now > job.until || (o.to === job.to && this.body.arrived())) {
      this.known.delete(p.carry);
      this.ban(`fetch${p.carry}`, 400);
      o.press.push('drop');
      return false;
    }
    return true;
  }

  private rob(job: Job & { do: 'rob' }): boolean {
    const { p, o, world } = this;
    if (this.now > job.until || world.sailing > 0 || !world.items.some((i) => i.holder === IN_BOAT)) {
      this.robNext = this.now + 20;
      return false;
    }
    o.to = HELM;
    o.stop = 0.9;
    o.run = this.bots.game.boatReady() && p.stamina > 20;
    if (dist(p, BOAT) > BOAT_REACH - 0.4) return true;
    if (!this.body.arrived()) return true;
    const alone = !this.witness();
    // With the engine running there is nothing left to lose.
    if (alone || world.engine > 0.45) {
      o.look = angleTo(p, BOAT);
      if (Math.abs(angleBetween(p.aim, o.look)) < 0.5) {
        o.press.push('feed');
        this.robNext = this.now + 85 + this.bots.rng() * 60;
        this.robbed = this.now;
        this.harm++;
        return false;
      }
    } else {
      this.lookAbout(1.2, 1.4, angleTo(p, pierPoint(0)));
      // They will not leave. Hanging about here looks odd, so do something else first.
      this.lurking += 0.1;
      if (this.lurking > 14 && !this.bots.game.boatReady()) {
        this.lurking = 0;
        this.robNext = this.now + 35;
        return false;
      }
    }
    return true;
  }

  /** Somebody ran off with a part. After them. */
  private catch(job: Job & { do: 'catch' }): boolean {
    const { p, o, bots, world } = this;
    const q = world.players[job.who];
    if (this.now > job.until || q.status !== 'up' || (q.carry < 0 && !q.caught && !job.unsure) || (job.unsure && (q.limp > 0 || q.caught)) || dist(p, q) > 34) {
      this.alarm = 0;
      return false;
    }
    const d = dist(p, q);
    o.to = { x: q.x + q.vx * 0.3, z: q.z + q.vz * 0.3 };
    o.stop = 0.7;
    o.run = true;
    o.panic = true;
    if (d < 9) o.look = angleTo(p, { x: q.x + (q.vx * d) / 16, z: q.z + (q.vz * d) / 16 });
    const aimed = o.look !== undefined && Math.abs(angleBetween(p.aim, o.look)) < 0.15;
    if (aimed && d < 1.6 && bots.chance(0.5)) o.press.push('act');
    else if (aimed && d > 2.5 && p.food > 0 && this.now > this.throwNext) {
      o.press.push('feed');
      this.throwNext = this.now + 1.5;
    } else if (d < 3 && runs(p) && p.grounded && bots.chance(0.15)) o.press.push('dive');
    return true;
  }

  /** The traitor tells the killer where a friend is, when nobody thinks about the traitor. */
  private whisper(): void {
    const { p, bots } = this;
    // Paid is not won yet: fewer than half may get away. But every time leaves more on the hands.
    if (!this.due || p.trick > 0 || p.caught || p.carry >= 0 || !bots.chance(p.deal === Deal.paid ? 0.005 : 0.02)) return;
    if (dist(p, BOAT) < BOAT_REACH + 1 || dist(p, bots.game.totem) < 3) return;
    const friend = bots.near(p, 24, (q) => q.role === 'survivor' && q.status === 'up');
    // Nobody near: a scream where the others are, if they happen to look that way.
    if (!friend) {
      const far = bots.near(p, 60, (q) => q.role === 'survivor' && q.status === 'up' && dist(p, q) > 26);
      if (far && p.food <= 0 && Math.abs(angleBetween(p.aim, angleTo(p, far))) < 0.4) this.o.press.push('feed');
      return;
    }
    if (friend && (friend.carry >= 0 || bots.chance(0.3)) && this.heartbeat() < 0.2) this.o.press.push('feed');
  }

  /** Helps a friend out of a snare. */
  private untie(): boolean {
    const { p, o, bots } = this;
    const q = bots.near(p, 7, (f) => f.snared > 0.6 && f.role !== 'killer');
    if (!q || p.role === 'traitor') return false;
    this.mood = 'untie';
    o.to = q;
    o.stop = 1.3;
    o.run = true;
    if (reach(p, q) < 1.9) o.press.push('tapUse');
    return true;
  }

  /** Somebody sits in the cannon and looks at them: a light. */
  private sparks(): boolean {
    const { p, o, bots, world } = this;
    const [gun, who] = [theGun(), world.players[world.cannon?.who ?? -1]];
    if (!gun || !who || who.bot || lit(world) || who.poseTime < 2.5 || dist(p, gun) > 16 || Math.abs(p.y - gun.y) > 3) return false;
    if (bots.claimed('cannon', p.id)) return false;
    bots.claim('cannon', p.id, 2);
    this.mood = 'cannon';
    o.look = angleTo(p, gun);
    if (cannonFor(world, p) === 'light') {
      this.body.halt();
      o.press.push('tapUse');
      return true;
    }
    this.stand(gun, 1.9);
    return true;
  }

  /** Lets up the tree of a rope loop they have seen, while nothing is wrong and their hands are free. */
  private unloop(): boolean {
    const { p, o, world } = this;
    const n = world.nooses?.[this.loop.id];
    if (!n || n.off || this.now > this.loop.until || this.heartbeat() > 0 || p.carry >= 0 || p.grip >= 0) return false;
    this.mood = 'untie';
    o.look = angleTo(p, n);
    if (reach(p, n) > 1.9) {
      o.to = n;
      o.stop = 1.8;
      return true;
    }
    this.body.halt();
    // In reach of a hiding place the same key hides.
    if (nearestSpot(p) >= 0) return false;
    if (nooseAhead(world, p) === n) o.press.push('tapUse');
    return true;
  }

  // --- Little things ---------------------------------------------------------------------

  /** Beside something, not on top of it. */
  private stand(at: Vec2, off: number): void {
    const { p, o } = this;
    if (dist(p, at) < off + 0.8 && dist(p, at) > 1) return this.body.halt();
    const a = angleTo(at, p);
    o.to = { x: at.x + Math.sin(a) * off, z: at.z + Math.cos(a) * off };
    o.stop = 0.5;
  }

  /** Hopping on the spot: over here! */
  private beckon(): void {
    if (this.now < this.hopNext || !this.p.grounded) return;
    this.hopNext = this.now + 0.55 + (this.bots.chance(0.4) ? 2.5 : 0);
    this.o.press.push('jump');
  }

  /** People jump for no reason on a long walk. */
  private hop(): true {
    if (this.p.grounded && this.p.speed > 3 && this.p.carry < 0 && this.bots.chance(0.004 * this.greedy)) this.o.press.push('jump');
    return true;
  }

  private lookAbout(wide: number, seconds: number, round = this.p.aim): void {
    if (this.now > this.gazeTime) {
      this.gaze = round + this.bots.range(0.35, 1) * wide * (this.bots.chance(0.5) ? 1 : -1);
      this.gazeTime = this.now + seconds * this.bots.range(0.6, 1.5);
    }
    this.o.look = this.gaze;
  }
}

const keyOf = (job: Job) => (job.do === 'crack' ? `crack${job.item}` : 'haunt' in job ? `explore${job.haunt.name}` : 'item' in job ? `fetch${job.item}` : 'who' in job ? `${job.do}${job.who}` : job.do);
