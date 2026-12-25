/**
 * What makes each killer his own. The Fisherman is at home in the sea, the Clown looks like one of you, the Hermit is gone
 * when he stands still among plants. Pure logic: game.ts asks here, and `asSeen` is what the others' screens are given.
 */
import { flew } from './balloon';
import type { Player, World } from './game';
import { CAMP, DECOR, clearLine, dist, landHeight, type Vec2 } from './island';
import { Pose } from './move';
import { absent, waking } from './prowl';

/** `Player.guise`: himself, or the look he wears (0 to 7), or one of these. */
export const HIMSELF = -1;
export const SUNK = 98;
export const UNSEEN = 99;
export const masked = (p: { guise?: number }) => (p.guise ?? HIMSELF) >= 0 && p.guise! < 90;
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

export class Gimmick {
  private wet = 0;
  private still = 0;
  private left = 0;
  private stride = 0;
  private free = 0;

  /** After prowl.ts has set his pace. Gives back a sound he makes, if any. */
  step(w: World, p: Player, dt: number): 'squeak' | 'rustle' | 'poof' | undefined {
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
    const calm = !busy && p.speed < 0.6 && p.grounded && p.carry < 0 && p.grip < 0;
    this.still = calm && lush(p) && !w.players.some((q) => q !== p && shines(q) && dist(p, q) < FOUND && clearLine(q, p)) ? this.still + dt : 0;
    const was = p.guise;
    p.guise = this.still > SETTLE ? UNSEEN : HIMSELF;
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

  show(p: Player): void {
    p.guise = HIMSELF;
  }
}

/** In the sea he is quicker than anybody on land. */
export const SEA_PACE = 6.9;

const lent = (k: Player): Player => ({ ...k, role: 'survivor', look: k.guise!, name: '', lantern: true, load: 1 });
const gone = (k: Player): Player => ({ ...k, x: 1e4, z: 1e4, status: 'ghost', guise: UNSEEN });
/**
 * The match as one browser may show it: to the eyes, to the ears, and to everything that warns of the killer.
 * Whoever is dead, or him himself, or everybody at the end, sees what is true. From the balloon one can still point at him, so up there one sees what the living see.
 */
export function asSeen(world: World, me: number): { eyes: World; ears: World; signs: World } {
  const k = world.players.find((p) => p.role === 'killer');
  const mine = world.players[me];
  // Somebody still loads: he does not find them standing there.
  if (k && k === mine && world.players.some((q) => absent(world, q))) return { eyes: { ...world, players: world.players.map((q) => (absent(world, q) ? { ...q, status: 'escaped', emote: 0 } : q === k && masked(k) ? lent(k) : q)) }, ears: world, signs: world };
  // In a borrowed face he looks out of it too: their height, their hand, their lantern.
  if (k && k === mine && masked(k) && world.phase === 'play') return { eyes: { ...world, players: world.players.map((q) => (q === k ? lent(k) : q)) }, ears: world, signs: world };
  if (!k || k === mine || world.phase !== 'play' || (k.guise ?? HIMSELF) === HIMSELF || (mine?.status !== 'up' && mine?.status !== 'down' && !(mine && flew(mine)))) return { eyes: world, ears: world, signs: world };
  const as = (p: Player): World => ({ ...world, players: world.players.map((q) => (q === k ? p : q)) });
  const signs = as(gone(k));
  if (k.guise === SUNK) return { eyes: world, ears: signs, signs };
  // Animals still know. That is the sign.
  if (k.guise === UNSEEN) return { eyes: as({ ...k, status: 'escaped' }), ears: signs, signs };
  const twin = as(lent(k));
  return { eyes: twin, ears: twin, signs };
}
