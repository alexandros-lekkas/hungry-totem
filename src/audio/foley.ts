/**
 * Bodies and things: feet, breath, cloth, lanterns, whatever is carried, thrown or dropped.
 * It watches the world and works out what must have made a noise, so guests need no extra messages.
 */
import { Emote } from '../sim/emotes';
import { masked, posing } from '../sim/gimmick';
import { words } from '../render/manners';
import { say, sungAt } from './throats';
import { TUNE } from './tune';
import { ON_GROUND, REACH, isPart, type Player, type World } from '../sim/game';
import { clamp, clearLine, landHeight, overhead, type Vec2 } from '../sim/island';
import { Pose, KILLER_WALK, WALK, climbing } from '../sim/move';
import { treads } from '../sim/noise';
import { nooseOf } from '../sim/noose';
import { Gait, choose } from './gait';
import { groundAt, hideKind, hides, wallOf } from './ground';
import { drowned } from '../sim/crackers';
import type { Mixer, Playing } from './mixer';

interface Track {
  killer: boolean;
  x: number;
  z: number;
  vy: number;
  stride: number;
  /** Left or right goes next. */
  foot: number;
  steps: number;
  /** Steps of the drawn feet when last looked at. */
  down: number;
  air: boolean;
  airTime: number;
  pose: number;
  limp: boolean;
  /** Seconds left in a snare. */
  snared: number;
  /** On his knee from a musket ball. */
  shot: boolean;
  /** The Junkman lies there as a thing, or is not to be seen at all. */
  lies: boolean;
  swings: number;
  windup: number;
  lantern: boolean;
  status: Player['status'];
  carry: number;
  hp: number;
  /** Fastest fall since the last footing. */
  fell: number;
  /** In the water, and seconds of dripping left. */
  inside: boolean;
  wet: number;
  /** Where in a stroke the arms are. */
  cycle: number;
  emote: number;
  /** Seconds into it, and what it plays. */
  acting: number;
  humming?: Playing;
  /** When they last had the killer before their eyes. */
  sawAt: number;
  /** Seconds the killer has stood still, and when he is next heard doing it. */
  still: number;
  stillNext: number;
  /** Seconds until hands at work are heard again. */
  work: number;
}

type Where = { at?: Player; bus: 'body' | 'world' };

interface Flight {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** When it last moved, which is not every frame for a guest. */
  at: number;
  quiet: number;
}

const THINGS: Record<string, string> = {
  coconut: 'coconut', fish: 'fish', bandage: 'cloth', totem: 'drop-totem', 'fuel can': 'drop-fuel', battery: 'drop-battery', propeller: 'drop-propeller', snare: 'cloth',
  crate: 'crate', keg: 'keg', powderkeg: 'keg', ball: 'ball', log: 'log',
};
const WAITING: Record<string, string> = { 'fuel can': 'part-fuel', battery: 'part-battery', propeller: 'part-propeller' };
/** What the clothes do, what the mouth says, and how many seconds after the start: when the hand is up, the arm out, the head nods (render/emotes.ts). */
export const GESTURE: Record<number, [rustle: string | undefined, call?: string, wait?: number]> = {
  [Emote.wave]: ['em-wave', 'wave', 0.24], [Emote.point]: ['em-point', 'point', 0.24], [Emote.come]: ['em-come', 'come', 0.5], [Emote.hush]: [undefined, 'hush', 0.25],
  [Emote.thumb]: ['em-thumb', 'thumb', 0.6], [Emote.shiver]: ['em-shiver', 'shiver', 0.32], [Emote.sit]: ['em-sit', 'sit', 0.6],
};
/** Seconds between two steps of the dance, as in render/emotes.ts. */
const BEAT = 0.52;
/** Where in a stroke each hand goes in, as in render/splash.ts. */
const HANDS_IN = [0.3, 0.8];
/** Seconds that wet shoes squelch. */
const SOAKED = 11;
const CLANK: Record<string, string> = { 'fuel can': 'clank-fuel', battery: 'clank-battery', propeller: 'clank-propeller', totem: 'clank-totem' };
const GAIT = { fisherman: 'boot-squelch', clown: 'shoe-squeak', hermit: 'bone-rattle', junkman: 'boot-pail-junkman' } as const;
/** Metres from one foot to the next, walking and running, as in render/motion.ts. */
const STRIDE = { fisherman: [1.53, 1.82], clown: [1.35, 1.67], hermit: [1.71, 2.05], junkman: [1.53, 1.82] } as const;
/** Each killer walks at its own pitch. */
const WEIGHT = { fisherman: 0.94, clown: 1.06, hermit: 1.0, junkman: 0.96 } as const;

export class Foley {
  private people: Track[] = [];
  private gaits: Gait[] = [];
  private you = 0;
  private things = new Map<string, Flight>();
  /** Things glide between moments here, as on a guest's screen. On the host's they move once a tick. */
  private smooth = false;
  private worldTime = -1;
  private breath = 0;
  private inhale = false;
  /** Breaths in a row. The first ones tell you that you are spent, the twentieth tells you nothing. */
  private breaths = 0;
  private time = 0;
  private shake = false;
  /** You are the killer. */
  private hunts = false;
  /** Swimmers as they are drawn, so that a hand is heard when it is seen to go in. */
  arms?: readonly { cycle: number; steps: number }[];
  private parts = new Map<number, number>();
  private stir = 2;
  private look = 0;
  private sunk = -9;
  /** Your ears are below the surface, for the half second after a jump. */
  get under(): boolean { return this.time - this.sunk > 0.06 && this.time - this.sunk < 0.5; }
  /** When the killer last drew back his arm. Guests are not told about his cooldown, but they see this. */
  private struck = -99;
  /** 0 to 1: someone is running for their life. Set from outside. */
  hot = 0;

  /** Called when his foot comes down close to you. */
  tread?: () => void;

  constructor(private mix: Mixer) {}

  begin(): void {
    this.people = [];
    this.gaits = [];
    this.things.clear();
    this.parts.clear();
    this.calls.clear();
    this.smooth = false;
    this.breath = 0;
    this.struck = this.hitAt = -99;
    this.missIn = 0;
  }

  /** Whether a blow that lands now is likely the killer's. */
  get blow(): boolean {
    return this.time - this.struck < 0.9;
  }

  /** That blow has been heard. */
  spent(): void {
    this.struck = -99;
  }

  /** The killer stands still and listens: then he hears everybody's feet that he sees (render/hunter.ts), however far. */
  listening = false;
  /** A friend's step is heard right now. */
  trod?: (i: number, run: number) => void;

  /** From the right side, but no further off than he can hear. Far ones stay softer than near ones. */
  private closer(p: Player): Vec2 & { y: number } {
    const { ear } = this.mix;
    const [dx, dz] = [p.x - ear.x, p.z - ear.z];
    const d = Math.hypot(dx, dz);
    const to = d <= 8 ? 1 : (8 + 9 * (1 - Math.exp((8 - d) / 28))) / d;
    return { x: ear.x + dx * to, y: ear.y + (p.y - ear.y) * to, z: ear.z + dz * to };
  }

  /** The totem talks until then, and his steps are a little further back. */
  tame = 0;

  /** Something was hit. Call it for every hit: then that swing was no miss. */
  landed(): void {
    this.hitAt = this.time;
    this.missIn = 0;
  }
  private hitAt = -99;
  /** Counts down from the end of a swing. A guest may hear of the hit a moment later than of the arm. */
  private missIn = 0;

  private swung(he: Player, was: Track, dt: number, mine: boolean, you: Player, look: string): void {
    if (he.windup > 0.35) this.hooking = true;
    if (was.windup > 0 && he.windup <= 0) {
      if (!this.hooking && this.time - this.hitAt > 0.3) this.missIn = mine && this.smooth ? 0.3 : 0.12; // Your own arm is ahead of what the host tells you.
      this.hooking = false;
    }
    if (this.missIn <= 0 || (this.missIn -= dt) > 0 || he.limp > 0 || he.stun > 0.2) return;
    this.mix.play(`miss-${look}`, mine ? { bus: 'body', gain: 0.8 } : { at: { x: he.x + Math.sin(he.aim) * 1.3, z: he.z + Math.cos(he.aim) * 1.3, y: he.y } });
    if (Math.hypot(he.x - you.x, he.z - you.z) < 6) {
      // That was close: for a moment there is only the air it moved.
      this.mix.hush(/^(boot-|shoe-|bone-)/, 0.45);
      this.mix.duck(0.25, 0.4);
    }
  }
  /** What he winds up for is the hook, which has sounds of its own. */
  private hooking = false;

  update(dt: number, world: World, me: number): void {
    // Its own clock: the sound card's moves in jumps, which would look like things changing speed.
    this.time += dt;
    // The host's things move in whole ticks, two in one picture and none in the next, so there only the match's own clock gives a true speed.
    if (!this.smooth && world.time === this.worldTime && this.anyMoved(world)) { this.smooth = true; this.things.clear(); }
    this.worldTime = world.time;
    const time = this.smooth ? this.time : world.time;
    this.you = world.players[me].id;
    this.hunts = world.players[me].role === 'killer';
    world.players.forEach((p, i) => this.person(p, i, world, me, dt));
    this.breathe(world.players[me], dt);
    this.waiting(world, world.players[me]);
    this.sights(world, me);
    this.junk = world.killerLook === 'junkman';
    if (this.doubt && this.time > this.doubt.until) { const { at } = this.doubt; this.doubt = undefined; this.peek(at, true); }
    if (world.phase !== 'reveal') {
      world.items.forEach((o, i) => o.holder === -1 && o.lost <= 0 ? this.flight(`i${i}`, o.kind, o, time) : this.things.delete(`i${i}`));
      world.props.forEach((o, i) => this.flight(`p${i}`, o.kind, o, time));
    }
  }

  private anyMoved(world: World): boolean {
    const moved = (key: string, o: Vec2 & { y: number }) => { const f = this.things.get(key); return !!f && (f.x !== o.x || f.y !== o.y || f.z !== o.z); };
    return world.items.some((o, i) => o.holder === -1 && o.lost <= 0 && moved(`i${i}`, o)) || world.props.some((o, i) => moved(`p${i}`, o));
  }

  private person(p: Player, i: number, world: World, me: number, dt: number): void {
    const { mix } = this;
    const mine = i === me;
    const killer = p.role === 'killer';
    const was = this.people[i];
    const now: Track = {
      killer,
      x: p.x, z: p.z, vy: p.vy, stride: was?.stride ?? 0, foot: was?.foot ?? 0, steps: was?.steps ?? 0, down: was?.down ?? 0, air: !p.grounded && p.pose !== Pose.swim, airTime: 0, pose: p.pose, limp: p.limp > 0, snared: p.snared, shot: killer && p.limp <= 0 && p.stun > 2,
      lies: killer && world.killerLook === 'junkman' && (posing(p) || p.status === 'ghost'), swings: p.swings, windup: p.windup, lantern: p.lantern, status: p.status, carry: p.carry, hp: p.hp,
      fell: was?.fell ?? 0, inside: was?.inside ?? false, wet: was?.wet ?? 0, cycle: was?.cycle ?? 0, emote: p.emote, acting: 0, humming: was?.humming, sawAt: was?.sawAt ?? -99, still: was?.still ?? 0, stillNext: was?.stillNext ?? 0.6, work: was?.work ?? 0,
    };
    this.people[i] = now;
    if (now.humming && !p.emote) { now.humming.stop(0.15); now.humming = undefined; }
    if (was && was.lies !== now.lies && world.phase === 'play') this.scrap(p, was, now.lies, mine);
    if (!was || p.status === 'ghost' || p.status === 'escaped') return;
    // Your own body is close to your ears, so it is not placed in the world.
    const spot = { ...(mine ? {} : { at: p }), bus: mine ? 'body' : 'world' } as const;
    const loud = mine ? 0.85 : 1;
    now.airTime = now.air ? was.airTime + dt : 0;

    // Whoever is hiding is out of the way, and jumps between places are not steps.
    const moved = Math.hypot(p.x - was.x, p.z - was.z);
    if (p.hiding >= 0 || moved > 3) {
      now.inside = false;
      now.fell = 0;
      // He was gone, under water or among the leaves, and there he is: his chain runs over his shoulder, or the birds go up. An arm already raised is heard one picture later.
      if (killer && moved > 3) {
        now.windup = 0;
        if (was.status === 'ghost' && !mine && !was.lies) mix.play(world.killerLook === 'fisherman' ? 'gimmick-chain' : 'gimmick-birds', { at: p });
      }
      return;
    }
    if (p.emote) this.act(p, now, was, dt, killer ? world.killerLook : '', spot, world);
    this.water(p, now, dt, moved, killer, loud, spot);
    if (killer && !mine && world.phase === 'play' && world.killerWait <= 0 && !now.lies) this.lurk(p, now, moved / Math.max(dt, 1e-3), dt, world.killerLook);
    this.mend(p, now, world, dt, spot, mine);
    // The jaws, louder than anything about a snare that is only undone. Then the chain, at every tug.
    if (nooseOf(world, p)) { if (was.snared - p.snared > 0.2) mix.play('rope-tug', spot); }
    else if (p.snared > 0 && was.snared <= 0) { mix.play('snap', spot); mix.duck(mine ? 0.2 : 0.35, 0.3); }
    else if (p.snared > 0 && was.snared - p.snared > 0.2) mix.play('chain', { ...spot, gain: mine ? 1.6 : 2.2, rate: 1.15 + Math.random() * 0.2 });
    // A borrowed face comes with a lamp that nobody lit.
    if (p.lantern !== was.lantern && killer === was.killer) mix.play(p.lantern ? 'lamp-on' : 'lamp-off', { ...spot, gain: loud });
    if (p.windup > 0 && was.windup <= 0) {
      mix.play(p.windup > 0.35 ? 'wind-hook' : `wind-${world.killerLook}`, spot);
      if (killer && p.windup <= 0.35) this.struck = this.time;
      // The night holds its breath before the blow, not after it.
      const you = world.players[me];
      if (!mine && Math.hypot(p.x - you.x, p.z - you.z) < 7) mix.duck(0.2, 0.55);
    }
    if (killer && world.phase === 'play') this.swung(p, was, dt, mine, world.players[me], world.killerLook);
    if (p.hp > was.hp && p.status === 'up' && was.status === 'up') mix.play(mine ? 'heal' : 'bandage', spot);
    if (now.limp && !was.limp && p.status === 'up') mix.play(killer ? 'stunned' : 'oof', { ...spot, wait: killer ? 0.12 : 0, rate: killer ? 1 : 0.92 + (p.look % 8) * 0.024 });
    if (now.shot && !was.shot) mix.play('stunned', { ...spot, wait: 0.3, rate: 0.8 });
    if (was.limp && !now.limp) mix.play('cloth', { ...spot, gain: 1.4 });
    if (now.pose !== was.pose && !now.limp) {
      if (now.pose === Pose.dive) mix.play('dive', { ...spot, gain: loud });
      if (now.pose === Pose.slide) mix.play('slide', { ...spot, gain: loud });
      if (now.pose === Pose.climb || now.pose === Pose.haul) mix.play(now.pose === Pose.haul ? (killer ? 'haul-big' : 'haul') : 'climb', { ...spot, gain: loud });
      if (now.pose === Pose.hang) mix.play(killer ? 'hands-big' : `hands-${wallOf(p)}`, { ...spot, gain: loud });
      if (now.pose === Pose.kick) mix.play(`sole-${wallOf(p)}`, { ...spot, gain: loud });
    }
    // Landing: the harder the fall, the heavier.
    if (was.air && !now.air && was.airTime > 0.12) {
      const fall = Math.max(0, -was.vy);
      if (now.limp || was.limp) { if (fall > 2.5) mix.play('slam', { ...spot, gain: clamp(fall / 9, 0.4, 1) }); }
      else if (fall > 3 && !now.inside) {
        mix.play('land', { ...spot, gain: loud * (mine ? 0.75 : 1) * this.gait(p.id).again(this.time) * clamp(fall / 9, 0.45, 1.7), rate: killer ? 0.72 : 1 });
        mix.play(`${killer ? 'boot' : 'step'}-${groundAt(p)}`, { ...spot, gain: loud * (killer ? (mine ? 0.36 : 1.2) : 0.8 * this.gait(p.id).again(this.time)) });
        this.gait(p.id).wake(this.time);
      }
      now.stride = 0;
    }
    if (now.air && !was.air && p.vy > 4 && !now.limp) mix.play('jump', { ...spot, gain: loud * this.gait(p.id).hop(this.time), rate: killer ? 0.55 : 0.92 + (p.look % 8) * 0.024 });

    if (p.pose === Pose.swim) {
      this.stroke(now, moved / Math.max(dt, 1e-3), this.arms?.[i]?.cycle, dt, killer, loud, spot);
      return;
    }
    if (p.heldBy >= 0 || now.limp || now.air || p.pose === Pose.slide || climbing(p)) return;
    now.stride += moved;
    if (p.status === 'down') {
      if (now.stride > 0.55) { now.stride = 0; mix.play('drag', { ...spot, gain: loud }); }
      return;
    }
    const speed = moved / Math.max(dt, 1e-3);
    const [walk, dash] = STRIDE[world.killerLook];
    const long = killer ? walk + (dash - walk) * clamp((speed - KILLER_WALK) / (6.6 - KILLER_WALK), 0, 1) : 0.3 + 0.165 * clamp(speed, 1.5, 8);
    const drawn = this.arms?.[i];
    const down = drawn?.steps ?? now.down;
    const met = down !== now.down;
    now.down = down;
    if (speed < 0.5 || (met ? now.stride < long * 0.4 : now.stride < long * 1.5)) return;
    now.stride = 0;
    // His pail comes down as a round begins and his boot in the middle of it (render/junkmoves.ts), and the two are not alike.
    now.foot = drawn && killer && world.killerLook === 'junkman' ? Number((drawn.cycle + 0.25) % 1 >= 0.5) : 1 - now.foot;
    now.steps++;
    this.step(p, now, speed, killer, mine, world, spot);
  }

  /** The Junkman folds up where he stood, or comes out of what he was: off the ground or with somebody's hand in his claw he bursts, else he only gets up. */
  private scrap(p: Player, was: Track, folds: boolean, mine: boolean): void {
    const bursts = !folds && p.limp <= 0 && (!p.grounded || p.swings !== was.swings);
    if (folds) this.folded = { x: was.x, z: was.z, at: this.time };
    // What lands now is his.
    if (bursts) { this.struck = this.time; this.mix.duck(0.2, 0.3); }
    this.mix.play(`scrap-${folds ? 'fold' : bursts ? 'burst' : 'rise'}-junkman`, mine ? { bus: 'body', gain: 0.6 } : { at: folds ? { x: was.x, z: was.z } : p });
  }
  private folded = { x: 0, z: 0, at: -99 };
  /** The rules have one word for his folding up and for his looking into a bush. The next pictures tell which it was. */
  private doubt?: { at: Vec2; until: number };

  private gait(id: number): Gait {
    return (this.gaits[id] ??= new Gait());
  }

  /** Standing still he is not silent. That is how you know, in your bush, that he has not gone. */
  private lurk(p: Player, now: Track, speed: number, dt: number, look: string): void {
    if (speed > 0.7 || p.status !== 'up' || p.limp > 0 || p.windup > 0 || p.emote || now.air) { now.still = 0; now.stillNext = 0.6; return; }
    now.still += dt;
    if (now.still < now.stillNext) return;
    now.stillNext = now.still + 1.7 + Math.random() * 0.9;
    this.mix.play(`idle-${look}`, { at: p, rate: 0.96 + Math.random() * 0.08 });
  }

  /** Hands that help a friend up: cloth and a breath, a little higher each time, until they stand. */
  private mend(p: Player, now: Track, world: World, dt: number, spot: Where, mine: boolean): void {
    if (p.hold <= 0 || !world.players.some((q) => q !== p && q.status === 'down' && q.heldBy < 0 && q.limp <= 0 && Math.hypot(q.x - p.x, q.z - p.z) < REACH + 0.1)) { now.work = 0; return; }
    if ((now.work -= dt) > 0) return;
    now.work = 0.72;
    this.mix.play('mend', { ...spot, gain: mine ? 0.9 : 1, rate: 0.92 + 0.07 * p.hold });
  }

  /** Metres of sea above their feet. */
  private depth(p: Player): number {
    return landHeight(p.x, p.z) < 0 ? Math.max(0, -p.y) : 0;
  }

  /** The moment somebody touches the water, by the same rules as render/splash.ts, and the moment they are out again. */
  private water(p: Player, now: Track, dt: number, moved: number, killer: boolean, loud: number, spot: Where): void {
    const { mix } = this;
    const deep = this.depth(p);
    const swims = p.pose === Pose.swim;
    const was = now.inside;
    now.inside = swims || deep > 0.04 || (p.grounded && now.fell < -2.2 && groundAt(p) === 'water');
    if (now.inside && !was) {
      const fell = -Math.min(now.fell, p.vy);
      if (fell > 2.2) {
        const force = Math.min(1.7, (0.12 + fell / 11) * (killer ? 1.35 : 1) * (p.limp > 0 || p.pose === Pose.dive ? 1.2 : 1)) * (landHeight(p.x, p.z) > -0.35 ? 0.5 : 1);
        if (force > 0.55) { mix.play('splash', { ...spot, gain: (spot.bus === 'body' ? 0.58 : 1) * clamp(0.55 + force * 0.5, 0.6, 1.3), rate: clamp(1.18 - force * 0.18, 0.86, 1.1) }); if (spot.bus === 'body') { mix.duck(0.45, 0.4); if (landHeight(p.x, p.z) < -1) { this.sunk = this.time; mix.play('sunk', { wait: 0.05, gain: 0.7 }); } } }
        else mix.play('dip', { ...spot, gain: loud * clamp(0.5 + force, 0.6, 1.1), rate: killer ? 0.85 : 1.05 - force * 0.1 });
      } else if (swims) mix.play('wade', { ...spot, gain: loud });
    }
    if (swims || deep > 0.5) now.wet = SOAKED;
    else if (!now.inside) {
      // Out of it, once: it all runs off.
      if (was && now.wet > SOAKED - 0.5 && moved < 1) mix.play('dribble', { ...spot, gain: loud, wait: 0.1 });
      now.wet = Math.max(0, now.wet - dt);
    }
    now.fell = p.grounded || now.inside ? 0 : Math.min(now.fell, p.vy);
  }

  private stroke(now: Track, speed: number, drawn: number | undefined, dt: number, killer: boolean, loud: number, spot: Where): void {
    const from = now.cycle;
    now.cycle = drawn ?? (from + dt * (0.75 + 0.5 * clamp(speed / 2, 0, 1))) % 1;
    if (speed < 0.6) return;
    HANDS_IN.forEach((at, h) => {
      if ((from < at && now.cycle >= at) || (now.cycle < from && (at <= now.cycle || at > from))) this.mix.play('stroke', { ...spot, gain: loud * (0.6 + 0.4 * clamp(speed / 2, 0, 1)), rate: (h ? 0.96 : 1.04) * (killer ? 0.8 : 1), ...(spot.bus === 'body' ? { pan: h ? -0.3 : 0.3 } : {}) });
    });
  }

  /** What somebody does without words, and what they call out with it, in their own voice or in the one that goes with a borrowed face. */
  private act(p: Player, now: Track, was: Track, dt: number, look: string, spot: Where, world: World): void {
    const { mix } = this;
    // The Clown himself sees and hears who he pretends to be.
    if (masked(p)) look = '';
    const who = look || String(((masked(p) ? p.guise! : p.look) % 8 + 8) % 8);
    const fresh = p.emote !== was.emote;
    now.acting = fresh ? 0 : was.acting + dt;
    if (fresh && p.emote === Emote.dance) {
      // In step with whoever dances close by already, as in render/emotes.ts.
      const n = world.players.findIndex((o) => o !== p && o.emote === Emote.dance && Math.hypot(o.x - p.x, o.z - p.z) < 8);
      now.acting = this.people[n]?.acting ?? 0;
    }
    if (fresh) { now.humming?.stop(0.15); now.humming = undefined; }
    if (p.emote === Emote.dance) {
      const beat = Math.floor(now.acting / BEAT);
      if (fresh || beat > Math.floor(was.acting / BEAT)) {
        mix.play('em-tap', { ...spot, rate: beat % 2 ? 1.1 : 0.94, gain: look ? 1.4 : 1 });
        // And now and then a shout, as the arm goes up.
        if (beat % 24 === 4 && this.mayCall(p.id)) mix.play(say('wave', who), { ...spot, gain: 0.8, wait: 0.2 });
        // Whoever dances sings the totem's song, two of its steps to a beat. Everybody has it in their head by now.
        const from = (beat % 28) * 2;
        for (const [at, n, , strong = 1] of TUNE) if (at >= from && at < from + 2) now.humming = mix.play(say('la', who), { ...spot, gain: 0.8 * strong, wait: ((at - from) * BEAT) / 2, take: beat % 56 < 28 ? 0 : 1, rate: 2 ** ((n + 12 * Math.round((sungAt(who) - 57) / 12) - sungAt(who)) / 12) });
      }
    } else if (fresh) {
      const [name, call, wait] = p.emote === Emote.own ? [`own-${look}`] : GESTURE[p.emote] ?? [];
      const rustle = name && (p.emote !== Emote.own || look) ? mix.play(name, { ...spot, rate: look ? 1 : 0.94 + (Number(who) || 0) * 0.024, wait: look ? 0.4 : 0 }) : undefined;
      now.humming = (call && this.mayCall(p.id) && mix.play(say(call, who), { ...spot, wait: words(who, p.emote)[0]?.[0] ?? wait })) || rustle;
    }
  }

  /** Nobody can shout without end: a moment between two calls, and after four in a row a longer one. The hands still move. */
  private mayCall(id: number): boolean {
    const lately = (this.calls.get(id) ?? []).filter((t) => this.time - t < 14);
    const may = lately.length < 4 && this.time - (lately.at(-1) ?? -99) > 1.6;
    if (may) lately.push(this.time);
    this.calls.set(id, lately);
    return may;
  }
  private calls = new Map<number, number[]>();

  /** Parts that lie about drip, spit and squeak, for everybody alike. */
  private waiting(world: World, me: Player): void {
    if (world.phase !== 'play') return;
    for (const o of world.items) {
      if (o.holder !== ON_GROUND || o.lost > 0 || !isPart(o) || Math.hypot(o.x - me.x, o.z - me.z) > 34) continue;
      const next = this.parts.get(o.id) ?? 0;
      if (this.time < next) continue;
      this.parts.set(o.id, this.time + 3.2 + Math.random() * 2.6);
      if (next) this.mix.play(WAITING[o.kind], { at: { x: o.x, y: o.y + 0.3, z: o.z }, gain: 1 - 0.6 * this.hot, rate: 0.95 + Math.random() * 0.1 });
    }
  }

  /** Somebody close by has him before their eyes, for the first time in a while. Told by places and looks alone. The killer does not hear it. */
  private sights(world: World, me: number): void {
    if (this.time < this.look) return;
    this.look = this.time + 0.2;
    const killer = world.players.find((p) => p.role === 'killer');
    if (!killer || killer.id === world.players[me].id || world.phase !== 'play' || world.killerWait > 0 || killer.hiding >= 0) return;
    world.players.forEach((p, i) => {
      const t = this.people[i];
      if (!t || p === killer || p.status !== 'up' || p.hiding >= 0) return;
      const [dx, dz] = [killer.x - p.x, killer.z - p.z];
      const far = Math.hypot(dx, dz);
      if (far > 14 || (dx * Math.sin(p.aim) + dz * Math.cos(p.aim)) / (far + 0.01) < 0.5 || !clearLine({ x: p.x, y: p.y, z: p.z }, killer)) return;
      if (this.time - t.sawAt > 25 && p.limp <= 0) this.mix.play('gasp', i === me ? { gain: 0.8, wait: 0.12 } : { at: p, wait: 0.12, rate: 0.93 + (p.look % 8) * 0.024 });
      t.sawAt = this.time;
    });
  }

  /** Whoever walks upstairs is heard below: the boards creak over your head, each time a little different. Creeping, they do not. */
  private boards(p: Player, steps: number, run: number, mine: boolean, killer: boolean, world: World): void {
    const me = world.players[this.you];
    if (mine || !me || p.pose === Pose.low || steps % 2) return;
    const boards = overhead(me, p);
    // From under the boards, in your own room, so that the floor does not swallow it.
    if (boards) this.mix.play('creak', { at: { x: p.x, z: p.z, y: boards.y0 - 0.3 }, gain: (killer ? 2 : 1.3) * (0.7 + 0.5 * run), rate: (killer ? 0.95 : 1.35) * (0.88 + Math.random() * 0.24), hold: 0.5 });
  }

  private step(p: Player, { foot, steps, wet }: Track, speed: number, killer: boolean, mine: boolean, world: World, spot: Where): void {
    const { mix } = this;
    const run = clamp((speed - (killer ? KILLER_WALK - 0.7 : WALK - 0.6)) / (killer ? 2.6 : 3.2), 0, 1);
    // Near firecrackers nobody hears a foot but their own, not even his.
    if (!mine && drowned(world, p)) return;
    const side = foot ? 1.12 : 0.9;
    const low = p.pose === Pose.low;
    const ground = groundAt(p);
    // Left and right shoes are never quite the same.
    const rate = (foot ? 0.97 : 1.03) * (0.96 + Math.random() * 0.08);
    const gait = this.gait(p.id);
    const now = this.time;
    this.boards(p, steps, run, mine, killer, world);
    // A part in somebody's arms is news, however many people walk about.
    const held = p.carry >= 0 ? CLANK[world.items[p.carry]?.kind] : undefined;
    if (held && gait.loose('clank', now, mine)) mix.play(held, { ...spot, gain: (0.5 + run * 0.35) * (mine ? 0.5 : 1), rate: 0.95 + Math.random() * 0.1, wait: 0.04 + Math.random() * 0.12 });
    if (killer) {
      // The last nine metres are the ones that matter: each one closer is plainly louder.
      const away = Math.hypot(p.x - mix.ear.x, p.z - mix.ear.z);
      // Once he runs, step runs into step: each is cut short, and all of them are a little softer than the blow that ends it.
      const near = clamp((9 - away) / 7, 0, 1);
      // From thirty metres to fifteen he would vanish between his song and his feet.
      const close = (1 + 0.3 * near + 0.5 * clamp((31 - away) / 7, 0, 1) * clamp((away - 4) / 8, 0, 1)) * (1 - run * (0.3 - 0.2 * near)) * (mix.now < this.tame ? 0.72 : 1);
      if (!mine && away < 9) this.tread?.();
      // His own he hears as everybody hears their own: one foot and hardly the other, and less the longer he walks.
      const own = mine ? gait.step(now, ground, run, true, false).gain : 0;
      const limps = world.killerLook === 'junkman';
      const pail = limps && !foot;
      // Through your own boots it would drown out the prey you are listening for.
      const full = mine ? own * 0.27 : side * (0.68 - run * 0.02) * close;
      mix.play(`boot-${ground}`, { ...spot, gain: full * (pail ? 0.35 : 1), rate: rate * WEIGHT[world.killerLook] * (limps && foot ? 0.9 : 1), ...(run > 0.4 && { hold: 0.17 }) });
      // At a run only two steps of three, each a little different, or one squeak becomes the only thing you hear.
      if (limps) {
        if (pail) mix.play(GAIT.junkman, { ...spot, gain: full, rate });
        // Only at a run is the can on his back thrown about.
        else if (run > 0.15) mix.play('boot-can-junkman', { ...spot, gain: full * (0.3 + 0.6 * run), rate, wait: 0.05 });
      } else if (mine ? steps % 3 === 0 : run < 0.4 || Math.random() < 0.67) mix.play(GAIT[world.killerLook], { ...spot, gain: (mine ? 0.11 : (0.8 + 0.7 * run) * close * (mix.light ? 1.5 : 1)) * (0.7 + 0.6 * Math.random()), rate: rate * (0.94 + 0.12 * Math.random()), wait: 0.03 });
      if (ground === 'water') { const deep = clamp(this.depth(p) / 0.7, 0, 1); if (deep > 0.2) mix.play('wade', { ...spot, gain: side * (0.4 + 0.6 * deep) * (0.6 + 0.5 * run) * (mine ? 0.5 : 1), rate: rate * 0.78 }); }
      else if (wet > 0 && steps % 2 === 0) mix.play('squish', { ...spot, gain: (0.35 + 0.65 * (wet / SOAKED)) * (mine ? 0.5 : 1), rate: rate * 0.75, wait: 0.05 });
      return;
    }
    gait.away = mine ? 0 : Math.hypot(p.x - mix.ear.x, p.z - mix.ear.z);
    const how = gait.step(now, ground, run, mine, this.hunts);
    if (!mine) choose(this.gaits.filter((_, k) => k !== this.you), now, this.hunts, this.listening ? 3 : 0);
    // With him at your heels you stop hearing yourself.
    const own = (low ? 0.45 : 1) * (mine ? 1 - 0.5 * this.hot : 1);
    if (!mine && !gait.heard) return;
    const hark = this.listening && !mine && treads(p);
    mix.play(`step-${ground}`, { ...spot, ...(hark && { at: this.closer(p) }), gain: how.gain * own, rate: how.rate, dull: hark ? Math.min(how.dull, Math.max(1500, 9000 - gait.away * 190)) : how.dull, fadeIn: how.fadeIn });
    if (hark) this.trod?.(world.players.indexOf(p), run);
    if (p.lantern && gait.loose('lantern', now, mine)) mix.play('lantern', { ...spot, gain: (0.3 + run * 0.35) * own, rate: 0.94 + Math.random() * 0.12, wait: 0.05 + Math.random() * 0.13 });
    if (mine && run > 0.5 && gait.loose('cloth', now, mine)) mix.play('cloth', { ...spot, gain: 0.6 * own, wait: Math.random() * 0.1 });
    // Up to the knee the water has to be pushed. On land afterwards the shoes are full of it.
    if (ground === 'water') { const deep = clamp(this.depth(p) / 0.7, 0, 1); if (deep > 0.2 && gait.loose('wade', now, mine)) mix.play('wade', { ...spot, gain: (0.4 + 0.6 * deep) * (0.6 + 0.4 * run) * (mine ? 0.5 : 0.8), rate: how.rate * (1.05 - 0.15 * deep) }); }
    else if (wet > 0 && gait.loose('squish', now, mine)) mix.play('squish', { ...spot, gain: (0.35 + 0.65 * (wet / SOAKED)) * (mine ? 0.45 : 0.7) * own, rate: how.rate, wait: 0.05 });
  }

  /** Out of breath after running, and held breath while hiding. */
  private breathe(p: Player, dt: number): void {
    this.breath -= dt;
    if (this.breath > 0 || p.status !== 'up' || p.role === 'killer') return;
    this.inhale = !this.inhale;
    if (p.hiding >= 0) {
      // Leaves, cloth, tin or wood close round you, and none of it quite still.
      if (--this.stir <= 0) { this.stir = 2 + Math.floor(Math.random() * 3); this.mix.play(`stir-${hideKind(p)}`, { pan: Math.random() * 1.4 - 0.7 }); }
      this.mix.play(this.inhale ? 'hush-in' : 'hush-out', { gain: 1 });
      this.breath = this.inhale ? 1.25 : 1.9;
      return;
    }
    const spent = p.tired ? 1 : clamp((55 - p.stamina) / 55, 0, 1);
    if (spent <= 0.05) { this.breath = 0.2; this.breaths = 0; return; }
    this.mix.play(this.inhale ? 'breath-in' : 'breath-out', { gain: (0.35 + 0.65 * spent) * (1 - 0.5 * clamp((this.breaths++ - 6) / 8, 0, 1)), rate: 0.93 + (p.look % 8) * 0.02 });
    this.breath = (this.inhale ? 0.42 : 0.5) * (1.5 - 0.55 * spent);
  }

  /** A thing whose speed changes suddenly has hit something. */
  private flight(key: string, kind: string, o: Vec2 & { y: number }, time: number): void {
    const f = this.things.get(key);
    if (!f) { this.things.set(key, { x: o.x, y: o.y, z: o.z, vx: 0, vy: 0, vz: 0, at: time, quiet: 0 }); return; }
    const dt = time - f.at;
    const [dx, dy, dz] = [o.x - f.x, o.y - f.y, o.z - f.z];
    if (dt < 0.015 || (dx === 0 && dy === 0 && dz === 0 && dt < 0.12)) return;
    f.x = o.x; f.y = o.y; f.z = o.z; f.at = time;
    // Carried off, washed ashore or just told where it is.
    if (Math.hypot(dx, dy, dz) > 4 || dt > 0.4) { f.vx = f.vy = f.vz = 0; return; }
    const [vx, vy, vz] = [dx / dt, dy / dt, dz / dt];
    const hit = Math.hypot(vx - f.vx, vy - f.vy + 22 * dt, vz - f.vz);
    const before = Math.hypot(f.vx, f.vy, f.vz);
    f.vx = vx; f.vy = vy; f.vz = vz;
    if (hit < 3 || before < 2 || time < f.quiet) return;
    // Longer than it takes to notice that something lies still, or coming to rest would knock again.
    f.quiet = time + 0.17;
    const hard = clamp((hit - 2) / 9, 0.12, 1);
    if (o.y < 0.25 && landHeight(o.x, o.z) < -0.25) { this.mix.play('plop', { at: { ...o }, gain: hard }); return; }
    const soft = ['sand', 'mud', 'grass'].includes(groundAt({ x: o.x, z: o.z, y: Math.max(landHeight(o.x, o.z), o.y - 0.4) }));
    const name = THINGS[kind] ?? 'knock';
    // What is heavy is heavy also when it is put down with care, and soft ground gives under it.
    const heavy = name.startsWith('drop-');
    this.mix.play(name, { at: { ...o }, gain: (heavy ? Math.max(0.55, hard) : hard) * (soft ? (heavy ? 0.75 : 0.6) : 1), rate: (soft ? 0.88 : 1) * (0.95 + Math.random() * 0.1) });
    if (heavy && soft) this.mix.play('drop-earth', { at: { ...o }, gain: Math.max(0.6, hard) });
  }

  /** Your own rattling part would drown out everything else, so you hear every other shake, and softer. `all`: the Junkman has to know each time he gives himself away. `lying`: nobody carries it, so it is him, and that is for whoever stands close by. */
  rattle(mine: boolean, at: Vec2, all = false, lying = false): void {
    if (mine && !all && (this.shake = !this.shake)) return;
    this.mix.play('rattle', mine ? { gain: 0.35 } : { at, ...(lying && { far: 20 }) });
  }

  private junk = false;
  hide(at: Vec2, search: boolean): void {
    if (this.junk && search) this.doubt = { at: { ...at }, until: this.time + 0.1 };
    else this.peek(at, search);
  }
  private peek(at: Vec2, search: boolean): void {
    if (this.time - this.folded.at < 0.5 && Math.hypot(at.x - this.folded.x, at.z - this.folded.z) < 1.5) return;
    const kind = hideKind(at);
    // Found: whatever lands next is his.
    const real = hides(at);
    if (search && real) this.struck = this.time;
    this.mix.play(`hide-${kind}`, { at: { ...at } });
    if (search && real) this.mix.play(kind === 'bush' || kind === 'tent' ? 'tear' : 'search', { at: { ...at } });
  }
}
