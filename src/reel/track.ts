/** The match laid out for looking through, ten looks a second. It grows while the match runs, so that nobody has to read the whole tape at the end. */
import { IN_BOAT, type Item, type Player, type World } from '../sim/game';
import { HIMSELF } from '../sim/gimmick';
import { PERSON, type Role } from '../sim/move';
import type { Shot, Tape } from './tape';

/** Further apart than this, in seconds, nobody knows what happened in between. */
const GAP = 0.4;
/** Ten looks a second are enough to find things. */
export const STEP = 0.1;
export const secs = (s: number) => Math.round(s / STEP);

/** One player through the whole match, a number for each look. */
class Line {
  x: number[] = []; y: number[] = []; z: number[] = []; vy: number[] = [];
  status: Player['status'][] = [];
  hp: number[] = []; limp: number[] = []; hiding: number[] = []; carry: number[] = []; heldBy: number[] = []; pose: number[] = []; snared: number[] = []; guise: number[] = [];
  caught: boolean[] = [];
  /** Only for the awards (src/show). */
  food: number[] = []; grip: number[] = []; swings: number[] = []; emote: number[] = []; speed: number[] = [];
  /** Where they look. */
  aim: number[] = [];
  bot = true;
  role: Role = 'survivor';
  /** From this look on it is the person whose name it has. Whoever comes late takes over from a computer player and did nothing before. */
  since = 0;
  private name = '';
  private woke = -99;
  private was = true;
  add(p: Player): void {
    const k = this.x.length;
    if (!p.bot && this.was) this.woke = k;
    this.was = p.bot;
    // The name follows within a second. A name changed later, or somebody back in their own place, is the same person.
    if (this.name && p.name !== this.name && k - this.woke <= secs(1.2)) this.since = this.woke;
    this.name = p.name;
    this.x.push(p.x); this.y.push(p.y); this.z.push(p.z); this.vy.push(p.vy);
    this.status.push(p.status); this.hp.push(p.hp); this.limp.push(p.limp); this.hiding.push(p.hiding); this.carry.push(p.carry);
    this.heldBy.push(p.heldBy); this.pose.push(p.pose); this.snared.push(p.snared); this.caught.push(p.caught); this.guise.push(p.guise ?? HIMSELF);
    this.food.push(p.food); this.grip.push(p.grip ?? -1); this.swings.push(p.swings); this.emote.push(p.emote); this.speed.push(p.speed); this.aim.push(p.aim);
    this.bot &&= p.bot;
    this.role = p.role;
  }
}

/** The match laid out for looking through. */
export class Track {
  /** The first look, counted from the start of the match, so that every browser looks at the same times. */
  first = 0;
  length = 0;
  people: Line[] = [];
  /** Who has each thing, look by look. */
  held: number[][] = [];
  items: Item[] = [];
  sailing: number[] = [];
  red: boolean[] = [];
  /** What was different that night. */
  twist: World['twist'][] = [];
  /** Looks for which nothing is known. */
  gap: boolean[] = [];
  over = -1;
  hooks: { k: number; hit: number }[] = [];
  /** A crate, barrel, ball or log somebody threw at the killer, and he went down. */
  knocks: { k: number; by: number; what: string }[] = [];
  /** What has just left somebody's hands, and where it was a look ago. */
  private loose: { k: number; by: number; n: number; x: number; z: number }[] = [];
  /** The hook that caught nobody: from his hand to where it stopped. */
  missed: { k: number; x: number; z: number; tx: number; tz: number }[] = [];
  /** Where the totem screamed, and where a keg went off. */
  screams: { k: number; x: number; z: number }[] = [];
  blasts: { k: number; x: number; z: number }[] = [];
  /** The end of the match is on the tape, so everybody's part in it is known. */
  told = false;

  static async from(tape: Tape, pause?: () => Promise<void> | void): Promise<Track> {
    const t = new Track();
    let n = 0;
    for (const shot of tape.read()) {
      if (pause && ++n % 20 === 0) await pause();
      t.see(shot);
    }
    return t.end();
  }

  private old?: Shot;
  private kegs: ({ x: number; z: number } | undefined)[] = [];
  /** One frame after the other, while the match runs (tape.ts) or from the tape. Only the first ten a second are unpacked. */
  see(shot: Shot): void {
    const { old } = this;
    if (!old) this.first = Math.ceil(shot.time / STEP - 1e-6);
    else while ((this.first + this.length) * STEP < shot.time - 1e-6) this.look(old, shot.time - old.time > GAP);
    for (const e of shot.events) if (e.type === 'hook' && e.hit >= 0) this.hooks.push({ k: this.length, hit: e.hit });
    for (const e of shot.events) if (e.type === 'sound' && e.name === 'yell') this.screams.push({ k: this.length, x: e.x, z: e.z });
    // That a keg is gone is told up to a second late, but with its time. By then it is far below, so: where it was last seen.
    shot.world.kegs?.forEach((keg, i) => {
      const o = shot.world.props[keg.prop];
      if (o && o.y > -20) this.kegs[i] = { x: o.x, z: o.z };
      else if (keg.gone && this.kegs[i]) {
        this.blasts.push({ k: Math.round(keg.gone / STEP) - this.first, ...this.kegs[i]! });
        this.kegs[i] = undefined;
      }
    });
    for (const e of shot.events) if (e.type === 'hook' && e.hit < 0) this.missed.push({ k: this.length, x: e.x, z: e.z, tx: e.tx, tz: e.tz });
    this.old = shot;
  }
  /** That was the last one. */
  end(): this {
    if (this.old) this.look(this.old, false);
    this.old = undefined;
    return this;
  }
  /** Somebody else runs the match, from this moment on: what was seen after it did not happen. */
  back(time: number): void {
    const n = Math.max(0, Math.min(this.length, Math.ceil(time / STEP - 1e-6) - this.first));
    if (n === this.length) return;
    this.length = n;
    for (const o of [this, ...this.people]) for (const list of Object.values(o)) if (Array.isArray(list) && list !== this.people && list !== this.held && list !== this.items && ![this.hooks, this.knocks, this.loose, this.missed, this.screams, this.blasts, this.kegs].includes(list)) list.length = Math.min(list.length, n);
    for (const h of this.held) h.length = Math.min(h.length, n);
    this.hooks = this.hooks.filter((h) => h.k < n);
    this.knocks = this.knocks.filter((h) => h.k < n);
    this.loose = this.loose.filter((h) => h.k < n);
    this.missed = this.missed.filter((h) => h.k < n);
    this.screams = this.screams.filter((h) => h.k < n);
    this.blasts = this.blasts.filter((h) => h.k < n);
    if (this.over >= n) this.over = -1;
    this.told = this.over >= 0;
  }
  /** Before this moment there is no tape any more, so nothing of it can be shown. */
  lost(time: number): void {
    for (let k = 0; k < this.length && this.time(k) < time; k++) this.gap[k] = true;
  }

  private look({ world }: Shot, gap: boolean): void {
    if (world.phase === 'over' && this.over < 0) this.over = this.length;
    this.told = this.over >= 0;
    world.players.forEach((p, i) => (this.people[i] ??= new Line()).add(p));
    world.items.forEach((o, i) => (this.held[i] ??= []).push(o.holder));
    this.items = world.items;
    this.sailing.push(world.sailing);
    this.red.push(world.bloodMoon);
    this.twist.push(world.twist);
    this.gap.push(gap);
    this.thrown(world.props, this.length);
    this.length++;
  }
  /** Props are not kept, there are too many: who threw one is found while they fly. */
  private thrown(props: World['props'], k: number): void {
    const K = this.killer;
    const he = this.people[K];
    this.people.forEach(({ grip }, by) => {
      const n = grip[k - 1];
      if (n >= 0 && n < PERSON && grip[k] < 0 && by !== K && props[n]) this.loose.push({ k, by, n, x: props[n].x, z: props[n].z });
    });
    // A powder keg does it by itself.
    this.loose = this.loose.filter((o) => k - o.k <= secs(1.8) && props[o.n] && props[o.n].kind !== 'powderkeg' && !this.people.some((p) => p.grip[k] === o.n));
    if (he?.limp[k] > 0 && !(he.limp[k - 1] > 0)) {
      const hit = this.loose.find((o) => {
        const at = props[o.n];
        // It flew, it is beside him, and nobody else has just struck him.
        return Math.hypot(at.x - o.x, at.z - o.z) > 0.2 && Math.hypot(at.x - he.x[k], at.z - he.z[k]) < 3
          && !this.people.some((p, j) => j !== K && j !== o.by && p.swings[k] !== p.swings[Math.max(0, k - 3)] && this.far(k, j, K) < 3.4);
      });
      if (hit) this.knocks.push({ k, by: hit.by, what: props[hit.n].kind === 'keg' ? 'barrel' : props[hit.n].kind });
    }
    for (const o of this.loose) [o.x, o.z] = [props[o.n].x, props[o.n].z];
  }

  time = (k: number) => (this.first + k) * STEP;
  /** Metres between two people, a floor apart counting double. */
  far(k: number, a: number, b: number): number {
    const [p, q] = [this.people[a], this.people[b]];
    if (!p || !q) return Infinity;
    return Math.hypot(p.x[k] - q.x[k], (p.y[k] - q.y[k]) * 2, p.z[k] - q.z[k]);
  }
  get killer(): number {
    return this.people.findIndex((p) => p.role === 'killer');
  }
  /** Whoever stands nearest and could have had a hand in it. */
  nearest(k: number, to: number, within: number, not: number[] = []): number {
    let best = -1;
    this.people.forEach((p, i) => {
      const d = i === to || not.includes(i) || p.status[k] !== 'up' ? Infinity : this.far(k, i, to);
      if (d < within) [best, within] = [i, d];
    });
    return best;
  }
  /** Which friend knocked this one over, or -1: `near` is only whoever stands nearest. */
  friend(k: number, i: number, near: number): number {
    // His hook, from further off than one looks here.
    if (this.hooks.some((h) => h.hit === i && Math.abs(h.k - k) < 4)) return -1;
    const swung = this.people.flatMap((p, j) => (j !== i && j !== this.killer && this.far(k, i, j) < 3.4 && p.swings[k] !== p.swings[Math.max(0, k - 3)] ? [j] : []));
    if (swung.length) return swung.includes(near) ? near : swung[0];
    // Diving into somebody takes both down, and whoever dived is up again first: nobody knocked them over. Nor if both fell alike, under a crate.
    const { limp } = this.people[near];
    const fell = [k - 1, k, k + 1].find((j) => limp[j] > 0 && limp[j - 1] <= 0);
    return this.people[i].limp[k] > (fell === undefined ? 0.45 : limp[fell] + (fell - k) * STEP + 0.1) ? near : -1;
  }
  /** Who let go of something just before: what flies through the air has no name on it. */
  threw(k: number, not: number): number {
    for (let j = k; j > Math.max(0, k - secs(1.6)); j--) for (const h of this.held) if (h[j - 1] >= 0 && h[j] < 0 && h[j] !== IN_BOAT && h[j - 1] !== not) return h[j - 1];
    return -1;
  }
  /** The least distance between two people in a stretch of time. */
  close(a: number, b: number, from: number, to: number): number {
    let best = Infinity;
    for (let k = Math.max(0, from); k <= Math.min(this.length - 1, to); k++) best = Math.min(best, this.far(k, a, b));
    return best;
  }
}
