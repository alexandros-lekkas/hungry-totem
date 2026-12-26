/**
 * What makes each killer his own. The Fisherman is at home in the sea, the Clown looks like one of you, the Hermit is gone
 * when he stands still among plants, the Junkman squats down and lies there as something you want. Pure logic: game.ts asks here, and `asSeen` is what the others' screens are given.
 */
import { flew } from './balloon';
import { cos, sin } from './exact';
import { ON_GROUND, REACH, TRICKS, isPart, type Item, type PartKind, type Player, type World } from './game';
import type { Nest } from './clues';
import { CAMP, DECOR, clearLine, dist, landHeight, type Vec2 } from './island';
import { POSED, Pose, SHAPES } from './move';
import { absent, waking } from './prowl';

/** `Player.guise`: himself, or the look he wears (0 to 7), or one of these. */
export const HIMSELF = -1;
export const SUNK = 98;
export const UNSEEN = 99;
export const masked = (p: { guise?: number }) => (p.guise ?? HIMSELF) >= 0 && p.guise! < 90;
/** The Junkman as a thing: this number and its place in the list. The last one is for when the boat has all its parts. */
export { POSED };
export const THINGS = ['fuel can', 'battery', 'propeller', 'bandage'] as const;
export const posing = (p: { guise?: number }) => (p.guise ?? HIMSELF) >= POSED && p.guise! < POSED + SHAPES;
/** The friend whose face he has. With two in the same clothes the first one, for the name and for what they wear alike. */
export const twinOf = (players: readonly Player[], k: Player): Player | undefined => players.find((q) => q.id !== k.id && ((q.look % 8) + 8) % 8 === k.guise);

/** How long a face lasts, and how long until the next one can be put on. */
export const FACE_TIME = 14;
export const FACE_WAIT = 21;
/** For so long it is perfect. Then it slips, a little more every moment, and after FACE_GONE nobody can take it for a friend's. */
export const FACE_SLIPS = 5;
const FACE_GONE = 11;
/** How far a face has slipped, 0 to 1, by how long he has worn it. Only to be seen: no rule asks. */
export function slipped(worn: number): number {
  const t = Math.min(1, Math.max(0, (worn - FACE_SLIPS) / (FACE_GONE - FACE_SLIPS)));
  return t * t * (3 - 2 * t);
}
/** The hook over land, and where it finds water under it. */
export const LINE = 13;
export const LONG_LINE = 20;
/** Out of the sea the Fisherman is quick for this long. After that he dries. */
const WET = 9;
/** His pace wet and dry. Alone with two he has nobody to fear, and among many somebody is always by the water. */
const seaLegs = (n: number): [wet: number, dry: number] => (n <= 3 ? [1, 0.92] : n <= 6 ? [1.08, 1] : [1.04, 0.96]);
/** Out of the face he is quicker for a moment, while they still think he is their friend. */
const BURST = 4;
const BURST_PACE = 1.08;
/** Standing still among plants this long, he is gone. */
const SETTLE = 0.9;
/** Whoever watched him go in there still knows for so long. */
export const WATCHED = 6;
/** A lantern this close finds him. */
const FOUND = 4.5;
/** Nobody holds up a light with both hands full: the same as on every screen (render/person.ts). */
const shines = (q: Player) => !!q.lantern && q.status === 'up' && q.hiding < 0 && q.carry < 0 && q.grip < 0;

export const overWater = (x: number, z: number) => landHeight(x, z) < 0.05;
/** The line goes on as long as there is water under it. */
export const lineHolds = (from: Vec2, x: number, z: number, far: number) => far < LINE || (far < LONG_LINE && overWater(x, z) && overWater(from.x + (x - from.x) * 0.6, from.z + (z - from.z) * 0.6));

/** How far each reaches, and how much of him it covers. */
const PLANTS: Record<string, [reach: number, cover: number]> = { bush: [1.5, 1], jungle: [1.9, 1], reeds: [1.6, 0.7], fern: [1.4, 0.5], tree: [1.4, 0.5], palm: [1.1, 0.4] };
let grown: unknown;
const beds = new Map<number, { x: number; z: number; r: number; much: number }[]>();
const bed = (x: number, z: number) => Math.floor(x / 4) * 4096 + Math.floor(z / 4);
/** Enough green around to be gone in: two ferns, or one bush. */
export function lush(p: Vec2): boolean {
  if (grown !== DECOR) {
    grown = DECOR;
    beds.clear();
    for (const d of DECOR) {
      if (!PLANTS[d.kind]) continue;
      const [r, much] = PLANTS[d.kind];
      const key = bed(d.x, d.z);
      const list = beds.get(key);
      const plant = { x: d.x, z: d.z, r: r + 0.4 * d.scale, much };
      if (list) list.push(plant); else beds.set(key, [plant]);
    }
  }
  if (dist(p, CAMP) < 9) return false;
  let green = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const d of beds.get(bed(p.x + i * 4, p.z + j * 4)) ?? []) if (dist(d, p) < d.r) green += d.much;
  return green >= 1;
}

/** His tell: every so many seconds the thing draws breath. It heaves, for so long, and rattles as only a part under somebody's arm does. */
export const HEAVES = 4;
const HEAVE = 0.6;
/**
 * Twice as often while somebody close by looks at him: then he is never still for as long as his claws wait (`STOPS`), and whoever looks before they
 * reach can tell. Not for anybody hidden: he sees himself breathe, and it would betray them.
 */
export const NERVOUS = 6.5;
const breathing = (w: Pick<World, 'players'>, k: Player): number => (w.players.some((q) => q !== k && q.status === 'up' && q.hiding < 0 && dist(q, k) < NERVOUS && Math.abs(q.y - k.y) < 3
  && sin(q.aim) * (k.x - q.x) + cos(q.aim) * (k.z - q.z) > 0.4 * dist(q, k) && clearLine(k, q)) ? HEAVES / 2 : HEAVES);
/** Every so many breaths the light over him fails as well while he draws it. That can be seen from as far off as the light. */
const FAILS = 3;
/** Up again, his legs are asleep: so long after a blow, his own or theirs, so long when he only gets up, and his pace meanwhile. */
export const STIFF = 6;
export const STRETCH = 2;
export const STIFF_PACE = 0.72;
/** So soon he can lie down again if nothing came of it. */
export const AGAIN = 3;
/** Whoever presses the key while they still run is not up again at once. */
const SQUAT = 0.5;

/** So far off the real one has to be. */
const APART = 30;
/** From so near, in clear sight, somebody has found a part: as in `diary.ts`. */
const FOUND_FROM = 12;

/** What he lies there as, as everybody else is shown it. It is in no list of the match, so its number is the next one. */
export function decoyOf(w: Pick<World, 'players' | 'items' | 'time' | 'phase'>): Item | undefined {
  const k = w.players.find((p) => p.role === 'killer');
  if (!k || !posing(k) || k.status !== 'up' || w.phase !== 'play') return undefined;
  const t = w.time % breathing(w, k);
  // It swells and leans over a little, as nothing does that only lies there.
  const breath = t < HEAVE ? sin((t / HEAVE) * Math.PI) : 0;
  // On the ground like every part, not a hand above it.
  const y = k.y + 0.09 * breath;
  // Never chained, jammed or a riddle. Whoever has seen the real one so knows better.
  return { id: w.items.length, kind: THINGS[k.guise! - POSED], x: k.x, y, z: k.z, q: [0, 0, sin(0.13 * breath), cos(0.13 * breath)], holder: ON_GROUND, thrower: -1, hot: 0, lost: 0, fake: false, stuck: 0, loaded: false };
}

/** The real one is in somebody's arms or in the boat by now, as every tray shows: so this one has no light any more. He may go on lying there. */
export function isOneTooMany(w: Pick<World, 'players' | 'items' | 'time' | 'phase'>): boolean {
  const thing = decoyOf(w);
  return !!thing && isPart(thing) && !w.items.some((i) => i.kind === thing.kind && i.holder === ON_GROUND);
}

/** The light over him, like the one over every part that lies about: for the screens only, `nests` of the match has no such place. */
export function lightOf(w: Pick<World, 'players' | 'items' | 'time' | 'phase'>): Nest | undefined {
  const thing = decoyOf(w);
  if (!thing || !isPart(thing) || isOneTooMany(w) || w.time % (HEAVES * FAILS) < HEAVE) return undefined;
  const k = w.players.find((p) => p.role === 'killer')!;
  return { x: k.x, y: k.y, z: k.z, item: thing.id, kind: thing.kind as PartKind, bare: true };
}

/** From so far off he leaps out of his heap: his blow then reaches a little further than they step back meanwhile. */
export const LEAP = 4.6;
/** Right after `movePlayer`, for host and guest alike: he leaps as far as whoever is before him, not over them. From the key to the blow it is this long. */
const FLIGHT = 0.5;
export function reins(w: Pick<World, 'players'>, k: Player, act: boolean): void {
  if (!act || !posing(k) || k.grounded) return;
  const v = Math.hypot(k.vx, k.vz);
  const far = Math.min(...w.players.filter((q) => q.id !== k.id && q.status === 'up' && q.hiding < 0 && Math.abs(q.y - k.y) < 1.5 && sin(k.aim) * (q.x - k.x) + cos(k.aim) * (q.z - k.z) > 0.8 * dist(q, k)).map((q) => dist(q, k)));
  const keep = v > 0 ? Math.min(1, Math.max(0, far - 1.4) / FLIGHT / v) : 1;
  k.vx *= keep;
  k.vz *= keep;
}
/**
 * Somebody would see him fold up. Only who stands in plain view of him too, close by or with a light in their hand: of anybody hidden, or creeping up in
 * the dark, the eye on his button must not tell.
 */
export const watched = (w: World, k: Player): boolean => w.players.some((q) => q !== k && q.status === 'up' && q.hiding < 0 && !absent(w, q) && dist(q, k) < (q.lantern ? 24 : 9)
  && sin(q.aim) * (k.x - q.x) + cos(q.aim) * (k.z - q.z) > 0.4 * dist(q, k) && clearLine(k, q));

/** Whom he would leap at now. */
const prey = (w: World, k: Player): Player[] => (posing(k) ? w.players.filter((q) => q !== k && q.status === 'up' && q.hiding < 0 && !absent(w, q) && dist(q, k) < LEAP
  && Math.abs(q.y - k.y) < 1.5 && sin(k.aim) * (q.x - k.x) + cos(k.aim) * (q.z - k.z) > 0.8 * dist(q, k) && clearLine(k, q)) : []);
export const inLeap = (w: World, k: Player): Player | undefined => prey(w, k)[0];

/** They walk right up to him, not past him. */
const comes = (q: Player, k: Player): boolean => {
  const d = dist(q, k) || 1;
  const [x, z] = [(k.x - q.x) / d, (k.z - q.z) / d];
  return q.vx * x + q.vz * z > 0.5 && Math.abs(q.vx * z - q.vz * x) / Math.hypot(q.vx, q.vz) * d < 1.3;
};
/** Whoever stands over him and looks at him is about to put a hand on him. */
const bends = (q: Player, k: Player): boolean => dist(q, k) < REACH && sin(q.aim) * (k.x - q.x) + cos(q.aim) * (k.z - q.z) > 0.7 * dist(q, k);
/** They turn away from him, walk past or go. Whoever only steps aside and keeps an eye on him still looks. */
const leaves = (q: Player, k: Player): boolean => {
  const d = dist(q, k) || 1;
  const [x, z] = [(k.x - q.x) / d, (k.z - q.z) / d];
  const looks = sin(q.aim) * x + cos(q.aim) * z;
  const v = Math.hypot(q.vx, q.vz);
  return !comes(q, k) && (looks < 0.3 || (v > 0.5 && (looks < 0.7 || q.vx * x + q.vz * z < -0.6 * v)));
};
/** They stopped and only look, for so long: time enough to see him breathe. Or they bent down and thought better of it. Or they go, and that is no slip of the foot. */
export const STOPS = 1.5;
const [DOUBTS, GOES] = [1.8, 0.1];
/**
 * When his own screen tells him to burst out: not while somebody still comes to take him, for their hand is worth more than his blow.
 * At once when they turn away or walk past, and after a while when they only stand there. The key works all the time.
 */
export class Claws {
  private last = -9;
  private came = 0;
  private over = 0;
  private stayed = 0;
  out(w: World, k: Player): boolean {
    const t = w.time;
    const near = prey(w, k);
    // Whoever stood there when he lay down gets as long as whoever walked up.
    if (!near.length || near.some((q) => comes(q, k)) || t < this.last || t - this.last > 0.5) this.came = this.over = this.stayed = t;
    if (!near.some((q) => bends(q, k))) this.over = -9;
    if (!near.some((q) => leaves(q, k))) this.stayed = t;
    this.last = t;
    return near.length > 0 && t - this.over > DOUBTS && (t - this.came > STOPS || t - this.stayed > GOES);
  }
}

/** What he would lie there as (`Gimmick.pose`). `known`: the parts one of the crew has found. */
export function likeness(w: World, p: Player, known: ReadonlySet<number> = new Set()): number {
  const lies = w.items.filter((i) => isPart(i) && i.holder === ON_GROUND && i.lost <= 0);
  const like = lies.filter((i) => !lies.some((o) => o.kind === i.kind && dist(o, p) < APART))
    .sort((a, b) => Number(known.has(a.id)) - Number(known.has(b.id)) || dist(b, p) - dist(a, p) || a.id - b.id)[0];
  return POSED + (like ? (THINGS as readonly string[]).indexOf(like.kind) : THINGS.length - 1);
}

export class Gimmick {
  private wet = 0;
  private still = 0;
  private rush = 0;
  private left = 0;
  private stride = 0;
  private free = 0;
  private lain = 0;
  private stiff = 0;

  /** After prowl.ts has set his pace. Gives back a sound he makes, if any. */
  step(w: World, p: Player, dt: number): 'squeak' | 'rustle' | 'poof' | 'rattle' | undefined {
    if (waking(w) || p.status !== 'up') return void (p.guise = HIMSELF);
    // On his knee after a musket shot nobody keeps up a trick.
    const busy = p.windup > 0 || p.limp > 0 || p.stun > 1;
    if (w.killerLook === 'fisherman') {
      // Wading counts too: he goes under wherever it reaches his knees.
      const swims = p.pose === Pose.swim || (p.y < -0.45 && p.grounded);
      this.wet = swims ? WET : Math.max(0, this.wet - dt);
      // To throw and to strike he has to come up, and for a moment after.
      p.guise = swims && !busy && p.cooldown <= 0 ? SUNK : HIMSELF;
      if (!swims && p.load && p.load >= 1) p.load *= seaLegs(w.players.length)[this.wet > 0 ? 0 : 1];
      return;
    }
    if (w.killerLook === 'clown') {
      if (!masked(p)) {
        this.free = Math.max(0, this.free - dt);
        if (this.free > 0 && p.load && p.load >= 1) p.load *= BURST_PACE;
        return;
      }
      this.free = BURST;
      // A new host does not know since when: he keeps the face a little longer.
      this.left = (this.left || 6) - dt;
      if (this.left <= 0 || busy) {
        this.show(p);
        return 'poof';
      }
      // His shoes do not lie.
      this.stride += p.speed * dt;
      if (this.stride < 3.4) return;
      this.stride = 0;
      return 'squeak';
    }
    if (w.killerLook === 'junkman') {
      if (!posing(p)) {
        this.stiff = Math.max(0, this.stiff - dt);
        if (this.stiff > 0 && p.load && p.load >= 1) p.load *= STIFF_PACE;
        return;
      }
      this.lain += dt;
      if (busy || p.carry >= 0 || p.grip >= 0 || (this.lain > SQUAT && (p.speed > 1 || !p.grounded))) {
        if (busy) this.show(p, STIFF);
        else this.rise(p);
        return 'rattle';
      }
      const every = breathing(w, p);
      return Math.floor(w.time / every) !== Math.floor((w.time - dt) / every) ? 'rattle' : undefined;
    }
    const calm = !busy && p.speed < 0.6 && p.grounded && p.carry < 0 && p.grip < 0;
    this.still = calm && lush(p) && !w.players.some((q) => q !== p && shines(q) && dist(p, q) < FOUND && clearLine(q, p)) ? this.still + dt : 0;
    const was = p.guise;
    p.guise = this.still > SETTLE ? UNSEEN : HIMSELF;
    // A short rush out of cover, only after he really disappeared. Light can still flush him out.
    this.rush = Math.max(0, this.rush - dt);
    if (was === UNSEEN && p.guise === HIMSELF && (p.speed >= 0.6 || p.windup > 0)) this.rush = 1.6;
    if (this.rush > 0 && p.load && p.load >= 1) p.load *= w.players.length < 6 ? 1.2 : 1.15;
    return was !== p.guise ? 'rustle' : undefined;
  }

  /** The Clown puts on the face of whoever is furthest from the one he is after, and rather a computer player's: friends who talk need only ask each other. */
  wear(w: World, p: Player): void {
    const others = w.players.filter((q) => q !== p && q.status === 'up');
    const prey = [...others].sort((a, b) => dist(a, p) - dist(b, p))[0];
    // Not of one who may be standing right there.
    const mute = (q: Player) => Number(q.bot && dist(q, prey) > 25);
    const twin = others.filter((q) => q !== prey).sort((a, b) => mute(b) - mute(a) || dist(b, prey) - dist(a, prey))[0] ?? prey;
    if (!twin) return;
    p.guise = ((twin.look % 8) + 8) % 8;
    this.left = FACE_TIME;
    this.stride = 0;
  }

  /** Which parts one of the crew has seen or held. The host's alone, and not even the killer is told: he only sees what he has become. */
  private known = new Set<number>();
  look(w: World): void {
    if (w.killerLook !== 'junkman' || w.phase !== 'play') return;
    for (const i of w.items) {
      if (!isPart(i) || this.known.has(i.id)) continue;
      if (i.holder !== ON_GROUND || w.players.some((p) => p.role !== 'killer' && p.status === 'up' && dist(p, i) < FOUND_FROM && clearLine(p, i))) this.known.add(i.id);
    }
  }

  /**
   * Down he goes, as a part nobody of the crew has found yet: so nobody can say it is chained, a riddle or somewhere else. If they know them all, as the one
   * that lies furthest from here, and whoever remembers where has seen through him. Never as one in somebody's arms or in the boat, for every tray shows
   * those, nor beside the real one. If there is none he is a bandage. False: not here.
   */
  pose(w: World, p: Player): boolean {
    if (!p.grounded || p.cooldown > 0 || p.pose !== Pose.stand || landHeight(p.x, p.z) < 0.25) return false;
    p.guise = likeness(w, p, this.known);
    p.vx = p.vz = 0;
    this.lain = 0;
    return true;
  }

  /** By himself, and nothing came of it: that costs next to nothing, so he may try again round the next corner. */
  rise(p: Player): void {
    this.show(p, 0, AGAIN);
  }

  /** It was worth it: his blow out of the heap has hit, and that wakes his legs. */
  caught(): void {
    this.stiff = Math.min(this.stiff, STRETCH);
  }

  show(p: Player, stiff = STRETCH, wait: number = TRICKS.junkman): void {
    // Whatever came of it, he pays for it, and the wait for the next time begins now.
    if (posing(p)) [this.stiff, p.trick] = [stiff, wait];
    p.guise = HIMSELF;
  }
}

/** In the sea he is quicker than anybody on land. */
export const SEA_PACE = 6.9;

const withThing = (eyes: World, real: World): World => {
  const [thing, light] = [decoyOf(real), lightOf(real)];
  return thing ? { ...eyes, items: [...real.items, thing], nests: light ? [...eyes.nests, light] : eyes.nests } : eyes;
};
const lent = (k: Player): Player => ({ ...k, role: 'survivor', look: k.guise!, name: '', lantern: true, load: 1 });
const gone = (k: Player): Player => ({ ...k, x: 1e4, z: 1e4, status: 'ghost', guise: UNSEEN });
/** What the red moon puts on the map: every part that lies about, and him as one for as long as he has a light. Or the one light without a pin would be his. */
export function onRedMap(world: World & { lure?: Item; pinned?: boolean }): Item[] {
  const lie = world.items.filter((i) => isPart(i) && i.holder === ON_GROUND && i.lost <= 0);
  return world.pinned && world.lure && isPart(world.lure) ? [...lie, world.lure] : lie;
}
/**
 * The match as one browser may show it: to the eyes, to the ears, and to everything that warns of the killer.
 * Whoever is dead, or him himself, or everybody at the end, sees what is true. From the balloon one can still point at him, so up there one sees what the living see.
 */
export function asSeen(world: World, me: number): { eyes: World; ears: World; signs: World & { lure?: Item; pinned?: boolean } } {
  const k = world.players.find((p) => p.role === 'killer');
  const mine = world.players[me];
  // Somebody still loads: he does not find them standing there.
  if (k && k === mine && world.players.some((q) => absent(world, q))) return { eyes: { ...world, players: world.players.map((q) => (absent(world, q) ? { ...q, status: 'escaped', emote: 0 } : q === k && masked(k) ? lent(k) : q)) }, ears: world, signs: world };
  // In a borrowed face he looks out of it too: their height, their hand, their lantern.
  if (k && k === mine && masked(k) && world.phase === 'play') return { eyes: { ...world, players: world.players.map((q) => (q === k ? lent(k) : q)) }, ears: world, signs: world };
  // He sees himself lie there, with his own light and no other: so he knows what they see, and when he gives himself away.
  if (k && k === mine && posing(k)) return { eyes: withThing({ ...world, nests: [] }, world), ears: world, signs: world };
  // The dead see him lie there like that too, and know who it is.
  if (k && posing(k) && mine?.status === 'ghost' && !flew(mine)) return { eyes: withThing(world, world), ears: world, signs: world };
  if (!k || k === mine || world.phase !== 'play' || (k.guise ?? HIMSELF) === HIMSELF || (mine?.status !== 'up' && mine?.status !== 'down' && !(mine && flew(mine)))) return { eyes: world, ears: world, signs: world };
  const as = (p: Player): World => ({ ...world, players: world.players.map((q) => (q === k ? p : q)) });
  const signs = as(gone(k));
  if (k.guise === SUNK) return { eyes: world, ears: signs, signs };
  // Animals still know. That is the sign.
  if (k.guise === UNSEEN) return { eyes: as({ ...k, status: 'escaped' }), ears: signs, signs };
  // The signs know of the thing, or it would be the one part without a key over it.
  if (posing(k)) return { eyes: withThing(as({ ...k, status: 'escaped' }), world), ears: signs, signs: { ...signs, lure: decoyOf(world), pinned: !isOneTooMany(world) } };
  const twin = as(lent(k));
  return { eyes: twin, ears: twin, signs };
}
