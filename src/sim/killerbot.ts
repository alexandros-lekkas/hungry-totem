/** How a computer killer hunts: looks, listens, creeps up, chases, loses people and gives up. */
import { running } from './gadgets';
import { litUp } from './flare';
import { useOf } from './uses';
import { Nook } from './nook';
import { Claws, LEAP, STOPS, SUNK, UNSEEN, isOneTooMany, lush, masked, overWater, posing, watched } from './gimmick';
import { ON_GROUND, isPart, type GameEvent, type Player, nearestSpot } from './game';
import { BOAT, CAMP, HIDING_SPOTS, clamp, clearLine, dist, landHeight, pierPoint, storey, type Vec2 } from './island';
import { STANDS } from './bored';
import { Pose, angleBetween, reach, runs } from './move';
import { landing, theGun } from './shot';
import { drowned } from './crackers';
import { LOUD, ringing } from './noise';
import { absent } from './prowl';
import { open, raised } from './path';
import { perchOf, trunkOf } from './trees';
import { Sapper } from './powderbot';
import { Body, angleTo } from './botbody';
import { fanOf, type Fan } from './twists/fans';
import { Ripper } from './balloonbot';
import type { Bots, Brain, Haunt } from './bots';

type Mood = 'roam' | 'listen' | 'check' | 'stare' | 'creep' | 'chase' | 'search' | 'siege' | 'gloat';

/** What the killer knows about one person. */
interface Prey {
  /** 0 to 1: how sure it is that something is there. */
  notice: number;
  seen: number;
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  hp: number;
  /** Not interested in this one until then. */
  bored: number;
  hits: number;
  /** How often it was knocked down, and whether it is down now. */
  downs: number;
  out: boolean;
  /** Lost out of sight how often in a row, and when last. */
  slips: number;
  slipped: number;
  /** Let go until then, after a hit or two. */
  mercy: number;
  /** The hiding place he watched them get into, or -1. */
  into: number;
}

export class KillerBrain implements Brain {
  readonly body: Body;
  mood: Mood = 'roam';
  private since = 0;
  private until = 0;
  private prey = new Map<number, Prey>();
  private target = -1;
  private chaseFrom = 0;
  private bestGap = 99;
  private bestGapTime = 0;
  /** How long the one it wants has been just out of reach, up on something. */
  private below = 0;
  /** Up there. Leave them until they come down, or until then. */
  private perched = { id: -1, until: 0 };
  private flipUntil = 0;
  private inRange = 0;
  private visited = new Map<Haunt, number>();
  private haunt?: Haunt;
  private route: Vec2[] = [];
  /** Hiding spots to look into, or places to look around, after losing someone. */
  private checks: { at: Vec2 & { y?: number }; spot: number; /** Strolls there, as if he had given up. */ leaves?: boolean }[] = [];
  private noise?: { x: number; z: number; y?: number; time: number; loud: number; bush?: boolean };
  private shunned?: { x: number; z: number; until: number };
  private boatUntil = 0;
  private gaze = 0;
  private gazeTime = 0;
  private pause = 0;
  private curious = 0;
  private temper: number;
  readonly fan?: Fan;
  private readonly ripper: Ripper;
  private readonly sapper: Sapper;

  constructor(private bots: Bots, private p: Player) {
    this.body = new Body(bots.game, bots.planner, bots.rng, p, 0.85 + bots.rng() * 0.2);
    this.temper = bots.rng();
    this.sapper = new Sapper(bots, p, this.body, this.temper);
    this.fan = fanOf(bots, p, this.body, 0);
    this.ripper = new Ripper(bots, p, this.body);
  }

  private get now() {
    return this.bots.now;
  }

  private be(mood: Mood, seconds = 0): void {
    this.mood = mood;
    this.since = this.now;
    this.until = this.now + seconds;
  }

  private deaf = 0;
  hear(e: GameEvent): void {
    const { bots } = this;
    if (e.type === 'ping' && e.why !== 'shot' && e.why !== 'blast') {
      // Everyone gets these on the map. A ghost is not worth much of a walk.
      if (e.why === 'flare') return;
      if (e.why === 'boo') return this.bots.chance(0.3) && dist(e, this.p) < 40 ? this.listenTo(e, 5, 1) : undefined;
      if (e.why === 'boat' && this.now < this.boatUntil && this.bots.game.world.engine <= 0) return;
      // It has just been there, or it does not feel like it.
      // Nor does it cross the whole island for a rumour.
      const bush = e.why === 'cough';
      // A loud fit close by he never lets pass.
      if (e.why !== 'boat' && !(bush && dist(e, this.p) < 30) && (this.now < this.deaf || bots.chance(dist(e, this.p) > 85 ? 0.5 : 0.15))) return;
      this.deaf = this.now + bots.range(12, 28);
      this.noise = { x: e.x, z: e.z, time: this.now, loud: 3, bush };
      return;
    }
    if (e.type === 'shot') {
      // Everybody on the island knows where that was. He goes and looks, unless he has something better.
      if (e.hit !== this.p.id) this.noise = { x: e.x, z: e.z, time: this.now, loud: 3 };
      return;
    }
    if (e.type === 'blast') {
      if (dist(e, this.p) > 8) this.noise = { x: e.x, z: e.z, time: this.now, loud: 3 };
      return;
    }
    if (e.type !== 'sound') return;
    if (e.name === 'crackers') {
      // He takes it for a musket, once. If he has nobody before him, he goes there.
      if (dist(e, this.p) > 6) this.noise = { x: e.x, z: e.z, time: this.now, loud: 3 };
      return;
    }
    // Lost in the bangs.
    if (drowned(bots.game.world, e)) return;
    // The bang is heard everywhere, and whoever looks up sees where they come down.
    if (e.name === 'cannon') {
      const flies = bots.game.world.players.find((q) => q.pose === Pose.fly);
      const gun = theGun();
      const to = (flies && gun && landing(gun, flies.yaw)) || e;
      if (!flies && dist(e, this.p) > 60) return;
      this.noise = { x: to.x + bots.range(-6, 6), z: to.z + bots.range(-6, 6), time: this.now, loud: 3 };
      return;
    }
    // Something stuck groans far off (toll.ts). Often he goes and looks, at a walk. Close by he has heard the work itself.
    if (e.name === 'groan') {
      const far = dist(e, this.p);
      if (far < 45 || far > 170 || this.now < this.deaf || bots.chance(far > 85 ? 0.5 : 0.25)) return;
      this.deaf = this.now + bots.range(12, 28);
      return this.listenTo(e, far * 0.6, 2);
    }
    const loud = LOUD[e.name] ?? 0;
    const d = dist(this.p, e);
    if (!loud || d > loud * (1 - this.bots.ease * 0.4) || d < 2.5) return;
    // Leaves or a lid close by: somebody gets in or out there, if he has an ear for it just now.
    this.listenTo(e, d, 1, (e.name === 'hide' || e.name === 'cough') && bots.chance(0.6 * (1 - bots.ease)));
  }

  private listenTo(at: Vec2 & { y?: number }, d: number, loud: number, bush = false): void {
    if (this.noise && this.now - this.noise.time < 5 && this.noise.loud > loud) return;
    // You can tell the direction of a sound better than how far off it is.
    const blur = d * 0.22;
    this.noise = { x: at.x + this.bots.range(-blur, blur), z: at.z + this.bots.range(-blur, blur), time: this.now, loud, bush };
    // Overhead: up there, not under it.
    if (at.y !== undefined && storey(at as Vec2 & { y: number })) Object.assign(this.noise, { x: at.x, z: at.z, y: at.y });
  }

  think(): void {
    const { bots } = this;
    const o = this.body.orders;
    o.use = false;
    o.look = undefined;
    o.shun = undefined;
    o.panic = false;
    if (bots.game.world.killerWait > 0 || bots.game.world.phase !== 'play') {
      this.body.halt();
      this.lookAbout(1.4, 3);
      return;
    }
    // In the ground, or just out of it: he has no idea yet where he is.
    if (this.p.under > 0) {
      if (this.mood !== 'roam') this.quit();
      this.route = [];
      this.noise = this.haunt = undefined;
      this.body.halt();
      return this.p.under > STANDS ? this.lookAbout(1.6, 0.8) : undefined;
    }
    if (this.sapper.flees()) return;
    this.sense();
    if (posing(this.p)) return this.lie();
    const q = this.pick();
    const hunting = this.mood === 'stare' || this.mood === 'creep' || this.mood === 'chase';
    if (this.mood === 'gloat') return this.gloat();
    if (!hunting && !q && this.fan?.wants(90)) {
      if (this.fan.step()) return;
      this.fan.over();
    }
    if (!hunting && !q && this.ripper.wants()) {
      if (this.ripper.step()) return;
      this.ripper.over();
    }
    if (q && (!hunting || q.id !== this.target)) this.spot(q);
    switch (this.mood) {
      case 'stare': return this.stare();
      case 'creep': return this.creep();
      case 'chase': return this.chase();
      case 'search': return this.search();
      case 'check': return this.check();
      case 'siege': return this.siege();
      case 'listen': return this.listen();
      case 'roam': return this.roam();
    }
  }

  // --- Eyes and ears ---------------------------------------------------------------

  private known(q: Player): Prey {
    let k = this.prey.get(q.id);
    if (!k) this.prey.set(q.id, (k = { notice: 0, seen: -99, x: q.x, z: q.z, y: q.y, vx: 0, vz: 0, hp: q.hp, bored: 0, hits: 0, downs: 0, out: false, slips: 0, slipped: -99, mercy: 0, into: -1 }));
    return k;
  }

  private sense(): void {
    const { p, bots } = this;
    const { ease } = bots;
    for (const q of bots.game.world.players) {
      if (q.role === 'killer') continue;
      const k = this.known(q);
      const d = dist(p, q);
      if (q.hp < k.hp && d < 5) this.landed(q, k);
      k.hp = q.hp;
      if (q.status !== 'up' && !k.out) {
        k.out = true;
        k.downs++;
      } else if (q.status === 'up' && k.out) {
        // Back on their feet. Let them run: there are others, and it is no fun otherwise.
        k.out = false;
        k.hits = 0;
        k.bored = Math.max(k.bored, this.now + 14 + k.downs * 8 + (q.bot ? 0 : ease * 25));
      }
      if (q.hiding < 0) k.into = -1;
      else if (k.notice >= 1 && this.now - k.seen < 0.25) k.into = q.hiding;
      if (q.status !== 'up' || q.hiding >= 0 || absent(bots.game.world, q)) {
        k.notice = Math.max(0, k.notice - 0.1);
        this.boots(q, d);
        continue;
      }
      const hunted = q.id === this.target && this.now - k.seen < 1.5;
      // Whoever stands under a flare can be seen from far away.
      const range = litUp(bots.game.world, q) ? 48 : (q.lantern && q.carry < 0 ? 31 : 18) * (runs(q) ? 1.2 : q.speed < 0.5 ? 0.8 : 1) * (1 - ease * 0.35) * (hunted ? 1.25 : 1);
      // However gentle, it never looks past someone who stands in plain view.
      if ((d < 2.2 && (Math.abs(q.y - p.y) < 1.8 || !(storey(p) || storey(q)))) || bots.sees(p, q, Math.max(range, 14), hunted ? 1.25 : 0.9)) {
        const gain = Math.max(d < 12 ? 0.11 : 0.04, 0.1 * Math.min(3.2, (range / Math.max(d, 3)) ** 1.4) * (1 - ease * 0.5));
        k.notice = Math.min(1.4, k.notice + (hunted ? 1 : gain));
        if (k.notice >= 1) Object.assign(k, { seen: this.now, x: q.x, z: q.z, y: q.y, vx: q.vx, vz: q.vz });
      } else {
        k.notice = Math.max(0, k.notice - 0.05);
        // Running feet.
        if (runs(q) && q.grounded && !drowned(bots.game.world, q) && d < 13 * ringing(q) * (1 - ease * 0.5) && this.mood !== 'chase' && bots.chance(0.08)) this.listenTo(q, d, 1);
      }
    }
  }

  private looked = 0;
  /** Somebody's boots hang out of a tree he comes past. Mostly he looks up, not always, and only from close by. */
  private boots(q: Player, d: number): void {
    const { bots, p } = this;
    if (q.status !== 'up' || !perchOf(q.hiding) || d > 10 || this.now < this.looked || this.mood === 'chase') return;
    if (!bots.sees(p, q, 10, 1)) return;
    this.looked = this.now + 2.5;
    if (!bots.chance(0.55 * (1 - bots.ease * 0.6))) return;
    this.looked = this.now + 6;
    this.checks = [{ at: HIDING_SPOTS[q.hiding], spot: q.hiding }];
    this.be('search', 9);
  }

  private landed(q: Player, k: Prey): void {
    if (q.id !== this.target && dist(this.p, q) > 4) return;
    k.hits++;
    this.target = q.id;
    // Enjoy it for a moment. That is their chance to get away.
    this.be('gloat', q.status === 'down' ? 2.6 : 1.5 + this.temper * 0.6 + this.bots.ease * 1.8);
    if (q.status === 'down') this.shunned = { x: q.x, z: q.z, until: this.now + 32 };
    else {
      // It plays with its food: after two in a row, or one if it is a gentle night, that one gets away for now.
      const { ease } = this.bots;
      if (k.hits >= 2 || this.bots.chance(q.bot ? 0 : ease)) {
        k.hits = 0;
        k.mercy = this.now + this.bots.range(5, 8) + ease * 14;
      }
    }
  }

  /** The best person to go for among those it can see. */
  private pick(): Player | undefined {
    let best: Player | undefined;
    let bestScore = Infinity;
    for (const q of this.bots.game.world.players) {
      if (q.role === 'killer') continue;
      const k = this.known(q);
      if (k.notice < 1 || this.now - k.seen > 0.3 || q.status !== 'up') continue;
      if (q.id === this.perched.id && this.now < this.perched.until && q.y - this.p.y > 1.1) continue;
      if (this.now < k.mercy || (this.now < k.bored && dist(this.p, q) > 3.5 && k.downs > 0)) continue;
      let score = dist(this.p, q) + k.hits * 3 + k.downs * 5 + (this.now < k.bored ? 16 : 0);
      if (!q.bot) score += this.bots.ease * 7;
      if (q.id === this.target) score = score * 0.55 - 2;
      if (this.now < k.bored && score > 22) continue;
      if (score < bestScore) {
        bestScore = score;
        best = q;
      }
    }
    return best;
  }

  /** Someone is there. What now? */
  private spot(q: Player): void {
    const d = dist(this.p, q);
    const aware = Math.abs(angleBetween(q.aim, angleTo(q, this.p))) < 0.9;
    const again = q.id === this.target && this.mood === 'search';
    this.target = q.id;
    this.chaseFrom = this.now;
    this.bestGap = 99;
    this.bestGapTime = this.now;
    this.inRange = 0;
    if (this.bots.game.world.killerLook === 'clown' && this.p.trick <= 0 && !masked(this.p) && this.p.carry < 0 && d > 8 && !(aware && d < 16)) {
      // Nobody is looking: he puts on a friend's face and strolls over.
      this.body.orders.press.push('feed');
      return this.be('creep', 13);
    }
    // They have not seen him and come this way: he is a battery before they look up.
    const comes = q.speed > 1 && (q.vx * (this.p.x - q.x) + q.vz * (this.p.z - q.z)) / (d * q.speed) > 0.3;
    if (this.bots.game.world.killerLook === 'junkman') this.waits = false;
    if (!aware && d > 11 && Math.abs(q.y - this.p.y) < 2 && this.settle(comes ? 0.9 : 0.35, 'met')) return;
    // Out of the bush only for somebody close by.
    if (this.p.guise === UNSEEN && this.mood === 'listen' && d > 7) { this.target = -1; return; }
    if (again || d < 8) return this.be('chase');
    if (!aware && !runs(q) && this.bots.chance(0.65)) return this.be('creep', 13);
    if (d > 10 && this.bots.chance(0.55 + this.bots.ease * 0.4)) return this.be('stare', this.bots.range(0.9, 2.1) + this.bots.ease);
    this.be('chase');
  }

  // --- Moods ---------------------------------------------------------------------------

  private get hunted(): Player {
    return this.bots.game.world.players[this.target];
  }

  /** Stands still at the edge of the mist, facing you. */
  private stare(): void {
    const q = this.hunted;
    const k = this.known(q);
    this.body.halt();
    this.body.orders.look = angleTo(this.p, k);
    if (this.now > this.until || dist(this.p, k) < 7 || (runs(q) && this.now - this.since > 0.6)) this.be('chase');
  }

  /** Walks up from behind and stops when you turn round. */
  private creep(): void {
    const { p } = this;
    const q = this.hunted;
    const k = this.known(q);
    const o = this.body.orders;
    const d = dist(p, k);
    const sight = this.now - k.seen < 0.4;
    const face = masked(p);
    const watched = !face && sight && Math.abs(angleBetween(q.aim, angleTo(q, p))) < 0.6 && d < 24;
    if (d < (face ? 2.6 : 6.5) || (sight && runs(q) && d < 20) || this.now > this.until) return this.be('chase');
    if (!sight && this.now - k.seen > 2.5) return this.lose();
    o.look = angleTo(p, k);
    if (watched) {
      this.body.halt();
      if (d < 12) this.be('stare', 0.7);
      return;
    }
    o.to = { x: k.x, z: k.z, y: k.y };
    o.stop = 1;
    o.run = d > 22;
  }

  private chase(): void {
    const { p, bots } = this;
    const q = this.hunted;
    const k = this.known(q);
    const o = this.body.orders;
    const gone = this.now - k.seen;
    if (q.status !== 'up' || gone > 1.2) return q.status === 'up' ? this.lose() : this.quit();
    const d = dist(p, k);
    if (d < this.bestGap - 1.5) {
      this.bestGap = d;
      this.bestGapTime = this.now;
    }
    // Found out: no use in strolling any more.
    if (masked(p) && d > 3.2) o.press.push('feed');
    const patience = (24 + this.temper * 10) * (1 - bots.ease * 0.45);
    if (this.now - this.chaseFrom > patience && d > 3.2) {
      // Enough. Somebody else will be easier.
      k.bored = this.now + 22;
      return this.quit();
    }
    // Up on a ledge. Glare at them for a bit, then wander off: they have to come down some time.
    this.below = d < 7 && q.y - p.y > 1.3 && p.cooldown <= 0 && (this.body.stuck || this.body.low) ? this.below + 0.1 : Math.max(0, this.below - 0.04);
    // As high as his arms reach he comes after them.
    if (this.below > 1.5 && d < 3.5 && q.y - p.y < 3 && Math.floor(this.below * 10) % 16 === 0) this.body.scale(q);
    if (this.body.stuck && q.y - p.y > 1.3 && d < 14 && (this.below > 1.4 || (this.body.lost && d > 4))) return this.besiege(q, k);
    if (this.below > 6 || (this.now - this.chaseFrom > patience * 1.6 && this.now - this.bestGapTime > 3)) {
      this.below = 0;
      this.perched = { id: q.id, until: this.now + 25 };
      k.bored = this.now + 25;
      return this.quit();
    }
    // Round and round the same rock: come from the other side.
    if (this.now - this.bestGapTime > 4.5 && this.now > this.flipUntil + 4) {
      this.flipUntil = this.now + 1.5;
      this.bestGapTime = this.now;
      this.bestGap = d;
    }
    if (this.trick(q, k, d, gone)) return;
    const lead = this.now < this.flipUntil ? 1.7 : clamp((d - 1.5) / 7, 0, 0.85) * (1 - bots.ease * 0.5);
    const to = { x: k.x + k.vx * (lead + gone), z: k.z + k.vz * (lead + gone), y: k.y };
    const cut = lead > 0.1 && (this.body.low || Math.abs(k.y - p.y) < 1.5) && open(to) && clearLine(q, to);
    o.to = cut ? to : { x: k.x, z: k.z, y: k.y };
    o.stop = 0.7;
    o.panic = true;
    o.run = d > 2.6 && (p.stamina > 12 || d < 9) && !(bots.ease > 0.5 && this.now - this.since < 1);
    if (d < 9 && gone < 0.3) o.look = angleTo(p, { x: k.x + k.vx * 0.2, z: k.z + k.vz * 0.2 });
    // Swing where they will be when the weapon comes down.
    const soon = Math.hypot(k.x + (k.vx - p.vx * 0.6) * 0.28 - p.x, k.z + (k.vz - p.vz * 0.6) * 0.28 - p.z);
    const aimed = Math.abs(angleBetween(p.aim, angleTo(p, k))) < 0.5;
    if (gone < 0.2 && soon < 2.5 && aimed && Math.abs(k.y - p.y) < 1.8 && q.limp <= 0 && q.safe <= 0.2) {
      this.inRange += 0.1;
      if (this.inRange > 0.05 + bots.ease * 0.25 && p.cooldown <= 0) {
        o.press.push('act');
        this.inRange = 0;
      }
    } else this.inRange = 0;
    // A crate in the doorway does not stay there.
    if (p.speed < 1.5 && p.cooldown <= 0 && bots.game.world.props.some((b) => b.kind !== 'ball' && dist(b, p) < 1.7 && Math.abs(b.y - p.y) < 1.5) && bots.chance(0.3)) o.press.push('act');
    if (this.body.lost) {
      this.body.lost = false;
      if (d > 4) this.lose();
    }
  }

  private lair: Vec2 & { gift?: Vec2 } = { x: 0, z: 0 };
  /** No way up to them. He lays something where they will come down, goes behind the next corner and waits there. */
  private besiege(q: Player, k: Prey): void {
    const { p, bots } = this;
    const around = (r: number, i: number, n: number) => ({ x: k.x + Math.sin((i * Math.PI * 2) / n) * r, z: k.z + Math.cos((i * Math.PI * 2) / n) * r });
    const down = [1.5, 2.5, 3.5, 5].flatMap((r) => Array.from({ length: 8 }, (_, i) => around(r, i, 8))).find((at) => open(at)) ?? { x: p.x, z: p.z };
    const hidden = [6, 8, 10.5].flatMap((r) => Array.from({ length: 12 }, (_, i) => around(r, i, 12)))
      .filter((at) => open(at) && !clearLine({ ...at, y: landHeight(at.x, at.z) }, q));
    const cost = (at: Vec2) => dist(at, down) + dist(at, p) * 0.4;
    const lair = hidden.sort((a, b) => cost(a) - cost(b))[0] ?? bots.spot(down, 13, 9);
    this.below = 0;
    this.body.lost = false;
    this.perched = { id: q.id, until: this.now + 30 };
    if (!lair) {
      k.bored = this.now + 25;
      return this.quit();
    }
    const gift = ['hermit', 'clown'].includes(bots.game.world.killerLook) && p.trick <= 0 && p.carry < 0 && dist(down, p) < 9;
    this.lair = { ...lair, gift: gift ? down : undefined };
    this.be('siege', 17 + this.temper * 9);
  }

  private siege(): void {
    const { p, lair } = this;
    const o = this.body.orders;
    const k = this.prey.get(this.target);
    if (this.now > this.until || !k || this.body.lost) {
      this.body.lost = false;
      if (k) k.bored = this.now + 12;
      return this.quit();
    }
    o.to = lair.gift ?? lair;
    o.stop = 0.8;
    o.run = false;
    if (!this.body.arrived()) return;
    this.body.halt();
    if (lair.gift) {
      lair.gift = undefined;
      o.press.push('feed');
    } else o.look = angleTo(p, k) + Math.sin(this.now * 0.7) * 0.35;
  }

  // --- Tricks ------------------------------------------------------------------------

  private hooking = 0;
  /** The fisherman's hook flies where he looks, half a second after he winds up. So he looks ahead. */
  private trick(q: Player, k: Prey, d: number, gone: number): boolean {
    const { p, bots } = this;
    const o = this.body.orders;
    if (bots.game.world.killerLook !== 'fisherman') return false;
    const ahead = (seconds: number) => angleTo(p, { x: k.x + k.vx * seconds, z: k.z + k.vz * seconds });
    if (this.now < this.hooking) {
      this.body.halt();
      o.panic = true;
      const miss = Math.sin(this.now * 3 + this.temper * 9) * (0.03 + bots.ease * 0.14);
      o.look = ahead(Math.max(0, this.hooking - this.now)) + miss;
      return true;
    }
    if (p.trick > 0 || p.windup > 0 || p.carry >= 0 || gone > 0.15 || d < 5 || d > (overWater(k.x + (p.x - k.x) * 0.4, k.z + (p.z - k.z) * 0.4) ? 16 : 11) || q.safe > 0 || q.limp > 0) return false;
    if (this.now - this.since < 0.8 + bots.ease * 3 || !bots.chance(0.12) || !clearLine(p, { x: k.x + k.vx * 0.5, z: k.z + k.vz * 0.5 })) return false;
    if (Math.abs(angleBetween(p.aim, ahead(0.5))) > 0.5) return false;
    o.press.push('feed');
    this.hooking = this.now + 0.55;
    return true;
  }

  /** Snares go where people have to walk, presents where people look for food. */
  private leaveSomething(): void {
    const { p, bots } = this;
    const look = bots.game.world.killerLook;
    if (look === 'fisherman' || look === 'junkman' || p.trick > 0 || p.carry >= 0) return;
    const here = bots.game.world.items.some((i) => isPart(i) && i.holder === ON_GROUND && i.lost <= 0 && dist(i, p) < 7);
    const lying = bots.game.world.items.some((i) => (i.kind === 'snare' || i.fake) && i.holder === ON_GROUND && dist(i, p) < 9);
    if (!lying && bots.chance(here || dist(p, BOAT) < 26 ? 0.9 : 0.4 * (1 - bots.ease * 0.6))) this.body.orders.press.push('feed');
  }

  private gloat(): void {
    const q = this.hunted;
    const o = this.body.orders;
    this.body.halt();
    o.look = angleTo(this.p, q);
    if (this.now < this.until) return;
    if (q.status !== 'up') {
      // That one has had enough for a while, if somebody gets them back on their feet.
      const k = this.known(q);
      k.bored = this.now + 55;
      k.hits = 1;
      // Friends come for them. They find a part beside them, that was not there before.
      if (this.settle(0.6, 'bait')) return;
      return this.quit();
    }
    this.chaseFrom = this.now - 8;
    this.bestGapTime = this.now;
    const prey = this.known(q);
    if (this.now < prey.mercy) {
      // Strolls after them a little way, for show, and then goes for somebody else.
      this.shunned = { x: q.x, z: q.z, until: this.now + 12 };
      this.target = -1;
      this.haunt = undefined;
      this.noise = undefined;
      this.checks = [{ at: { x: this.p.x + (prey.x - this.p.x) * 0.6, z: this.p.z + (prey.z - this.p.z) * 0.6, y: prey.y }, spot: -1 }];
      return this.be('search', 4);
    }
    if (this.now - this.known(q).seen < 0.6) this.be('chase');
    else this.lose();
  }

  /** Stop hunting and go somewhere else. */
  private quit(): void {
    this.target = -1;
    this.haunt = undefined;
    this.noise = undefined;
    this.be('roam');
  }

  /** They were here a moment ago. */
  private lose(): void {
    const { bots, p } = this;
    const k = this.prey.get(this.target);
    if (!k) return this.quit();
    k.slips = this.now - k.slipped < 14 ? k.slips + 1 : 1;
    k.slipped = this.now;
    // They got in before his eyes. Now and then he goes straight for it, else he looks beside it, strolls off and turns round: time to slip out.
    const saw = k.into >= 0;
    // Round the corner they cannot see him either: they look back and there is only a part. Not for somebody who stands still, or upstairs.
    if (!saw && Math.hypot(k.vx, k.vz) > 1 && Math.abs(k.y - p.y) < 1.5 && this.settle(0.5, 'corner')) return;
    const watched = saw && bots.chance(0.3 - bots.ease * 0.2);
    if (k.slips >= 4 && !saw) {
      // In and out of sight for ever. Try something else.
      k.slips = 0;
      k.bored = this.now + 20;
      return this.quit();
    }
    const v = Math.hypot(k.vx, k.vz);
    const ahead = { x: k.x + k.vx * 0.9, z: k.z + k.vz * 0.9 };
    // Otherwise he only knows where they vanished. He tries the nearest place to hide more often than not, the others now and then.
    const near = HIDING_SPOTS.map((h, i) => ({ at: h, spot: i, d: dist(h, ahead) })).filter((s) => s.d < 11).sort((a, b) => a.d - b.d).slice(0, 5);
    const close = near.length > 0 && near[0].d < 6;
    const tried = watched ? [{ at: HIDING_SPOTS[k.into], spot: k.into }]
      : near.filter((s, i) => s.spot !== k.into && bots.chance(i || !close ? 0.25 - bots.ease * 0.15 : 0.6 - bots.ease * 0.45)).slice(0, 2);
    this.checks = watched ? tried : [{ at: open(ahead) && !storey(k) && (this.body.low || !raised(k)) ? ahead : { x: k.x, z: k.z, y: k.y }, spot: -1 }, ...tried];
    const off = !watched && (saw || (close && bots.chance(0.6 - bots.ease * 0.4))) ? bots.spot(ahead, 14, 10) : undefined;
    if (off) {
      // They must be in there somewhere. He walks away, and turns round.
      const other = near.find((s) => !tried.includes(s));
      this.checks.push({ at: off, spot: -1, leaves: true }, other && bots.chance(0.5) ? other : { at: { x: k.x, z: k.z, y: k.y }, spot: -1 });
    } else {
      const far = v > 1 && bots.spot({ x: k.x + (k.vx / v) * 13, z: k.z + (k.vz / v) * 13 }, 5);
      if (far) this.checks.push({ at: far, spot: -1 });
      const any = bots.chance(0.5) && bots.spot(p, 13, 6);
      if (any) this.checks.push({ at: any, spot: -1 });
    }
    this.be('search', (13 + this.temper * 7) * (1 - bots.ease * 0.4) + (off ? 8 : 0));
  }

  private search(): void {
    const { p } = this;
    const o = this.body.orders;
    // Something stirs close by while he looks for them: not the leaves they vanished into, that was before, and not whom he has just let go.
    const { noise, shunned } = this;
    const spared = noise && shunned && this.now < shunned.until && dist(noise, shunned) < 14;
    if (noise?.bush && noise.time > this.since && this.now - noise.time < 2.5 && !this.waits && !spared) return this.be('check', 8);
    const next = this.checks[0];
    if (!next || this.now > this.until) {
      const k = this.prey.get(this.target);
      if (k) k.bored = Math.max(k.bored, this.now + 5);
      // They are in there somewhere, and come out in the end. Then something useful lies here.
      if (this.settle(0.4, 'lost')) return;
      return this.quit();
    }
    o.to = next.at;
    // Of two bushes side by side the hand goes to the nearer one: right up to the one he means.
    const beside = next.spot >= 0 && ![-1, next.spot].includes(nearestSpot(p));
    o.stop = beside ? 0.3 : next.spot >= 0 ? 1.35 : this.waits ? 0.45 : 1.4;
    o.run = this.now - this.since < 2.2 && !next.leaves;
    if (this.body.lost) {
      this.body.lost = false;
      this.checks.shift();
      return;
    }
    if (next.spot >= 0 && dist(p, next.at) < 5) o.look = angleTo(p, next.at);
    if (next.spot >= 0 && !beside && reach(p, HIDING_SPOTS[next.spot]) < 1.95) {
      if (!this.pause) this.pause = this.now + 0.55;
      this.body.halt();
      if (this.now < this.pause) return;
      if (perchOf(next.spot)) {
        // Nothing to reach into: a blow against the trunk.
        const trunk = trunkOf(HIDING_SPOTS[next.spot]);
        o.look = angleTo(p, trunk);
        if (Math.abs(angleBetween(p.aim, o.look)) > 0.4 && this.now < this.pause + 1) return;
      }
      this.pause = 0;
      o.press.push('tapUse');
      this.checks.shift();
      return;
    }
    if (this.body.arrived()) {
      this.checks.shift();
      this.body.halt();
      if (this.waits) {
        this.waits = false;
        this.checks = [];
        if ((this.byPart || this.glow(40) || (this.nook.at && dist(this.nook.at, p) < 4)) && this.settle(1, 'ambush')) return;
        return this.be('listen', this.bots.range(8, 16));
      }
      this.be2('listen', 1 + this.bots.rng() * 1.2);
    }
  }

  /** A short stop that goes back to searching. */
  private back?: { mood: Mood; until: number };
  private be2(mood: Mood, seconds: number): void {
    this.back = { mood: this.mood, until: this.until };
    this.be(mood, seconds);
  }

  private listen(): void {
    this.body.halt();
    this.lookAbout(1.3, 0.7);
    if (this.noise && this.now - this.noise.time < 0.5) this.body.orders.look = angleTo(this.p, this.noise);
    if (this.now < this.until) return;
    const { back } = this;
    this.back = undefined;
    if (back) {
      this.mood = back.mood;
      this.until = back.until;
    } else this.be('roam');
  }

  private striding = false;
  private check(): void {
    const o = this.body.orders;
    const n = this.noise;
    if (!n || this.now > this.until || this.body.lost) {
      this.body.lost = false;
      return this.quit();
    }
    // A noise at the boat: he comes to it from the sea.
    if (dist(n, BOAT) < 12 && this.dip(70)) {
      this.noise = undefined;
      return this.be('roam');
    }
    // What made it stands there and goes on: he puts an end to it.
    const toy = this.bots.game.world.items.find((i) => running(i) && !!useOf(i.kind)?.breaks && dist(i, this.p) < 13 && clearLine(this.p, i));
    if (toy) {
      o.to = toy;
      o.stop = 1.2;
      o.run = false;
      o.look = dist(this.p, toy) < 5 ? angleTo(this.p, toy) : undefined;
      if (dist(this.p, toy) < 1.8) o.press.push('act');
      return;
    }
    o.to = n;
    o.stop = 2.5;
    const far = dist(this.p, n);
    o.run = n.loud > 2 && far > 20 && (this.p.stamina > 60 || (this.striding && this.p.stamina > 15));
    this.striding = o.run;
    if (!this.body.arrived()) return;
    this.leaveSomething();
    if (dist(this.p, BOAT) < 12) this.boatUntil = this.now + 45;
    this.noise = undefined;
    this.haunt = undefined;
    if (n.bush) {
      // Somebody coughs in there, about here. Which one it is he does not know.
      this.checks = HIDING_SPOTS.map((at, spot) => ({ at, spot, d: dist(at, n) })).filter((s) => s.d < 12).sort((a, b) => a.d - b.d).slice(0, 2);
      if (this.checks.length) return this.be('search', 14);
    }
    this.be('listen', 1.5 + this.bots.rng() * 1.5);
  }

  /** Nothing to go on: walk from place to place, along the roads mostly. */
  private roam(): void {
    const { p, bots } = this;
    const o = this.body.orders;
    // The boat is ready, everybody was told. They all have to come there.
    if (bots.game.boatReady() && this.now > this.boatUntil && dist(p, BOAT) > 12) {
      this.boatUntil = this.now + bots.range(25, 40) + bots.ease * 25;
      this.noise = { x: BOAT.x, z: BOAT.z, time: this.now, loud: 3 };
    }
    const n = this.noise;
    // On his way into the sea a rustle does not turn him round.
    const dips = this.now < this.dryUntil - 20 && bots.game.world.killerLook === 'fisherman';
    if (n && !dips && this.now - n.time < 8 && !(this.shunned && this.now < this.shunned.until && dist(n, this.shunned) < 14)) {
      if (n.loud > 1 || dist(p, n) > 3) return this.be('check', 14 + dist(p, n) / 4);
    }
    // Somebody is likely to come past over there.
    if (this.nook.update(bots.game.world, p) && this.now > this.setUntil && bots.chance(0.05) && this.ambush()) return;
    if (!this.route.length) this.plan();
    const to = this.route[0];
    if (!to) return;
    o.to = to;
    o.stop = 1.8;
    o.run = dist(p, to) > 34 && (p.stamina > 75 || (this.striding && p.stamina > 30 + (1 - this.temper) * 25));
    this.striding = o.run;
    // Curious about a barrel on the way, now and then.
    const near = this.now > this.curious + 9 && bots.chance(0.05) ? HIDING_SPOTS.findIndex((h) => dist(h, p) < 6 && open({ x: h.x + (p.x - h.x) * 0.3, z: h.z + (p.z - h.z) * 0.3 })) : -1;
    if (near >= 0 && bots.chance(0.35 * (1 - bots.ease))) {
      this.checks = [{ at: HIDING_SPOTS[near], spot: near }];
      this.curious = this.now;
      return this.be('search', 7);
    }
    if (this.body.lost) {
      this.body.lost = false;
      this.route.shift();
      return;
    }
    if (!this.body.arrived()) return;
    this.route.shift();
    this.body.halt();
    this.leaveSomething();
    // Sometimes a glance, sometimes a long hard listen, sometimes straight on.
    if (p.guise === SUNK && !this.route.length) return this.be('listen', bots.range(8, 16));
    if (this.lurk() || this.ambush()) return;
    if (bots.chance(0.68)) this.be('listen', bots.chance(0.2) ? bots.range(2.5, 4.5) : bots.range(0.5, 1.8));
  }

  /** The Hermit steps in among the plants by the way and waits for somebody to come past. */
  private lurk(): boolean {
    const { p, bots } = this;
    if (bots.game.world.killerLook !== 'hermit' || !bots.chance(0.6)) return false;
    let best: Vec2 | undefined;
    for (let r = 0; r <= 9 && !best; r += 1.5) for (let i = 0; i < 8 && !best; i++) {
      const at = { x: p.x + Math.sin(i * 0.785) * r, z: p.z + Math.cos(i * 0.785) * r };
      if (lush(at) && open(at) && clearLine(p, at)) best = at;
    }
    if (!best) return false;
    this.checks = [{ at: best, spot: -1 }];
    this.waits = true;
    this.be('search', 24);
    return true;
  }
  private waits = false;

  /** With many to hunt, the others go on in peace while he lies in wait for one. */
  private get many(): boolean {
    return this.bots.game.world.players.length >= 7;
  }
  /** The boat is ready, or off: they all run for it, and nobody comes past him any more. */
  private get rush(): boolean {
    return this.many && (this.bots.game.boatReady() || this.bots.game.world.sailing > 0);
  }

  /** A part still lies there, or lanterns glow between the trees: he goes and lies down where they will see his light and not him. */
  private ambush(): boolean {
    const { p, bots } = this;
    const { world } = bots.game;
    if (world.killerLook !== 'junkman' || this.rush || p.trick > 5 || p.carry >= 0 || this.now < this.setUntil || !bots.chance(0.8)) return false;
    const glow = this.glow(90);
    const part = this.byPart;
    // The place that glints for a person comes first.
    const at = this.nook.update(world, p) ?? (part ? bots.spot(part, 13, 6) : glow && bots.spot(glow, 26, 16));
    if (!at) return false;
    this.setUntil = this.now + 20;
    this.route = [];
    this.checks = [{ at, spot: -1 }];
    this.waits = true;
    this.be('search', 12 + dist(p, at) / 3);
    return true;
  }
  private setUntil = 0;
  private nook = new Nook();
  /** The nearest lantern he could see shine between the trees. */
  private glow(far: number): Player | undefined {
    const { p, bots } = this;
    const { world } = bots.game;
    return world.players.filter((q) => q.role !== 'killer' && q.status === 'up' && q.lantern && q.hiding < 0 && !absent(world, q) && dist(q, p) < far).sort((a, b) => dist(a, p) - dist(b, p))[0];
  }
  /** A real part that lies close by, where he can see it: here they come. The lights over them are not for him. */
  private get byPart(): Vec2 | undefined {
    return this.bots.game.world.items.find((i) => isPart(i) && i.holder === ON_GROUND && i.lost <= 0 && dist(i, this.p) < 25 && clearLine(this.p, i));
  }

  /** The Junkman lies down where people walk and look about, if nobody he knows of is watching. */
  private settle(chance: number, why = ''): boolean {
    const { p, bots } = this;
    if (bots.game.world.killerLook !== 'junkman' || this.rush || (this.many && why !== 'ambush') || p.trick > 0 || p.carry >= 0 || p.grip >= 0 || !p.grounded || dist(p, CAMP) < 9 || watched(bots.game.world, p) || !bots.chance(chance)) return false;
    if (why !== 'met' && why !== 'corner' && [...this.prey.values()].some((k) => k.notice > 0.2)) return false;
    this.noise = undefined;
    this.haunt = undefined;
    this.route = [];
    this.strikes = 0;
    this.why = why;
    this.body.halt();
    this.body.orders.press.push('feed');
    // Until then, and longer while somebody is about. Beside a real part it is worth a while: there they come from far off.
    this.be('listen', why === 'ambush' ? bots.range(12, 18) : this.byPart || why === 'bait' ? bots.range(9, 14) : bots.range(5, 7));
    return true;
  }
  /** What made him lie down, for the test bench. */
  why = '';
  /** When he bursts out, a moment after his claws would light up. */
  private strikes = 0;
  private claws = new Claws();
  private gap = 99;

  /** He lies there. Best of all they put a hand on him. If they only stand about, or walk past, he strikes. */
  private lie(): void {
    const { p, bots } = this;
    const o = this.body.orders;
    this.body.halt();
    const near = bots.game.world.players.filter((q) => q !== p && q.role !== 'killer' && q.status === 'up' && q.hiding < 0 && q.limp <= 0 && !absent(bots.game.world, q) && dist(q, p) < 26 && clearLine(p, q))
      .sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (!near) {
      // With his light out nobody comes from far off any more: up, and later as something else.
      if (this.now < this.until && !this.rush && !isOneTooMany(bots.game.world)) return this.lookAbout(1.3, 1.4);
      o.press.push('feed');
      // Nobody came: he goes and looks for them before he waits by the way again.
      this.setUntil = Math.max(this.setUntil, this.now + 40);
      return this.quit();
    }
    const d = dist(near, p);
    o.look = angleTo(p, near);
    const nears = d < this.gap - 0.04;
    this.gap = d;
    if (nears) this.until = Math.max(this.until, this.now + (d < LEAP ? STOPS + 2 : d < 12 ? 2.5 : 1.2));
    // They do not come, or they stand there and talk: then he comes to them.
    if (this.now > this.until || this.now - this.since > 30) { o.press.push('feed'); this.target = near.id; this.chaseFrom = this.bestGapTime = this.now; this.bestGap = d; return this.be('chase'); }
    // The same rule as the sign on a person's screen: whoever still comes may put a hand on him. Whoever stops, turns round or walks past gets away if he waits.
    if (!this.claws.out(bots.game.world, p)) return void (this.strikes = 0);
    this.strikes ||= this.now + bots.range(0.2, 0.5);
    if (this.now < this.strikes) return;
    o.press.push('act');
    this.strikes = 0;
    this.target = near.id;
    this.chaseFrom = this.bestGapTime = this.now;
    this.bestGap = d;
    this.be('chase');
  }

  /** The Fisherman goes into the water beside the dock and waits there: everybody has to come to the boat. */
  private dip(far = 120): boolean {
    const { p, bots } = this;
    if (bots.game.world.killerLook !== 'fisherman' || dist(p, BOAT) > far || this.now < this.dryUntil || !bots.chance(0.6)) return false;
    const side = dist(p, pierPoint(6, 12)) < dist(p, pierPoint(6, -12)) ? 1 : -1;
    for (const s of [side, -side]) {
      const sea = [pierPoint(9, s * 13), pierPoint(17, s * 11), pierPoint(22, s * 10)].filter((q) => landHeight(q.x, q.z) < -0.55);
      const beach = [-2, -6, -10, 2, -14].map((o) => pierPoint(o, s * 12)).find((q) => landHeight(q.x, q.z) > 0.15 && open(q));
      if (sea.length < 2 || !beach) continue;
      this.dryUntil = this.now + 50;
      this.haunt = undefined;
      this.route = [beach, ...sea];
      return true;
    }
    return false;
  }
  private dryUntil = 25;

  private plan(): void {
    const { p, bots } = this;
    if (this.dip()) return;
    let best: Haunt | undefined;
    let bestScore = -Infinity;
    const last = Math.max(20, ...[...this.prey.values()].map((k) => k.seen));
    const glows = this.now - last < 18 + bots.ease * 35 ? [] : bots.game.world.players.filter((q) => q.role !== 'killer' && q.status === 'up' && q.lantern && q.hiding < 0 && !absent(bots.game.world, q) && dist(q, p) < 150);
    for (const h of bots.haunts) {
      const d = dist(h, p);
      const ago = this.now - (this.visited.get(h) ?? -200);
      let score = Math.min(ago, 240) / 40 - d / 26 + bots.rng() * (this.haunt || this.visited.size ? 4 : 9);
      // Nobody for a long time: a lantern shows as a glow far off between the trees, though not whose or where exactly.
      if (glows.some((q) => dist(q, h) < 38)) score += 5;
      if (d < 16) score -= 3;
      if (this.shunned && this.now < this.shunned.until && dist(h, this.shunned) < 34) score -= 9;
      if (dist(h, CAMP) < 5 && this.now < 60) score -= 5;
      if (score > bestScore) {
        bestScore = score;
        best = h;
      }
    }
    this.haunt = best;
    if (!best) return;
    this.visited.set(best, this.now);
    this.route = nearestFirst(p, best.points.filter(() => bots.chance(0.55))).slice(0, 3);
    if (!this.route.length) this.route = [best.points[0]];
  }

  /** Slow, heavy turns of the head. */
  private lookAbout(wide: number, seconds: number): void {
    if (this.now > this.gazeTime || this.gazeTime > this.now + 5) {
      this.gaze = this.p.aim + this.bots.range(0.5, wide) * (this.bots.chance(0.5) ? 1 : -1);
      this.gazeTime = this.now + seconds * this.bots.range(0.7, 1.4);
    }
    this.body.orders.look = this.gaze;
  }
}

/** A sensible order to visit points in. */
export function nearestFirst(from: Vec2, points: Vec2[]): Vec2[] {
  const left = [...points];
  const list: Vec2[] = [];
  let at = from;
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (dist(left[i], at) < dist(left[best], at)) best = i;
    at = left.splice(best, 1)[0];
    list.push(at);
  }
  return list;
}
