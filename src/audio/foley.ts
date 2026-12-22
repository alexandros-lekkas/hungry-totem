/**
 * Bodies and things: feet, breath, cloth, lanterns, whatever is carried, thrown or dropped.
 * It watches the world and works out what must have made a noise, so guests need no extra messages.
 */
import type { Player, World } from '../sim/game';
import { clamp, landHeight, type Vec2 } from '../sim/island';
import { Pose } from '../sim/move';
import { groundAt, hideKind } from './ground';
import type { Mixer } from './mixer';

interface Track {
  x: number;
  z: number;
  vy: number;
  stride: number;
  /** Left or right goes next. */
  foot: number;
  steps: number;
  air: boolean;
  airTime: number;
  pose: number;
  limp: boolean;
  windup: number;
  lantern: boolean;
  status: Player['status'];
  carry: number;
  hp: number;
}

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
  coconut: 'coconut', fish: 'fish', bandage: 'cloth', totem: 'knock', 'fuel can': 'clang', battery: 'clang', propeller: 'clang', snare: 'cloth',
  crate: 'crate', keg: 'keg', ball: 'ball', log: 'log',
};
const CLANK: Record<string, string> = { 'fuel can': 'clank-fuel', battery: 'clank-battery', propeller: 'clank-propeller', totem: 'clank-totem' };
const GAIT = { fisherman: 'boot-squelch', clown: 'shoe-squeak', hermit: 'bone-rattle' } as const;
/** Metres from one foot to the next, walking and running, as in render/motion.ts. */
const STRIDE = { fisherman: [1.32, 1.82], clown: [1.16, 1.67], hermit: [1.49, 2.05] } as const;
/** Each killer walks at its own pitch. */
const WEIGHT = { fisherman: 0.94, clown: 1.06, hermit: 1.0 } as const;

export class Foley {
  private people: Track[] = [];
  private things = new Map<string, Flight>();
  /** Things glide between moments here, as on a guest's screen. On the host's they move once a tick. */
  private smooth = false;
  private worldTime = -1;
  private breath = 0;
  private inhale = false;
  private time = 0;
  private shake = false;
  /** When the killer last drew back his arm. Guests are not told about his cooldown, but they see this. */
  private struck = -99;
  /** 0 to 1: someone is running for their life. Set from outside. */
  hot = 0;

  constructor(private mix: Mixer) {}

  begin(): void {
    this.people = [];
    this.things.clear();
    this.smooth = false;
    this.breath = 0;
    this.struck = -99;
  }

  /** Whether a blow that lands now is likely the killer's. */
  get blow(): boolean {
    return this.time - this.struck < 0.9;
  }

  update(dt: number, world: World, me: number): void {
    // Its own clock: the sound card's moves in jumps, which would look like things changing speed.
    this.time += dt;
    // The host's things move in whole ticks, two in one picture and none in the next, so there only the match's own clock gives a true speed.
    if (!this.smooth && world.time === this.worldTime && this.anyMoved(world)) { this.smooth = true; this.things.clear(); }
    this.worldTime = world.time;
    const time = this.smooth ? this.time : world.time;
    world.players.forEach((p, i) => this.person(p, i, world, me, dt));
    this.breathe(world.players[me], dt);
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
      x: p.x, z: p.z, vy: p.vy, stride: was?.stride ?? 0, foot: was?.foot ?? 0, steps: was?.steps ?? 0, air: !p.grounded && p.pose !== Pose.swim, airTime: 0, pose: p.pose, limp: p.limp > 0,
      windup: p.windup, lantern: p.lantern, status: p.status, carry: p.carry, hp: p.hp,
    };
    this.people[i] = now;
    if (!was || p.status === 'ghost' || p.status === 'escaped') return;
    // Your own body is close to your ears, so it is not placed in the world.
    const spot = { ...(mine ? {} : { at: p }), bus: mine ? 'body' : 'world' } as const;
    const loud = mine ? 0.85 : 1;
    now.airTime = now.air ? was.airTime + dt : 0;

    // Whoever is hiding is out of the way, and jumps between places are not steps.
    const moved = Math.hypot(p.x - was.x, p.z - was.z);
    if (p.hiding >= 0 || moved > 3) return;
    if (p.lantern !== was.lantern) mix.play(p.lantern ? 'lamp-on' : 'lamp-off', { ...spot, gain: loud });
    if (p.windup > 0 && was.windup <= 0) {
      mix.play(p.windup > 0.35 ? 'wind-hook' : `wind-${world.killerLook}`, spot);
      if (killer && p.windup <= 0.35) this.struck = this.time;
      // The night holds its breath before the blow, not after it.
      const you = world.players[me];
      if (!mine && Math.hypot(p.x - you.x, p.z - you.z) < 7) mix.duck(0.2, 0.55);
    }
    if (p.hp > was.hp && p.status === 'up' && was.status === 'up') mix.play(mine ? 'heal' : 'bandage', spot);
    if (now.limp && !was.limp && p.status === 'up') mix.play(killer ? 'stunned' : 'oof', { ...spot, wait: killer ? 0.12 : 0, rate: killer ? 1 : 0.92 + p.look * 0.024 });
    if (was.limp && !now.limp) mix.play('cloth', { ...spot, gain: 1.4 });
    if (now.pose !== was.pose && !now.limp) {
      if (now.pose === Pose.dive) mix.play('dive', { ...spot, gain: loud });
      if (now.pose === Pose.slide) mix.play('slide', { ...spot, gain: loud });
      if (now.pose === Pose.climb) mix.play('climb', { ...spot, gain: loud });
    }
    // Landing: the harder the fall, the heavier.
    if (was.air && !now.air && was.airTime > 0.12) {
      const fall = Math.max(0, -was.vy);
      if (now.limp || was.limp) { if (fall > 2.5) mix.play('slam', { ...spot, gain: clamp(fall / 9, 0.4, 1) }); }
      else if (fall > 3) {
        mix.play('land', { ...spot, gain: loud * clamp(fall / 9, 0.45, 1.7), rate: killer ? 0.72 : 1 });
        mix.play(`${killer ? 'boot' : 'step'}-${groundAt(p)}`, { ...spot, gain: loud * 1.2 });
      }
      now.stride = 0;
    }
    if (now.air && !was.air && p.vy > 4 && !now.limp) mix.play('jump', { ...spot, gain: loud, rate: killer ? 0.55 : 0.92 + p.look * 0.024 });

    if (p.pose === Pose.swim) {
      now.stride += moved;
      if (now.stride > 1.7) { now.stride = 0; mix.play('stroke', { ...spot, gain: loud }); }
      return;
    }
    if (p.heldBy >= 0 || now.limp || now.air || p.pose === Pose.slide || p.pose === Pose.climb) return;
    now.stride += moved;
    if (p.status === 'down') {
      if (now.stride > 0.55) { now.stride = 0; mix.play('drag', { ...spot, gain: loud }); }
      return;
    }
    const speed = moved / Math.max(dt, 1e-3);
    const [walk, dash] = STRIDE[world.killerLook];
    if (now.stride < (killer ? walk + (dash - walk) * clamp((speed - 3.4) / 3, 0, 1) : 0.255 + 0.161 * clamp(speed, 1.5, 8)) || speed < 0.5) return;
    now.stride = 0;
    now.foot = 1 - now.foot;
    now.steps++;
    this.step(p, now, speed, killer, mine, world, spot);
  }

  private step(p: Player, { foot, steps }: Track, speed: number, killer: boolean, mine: boolean, world: World, spot: { at?: Player; bus: 'body' | 'world' }): void {
    const { mix } = this;
    const run = clamp((speed - 3) / 4, 0, 1);
    const side = foot ? 1.12 : 0.9;
    const low = p.pose === Pose.low;
    const ground = groundAt(p);
    // Left and right shoes are never quite the same.
    const rate = (foot ? 0.97 : 1.03) * (0.96 + Math.random() * 0.08);
    if (killer) {
      // The last nine metres are the ones that matter: each one closer is plainly louder.
      const close = (1 + 0.15 * clamp((9 - Math.hypot(p.x - mix.ear.x, p.z - mix.ear.z)) / 7, 0, 1));
      // Through your own boots it would drown out the prey you are listening for.
      mix.play(`boot-${ground}`, { ...spot, gain: side * (mine ? 0.18 + run * 0.08 : (0.75 + run * 0.25) * close), rate: rate * WEIGHT[world.killerLook] });
      mix.play(GAIT[world.killerLook], { ...spot, gain: mine ? 0.17 : 0.8 * close * (mix.light ? 1.5 : 1), rate, wait: 0.03 });
    } else {
      mix.play(`step-${ground}`, { ...spot, gain: side * (low ? 0.3 : 0.7 + run * 0.6) * (mine ? 0.9 : 1), rate });
      if (p.lantern && (mine ? foot : run > 0.3)) mix.play('lantern', { ...spot, gain: 0.35 + run * 0.6, rate: 0.94 + Math.random() * 0.12, wait: 0.02 });
      if (mine && run > 0.5 && foot) mix.play('cloth', { ...spot, gain: 0.8 });
    }
    const held = p.carry >= 0 ? CLANK[world.items[p.carry]?.kind] : undefined;
    // You carry the totem for minutes on end, and a part for one. You know you have it.
    if (held && !(mine && steps % (held === 'clank-totem' ? 3 : 2))) mix.play(held, { ...spot, gain: (0.55 + run * 0.45) * (mine ? 0.55 : 1), rate: 0.95 + Math.random() * 0.1, wait: 0.05 });
  }

  /** Out of breath after running, and held breath while hiding. */
  private breathe(p: Player, dt: number): void {
    this.breath -= dt;
    if (this.breath > 0 || p.status !== 'up' || p.role === 'killer') return;
    this.inhale = !this.inhale;
    if (p.hiding >= 0) {
      this.mix.play(this.inhale ? 'hush-in' : 'hush-out', { gain: 1 });
      this.breath = this.inhale ? 1.25 : 1.9;
      return;
    }
    const spent = p.tired ? 1 : clamp((55 - p.stamina) / 55, 0, 1);
    if (spent <= 0.05) { this.breath = 0.2; return; }
    this.mix.play(this.inhale ? 'breath-in' : 'breath-out', { gain: 0.35 + 0.65 * spent, rate: 0.93 + p.look * 0.02 });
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
    this.mix.play(THINGS[kind] ?? 'knock', { at: { ...o }, gain: hard * (soft ? 0.6 : 1), rate: (soft ? 0.86 : 1) * (0.94 + Math.random() * 0.12) });
  }

  /** Your own rattling part would drown out everything else, so you hear every other shake, and softer. */
  rattle(mine: boolean, at: Vec2): void {
    if (mine && (this.shake = !this.shake)) return;
    this.mix.play('rattle', mine ? { gain: 0.35 } : { at });
  }

  hide(at: Vec2, search: boolean): void {
    const kind = hideKind(at);
    // Found: whatever lands next is his.
    if (search) this.struck = this.time;
    this.mix.play(`hide-${kind}`, { at: { ...at } });
    if (search) this.mix.play(kind === 'bush' || kind === 'tent' ? 'swish' : 'search', { at: { ...at } });
  }
}
