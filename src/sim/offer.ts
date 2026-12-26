/**
 * What the keys would do for one player right now, on what, and what is missing if they would do nothing. Pure logic, and
 * the only place that knows: signs on things, prompts and thumb buttons all ask here. It follows `act` and `useThings` in game.ts.
 */
import { HANDLES, isKnot, knotFor, sidesOf } from './knots';
import { cryAt, isAsked } from './weight';
import {
  ABOARD, AT_HAND, BOAT_REACH, CAST_OFF, IN_BOAT, JAM, LOCK, ON_GROUND, REACH, atHelm, isFood, isJammed, isLocked, isPart, meant, nearestSpot, snareAhead,
  type Item, type Player, type World,
} from './game';
import { BOAT, HIDING_SPOTS, LOCKS, clearLine, dist, landHeight, type Vec2, MAP, maskedOf } from './island';
import { AIMS, PERSON, Pose, angleBetween, canTouch, heightOf, radiusOf, reach } from './move';
import { HIMSELF, decoyOf, lineHolds, masked } from './gimmick';
import { gripped } from './bored';
import { mealFor } from './meal';
import { gunBlock, gunOf } from './musket';
import { perchOf } from './trees';
import { STRIKE, reachOf, struckBy, unarmed } from './prowl';
import { HANGS, HANGS_KILLER, nooseAhead, nooseOf } from './noose';
import { fuseEnd, kegFor, shareOf } from './powder';
import { rising, ropeFor, spent } from './cargo';
import { HISS, cannonFor, left, stuck } from './cannon';
import { theGun } from './shot';
import { AFTER, burns, tableFor, tooHot } from './observatory';
import { SMEAR, WOUND, barred, blowAt, coverAt, drumAt, gateAt, headAt, bellAt, boardsAt, chimeAt, plateAt, projectorAt, touchFor } from './vaults';
import { twistOf } from './twists';
import { pestered } from './hive';
import { isGadget, mayPocket } from './gadgets';
import { useOf } from './uses';
import { crateFor } from './twists/drop';
import { CLIMB, climbing, rowboatFor, spotOf } from './twists/rowboat';
import { atRadio, cutTime, flyFor, mayFlare, seated, seatsFor, wakesAt } from './balloon';

export type Key = 'E' | 'F' | 'G' | 'Space' | 'hit' | 'grab';
/** The thing itself, so it can be lit. */
export type Thing = { kind: 'item' | 'prop' | 'spot' | 'person' | 'boat' | 'self' | 'vault' | 'flight' | 'noose'; id: number };

export interface Offer {
  key: Key;
  on: Thing;
  /** Where its sign hangs. */
  at: Vec2 & { y: number };
  /** The picture of what will happen, and a small one of what it happens with. */
  does: string;
  uses?: string;
  /** The picture of what is still missing. */
  lacks?: string;
  /** What is missing would only help. */
  extra?: boolean;
  hold?: boolean;
  /** It fills by itself: no key to press. */
  goes?: boolean;
  /** How far along it is, 0 to 1. */
  share?: number;
  /** Friends it would leave behind. */
  behind?: string[];
  /** Hearts won back so far, and how many it takes. */
  pips?: [number, number];
  /** What must be done first: so many of so many. Until then the key does nothing. */
  ticks?: [number, number];
  /** Seats on the flight the radio calls. */
  seats?: number;
  /** The thing shown in the badge must be put down. */
  drop?: boolean;
  /** Treachery. Only ever drawn for the traitor. */
  dark?: boolean;
  /** Only shown until it has been done a few times. */
  lesson?: string;
  /** For screen readers. */
  text: string;
}

export const REVIVE = 3.5;
/** A lie needs a friend within this far. */
export const EARSHOT = 25;
const face = (p: Player) => `face-${p.look % 8}`;
const top = (i: Item) => ({ x: i.x, z: i.z, y: i.y + (i.kind === 'totem' ? 1.15 : isPart(i) ? 0.75 : 0.45) });
const over = (p: Player) => ({ x: p.x, z: p.z, y: p.y + (p.status === 'down' || p.limp > 0 ? 0.75 : heightOf(p) + 0.35) });
const lies = (p: Player) => (i: Item) => i.holder === ON_GROUND && i.hot <= 0 && i.lost <= 0 && reach(p, i) < REACH;
const nearest = <T extends Vec2>(list: T[], p: Vec2): T | undefined => list.sort((a, b) => dist(a, p) - dist(b, p))[0];
/** All that seems to lie about, the Junkman as well, except to himself: on a screen he is `lure`, in the match itself he is asked for (gimmick.ts). */
export function seeming(world: World, p: Player): Item[] {
  const lure = p.role === 'killer' ? undefined : (world as { lure?: Item }).lure ?? decoyOf(world);
  return lure ? [...world.items, lure] : world.items;
}
/** What E means when two things are in reach: what you look at, as in game.ts. */
const wanted = (list: Item[], p: Player): Item | undefined => list.sort((a, b) => meant(p, a) - meant(p, b))[0];
const facing = (p: Player, o: Vec2) => Math.abs(angleBetween(p.aim, Math.atan2(o.x - p.x, o.z - p.z)));

export const frozen = (world: World, p: Player) => world.phase !== 'play' || p.limp > 0 || unarmed(world, p) || pestered(world, p);
const canTake = (p: Player, i: Item) => i.kind !== 'snare' && (i.kind === 'bandage' ? p.role !== 'killer' && p.hp < 3
  : isFood(i) ? p.food < 3 : i.kind === 'powder' ? p.role !== 'killer' && p.powder < 1 : isGadget(i) ? mayPocket(p, i) : p.carry < 0 && !(isPart(i) && (p.role === 'killer' || i.stuck > 0)));
const through = (world: World, p: Player) => (i: Item) => !barred(world, p, i);
const boatReady = (world: World) => (world.lesson?.step ?? 'engine') === 'engine' && world.items.every((i) => !isPart(i) || i.holder === IN_BOAT);
const atBoat = (): Offer['at'] => ({ x: BOAT.x, z: BOAT.z, y: 1.9 });

/** What feeding is good for, when you are hurt. */
const thanks = (p: Player): Partial<Offer> => (p.hp < 3 ? { pips: [1, 1] } : {});

/** At the balloon: fill it, climb in, cut the rope. */
function flyOffer(world: World, p: Player): Offer | undefined {
  const o = world.out;
  // The set takes no parts. Fit them at the boat, then come back with empty hands.
  if (o && !o.left && !o.comes && !p.seat && atRadio(o, p) && (!o.on || p.carry >= 0 || p.grip >= 0)) {
    const [done, needed] = wakesAt(world.items);
    const left = needed - done;
    const held = world.items[p.carry];
    return { key: 'E', on: { kind: 'flight', id: 0 }, at: { ...o.radio, y: o.radio.y + 1.95 }, does: 'radio',
      uses: held?.kind ?? (p.grip >= 0 ? 'hands' : 'balloon'), seats: seatsFor(world.players.length),
      ticks: [o.on ? needed : done, needed], drop: o.on || (held ? !isPart(held) : p.grip >= 0),
      text: o.on ? 'Free your hands' : held && isPart(held) ? 'Fit at boat' : `Fit ${left} more part${left === 1 ? '' : 's'}` };
  }
  const does = flyFor(world, p);
  if (!does || !o) return undefined;
  if (does === 'call' || does === 'mend') {
    const alone = !world.players.some((q) => q !== p && q.hold > 0 && flyFor(world, q) === does);
    // Over the set, clear of whoever stands at it.
    const set = { ...o.radio, y: o.radio.y + 1.95 };
    return { key: 'E', on: { kind: 'flight', id: 0 }, at: set, does: 'radio', seats: seatsFor(world.players.length), uses: does === 'call' ? 'balloon' : 'wrench', lacks: alone ? 'take' : undefined, extra: true, hold: true, share: does === 'call' ? o.call : 1 - o.broken, text: does === 'call' ? 'Hold to call' : 'Hold to mend it' };
  }
  // From inside it hangs where one looks, beside the basket not over it.
  const at = { x: o.at.x, z: o.at.z, y: o.at.y + (p.seat ? 1.5 : 1.75) };
  const base = { key: 'E', on: { kind: 'flight', id: 0 }, at, does: 'balloon' } as const;
  if (does === 'burn') {
    const alone = !world.players.some((q) => q !== p && q.hold > 0 && flyFor(world, q) === 'burn');
    return { ...base, uses: 'flame', lacks: alone ? 'take' : undefined, extra: true, hold: true, share: o.air, text: 'Hold to fill it' };
  }
  if (does === 'climb') return { ...base, uses: 'next', text: 'Climb in' };
  // Whose face the Clown wears is as good as here, or its absence would tell who he is.
  const him = world.players.find(masked);
  const left = seated(world).length < seatsFor(world.players.length) ? world.players.filter((q) => !q.seat && q.role !== 'killer' && (q.status === 'up' || q.status === 'down') && (dist(q, o.at) < 30 || (!!him && q.look % 8 === him.guise && dist(him, o.at) < 30))).map(face) : [];
  return { ...base, uses: 'next', behind: left.length ? left : undefined, hold: true, share: p.hold / cutTime(world), text: left.length ? 'Hold to fly without them' : 'Hold to fly' };
}

/** What E does, or Space when something holds you. At most one thing. */
export function mainOffer(world: World, p: Player): Offer | undefined {
  // Shot by a friend, nobody can do anything for a moment.
  if (frozen(world, p) || (p.stun > 0.3 && p.role !== 'killer')) return undefined;
  const self = { kind: 'self', id: p.id } as const;
  const [open, close] = [through(world, p), lies(p)];
  const near = (i: Item) => close(i) && open(i);
  if (p.status === 'down') {
    const i = p.heldBy < 0 ? nearest(world.items.filter((o) => o.kind === 'bandage' && near(o)), p) : undefined;
    return i && { key: 'E', on: { kind: 'item', id: i.id }, at: top(i), does: 'heart', uses: 'bandage', text: 'Heal' };
  }
  // In front of them, where they look.
  if (mayFlare(world, p)) return { key: 'E', on: self, at: { x: p.x + Math.sin(p.aim) * 4, z: p.z + Math.cos(p.aim) * 4, y: p.y + 0.6 }, does: 'flame', uses: 'hunter', text: 'Throw a light where he is' };
  if (p.status !== 'up') return undefined;
  if (p.snared > 0) return { key: 'Space', on: self, at: over(p), does: 'snare', uses: 'jump', share: 1 - p.snared / (!nooseOf(world, p) ? 3 : p.role === 'killer' ? HANGS_KILLER : HANGS), text: 'Break free' };
  if (p.heldBy >= 0) return { key: 'Space', on: self, at: over(p), does: 'jump', text: 'Break free' };
  if (p.hiding >= 0) return { key: 'E', on: self, at: { x: p.x, z: p.z, y: p.y + 1.5 }, does: 'door', text: perchOf(p.hiding) ? 'Climb down' : 'Come out' };
  const lamp = p.lantern ? undefined : world.lesson?.lamp;
  if (lamp && reach(p, lamp) < REACH) return { key: 'E', on: self, at: { ...lamp, y: lamp.y + 0.9 }, does: 'lantern', uses: 'take', text: 'Take the lantern' };
  const held = world.items[p.carry] as Item | undefined;
  const good = p.role !== 'killer';
  // Before anything else: he lies there for a moment only.
  const meal = mealFor(world, p);
  if (meal) return { key: 'E', on: { kind: 'person', id: meal.id }, at: over(meal), does: 'angry totem', uses: `face-${world.killerLook}`, lesson: 'devour', text: 'Feed him to it' };
  if (good) {
    const friend = world.players.find((q) => q.status === 'down' && q !== p && q.heldBy < 0 && q.limp <= 0 && reach(p, q) < REACH);
    if (friend && !p.seat) return { key: 'E', on: { kind: 'person', id: friend.id }, at: over(friend), does: 'heart', hold: true, share: (friend.aid ?? 0) / REVIVE, text: 'Hold to help' };
    // Nothing that merely stands beside it goes before a riddle.
    const knot = knotFor(world, p);
    if (knot && knot.k >= 0) {
      const [a, can] = [sidesOf(knot.item)[knot.k], knot.item.kind === 'fuel can'];
      const at = { x: knot.item.x + Math.sin(a) * 0.9, z: knot.item.z + Math.cos(a) * 0.9, y: knot.item.y + 1.15 };
      return { key: 'E', on: { kind: 'item', id: knot.item.id * 10 + knot.k + HANDLES }, at, does: can ? 'turn' : 'pull', text: can ? 'Turn' : 'Pull' };
    }
    const fly = flyOffer(world, p);
    if (fly) return fly;
    if (p.seat) return undefined;
    if (atHelm(p) && world.sailing > 0 && !world.lesson) {
      const behind = world.players.filter((q) => q !== p && q.role !== 'killer' && (q.status === 'up' || q.status === 'down') && dist(q, BOAT) >= ABOARD).map(face);
      if (behind.length) return { key: 'E', on: { kind: 'boat', id: 0 }, at: atBoat(), does: 'boat', uses: 'next', behind, hold: true, share: p.hold / CAST_OFF, text: 'Hold to leave without them' };
    }
    if (atHelm(p) && world.sailing <= 0 && boatReady(world)) return { key: 'E', on: { kind: 'boat', id: 0 }, at: atBoat(), does: 'boat', uses: 'run', hold: true, share: world.engine, text: 'Hold to start' };
    const gun = theGun();
    const shoots = gun && cannonFor(world, p);
    if (shoots) {
      const inside = p.pose === Pose.barrel;
      const at = inside ? { x: p.x + Math.sin(p.aim) * 3, z: p.z + Math.cos(p.aim) * 3, y: p.y + 1.5 } : { x: gun.x, z: gun.z, y: gun.y + 2.1 };
      if (shoots === 'burns') return { key: 'E', on: self, at, does: 'cannon', uses: 'flame', goes: true, share: 1 - left(world) / HISS, text: 'Hold on' };
      if (shoots === 'light') return { key: 'E', on: self, at, does: 'cannon', uses: 'flame', lesson: inside ? undefined : 'cannon light', text: inside && !stuck(world, p) ? 'Light it. Jump to climb out' : 'Light it' };
      return { key: 'E', on: self, at, does: 'cannon', uses: 'next', lesson: 'cannon', lacks: shoots === 'hot' ? 'wait' : undefined, text: 'Climb in' };
    }
    const table = tableFor(p);
    const rope = ropeFor(p);
    // Pulled: the time left to be somewhere else.
    if (rope && rising(world)) return { key: 'E', on: self, at: { x: rope.x, z: rope.z, y: rope.y + 1.9 }, does: 'horn', uses: 'run', lesson: 'horn run', goes: true, share: rising(world), text: 'Run. It blows soon' };
    if (rope) return { key: 'E', on: self, at: { x: rope.x, z: rope.z, y: rope.y + 1.9 }, does: 'horn', uses: 'take', lesson: 'horn', lacks: spent(world) ? 'wait' : undefined, text: 'Pull. It blows a little later' };
    if (table) return { key: 'E', on: self, at: { x: table.x, z: table.z, y: table.y + 1.75 }, does: 'eye', lesson: 'eye', lacks: tooHot(world) ? 'wait' : undefined, hold: true, share: burns(world) ? (world.sky!.lit - world.time) / AFTER : 0, text: 'Hold to see where he is' };
    const touch = touchFor(world, p);
    if (touch) {
      const l = LOCKS[touch.vault];
      if (touch.do === 'push') return { key: 'E', on: { kind: 'vault', id: touch.vault * 10 + touch.place }, at: { ...plateAt(l, touch.place), y: l.y + (maskedOf(MAP) ? 1.86 : 1.5) }, does: 'push', text: 'Push' };
      if (touch.do === 'wind') return { key: 'E', on: { kind: 'vault', id: touch.vault * 10 + 6 }, at: { ...projectorAt(l), y: l.y + 0.8 }, does: 'wind', hold: true, share: Math.max(0, Math.min(1, ((world.vaults![touch.vault].lit ?? 0) - world.time) / WOUND)), text: 'Hold to crank' };
      if (touch.do === 'ring') return { key: 'E', on: { kind: 'vault', id: touch.vault * 10 + touch.bell }, at: bellAt(l, touch.bell), does: 'ring', text: 'Ring' };
      if (touch.do === 'face') return { key: 'E', on: { kind: 'vault', id: touch.vault * 10 + touch.head }, at: { ...headAt(l, touch.head), y: l.y + 2.15 }, does: 'turn', text: 'Turn' };
      if (touch.do === 'play') return { key: 'E', on: { kind: 'vault', id: touch.vault * 10 + 6 }, at: { ...chimeAt(l), y: l.y + 2.1 }, does: 'play', text: 'Listen' };
      const on = { kind: 'vault', id: touch.vault * 10 + (touch.do === 'turn' ? touch.drum : touch.do === 'pull' ? 3 + touch.cover : 6) } as const;
      if (touch.do === 'turn') return { key: 'E', on, at: { ...drumAt(l, touch.drum), y: l.y + 1.72 }, does: 'turn', text: 'Turn' };
      if (touch.do === 'pull') return { key: 'E', on, at: coverAt(l, touch.cover), does: 'pull', lesson: 'cover', text: 'Pull it off' };
      // Anybody may, so it looks like anything else one can do. Only on the traitor's own screen has it their colour.
      return { key: 'E', on, at: { ...coverAt(l, world.vaults![touch.vault].under), y: l.y + 1 }, does: 'smudge', hold: true, extra: true, dark: p.role === 'traitor' && !p.caught, share: p.hold / SMEAR, text: 'Hold to paint over it' };
    }
    const blow = held ? undefined : blowAt(world, p);
    // Shut in, or a lock that has begun to give way: only then is hitting it worth a sign.
    if (blow && (blow.on === 'boards' || world.vaults![blow.vault].helps)) {
      const [l, v] = [LOCKS[blow.vault], world.vaults![blow.vault]];
      return { key: 'hit', on: { kind: 'vault', id: blow.vault * 10 + 7 }, at: blow.on === 'boards' ? boardsAt(l) : gateAt(l), does: 'fist', uses: 'noise', share: blow.on === 'boards' ? 1 - v.boards / 4 : v.bent / 8, lesson: 'gate', text: 'Break it. The killer hears' };
    }
    const jam = held ? undefined : world.items.find((i) => isJammed(i) && !isKnot(i) && i.holder === ON_GROUND && reach(p, i) < AT_HAND);
    if (jam) {
      const hands = world.players.filter((q) => q !== p && q.hold > 0 && q.role !== 'killer' && reach(q, jam) < AT_HAND).length;
      return { key: 'E', on: { kind: 'item', id: jam.id }, at: top(jam), does: jam.kind, uses: 'noise', lacks: hands ? undefined : 'take', extra: true, hold: true, share: 1 - jam.stuck / JAM, text: 'Hold to pull it loose' };
    }
    const snared = world.players.find((q) => q !== p && q.snared > 0 && reach(p, q) < REACH);
    if (snared) return { key: 'E', on: { kind: 'person', id: snared.id }, at: over(snared), does: 'take', uses: 'snare', text: 'Set free' };
    if (held && isPart(held) && dist(p, BOAT) < BOAT_REACH) return { key: 'E', on: { kind: 'boat', id: 0 }, at: atBoat(), does: 'boat', uses: held.kind, text: 'Fit' };
    const locked = world.items.find((i) => isLocked(i) && i.holder === ON_GROUND && reach(p, i) < REACH);
    if (locked && !held) {
      // Blows open the lock, and the killer hears every one.
      const other = wanted(seeming(world, p).filter((i) => near(i) && canTake(p, i)), p);
      if (!other) return { key: 'hit', on: { kind: 'item', id: locked.id }, at: top(locked), does: 'fist', uses: 'noise', share: 1 - locked.stuck / LOCK, text: 'Locked. Hit it, but the killer hears' };
    }
  }
  const keg = kegFor(world, p);
  if (keg >= 0) {
    const o = world.props[world.kegs![keg].prop];
    return { key: 'E', on: { kind: 'prop', id: world.kegs![keg].prop }, at: fuseEnd(o), does: 'spark', lesson: 'spark', hold: true, share: shareOf(p.hold), text: 'Hold to light the fuse' };
  }
  const crate = held || p.grip >= 0 || !twistOf(world, 'drop') ? undefined : crateFor(twistOf(world, 'drop'), world.time, p);
  if (crate) {
    const alone = good && !world.players.some((q) => q !== p && q.hold > 0 && q.role !== 'killer' && reach(q, crate) < REACH);
    return { key: 'E', on: self, at: { x: crate.x, z: crate.z, y: crate.y + 1.5 }, does: 'cake', uses: 'take', lacks: alone ? 'take' : undefined, extra: true, hold: true, share: twistOf(world, 'drop')!.open, text: 'Hold to open' };
  }
  const rowing = world.twist?.name === 'rowboat' ? world.twist : undefined;
  const does = held ? undefined : rowboatFor(rowing, world.time, p);
  if (rowing && does) {
    const { x, z } = spotOf(rowing, world.time)!;
    const at = { x, z, y: Math.max(-0.3, landHeight(x, z)) + 1.5 };
    if (does === 'sit') return { key: 'E', on: self, at, does: 'rowboat', uses: 'next', extra: true, hold: true, share: climbing(rowing, world.time, p) / CLIMB, text: 'Hold to row off alone' };
    return { key: 'E', on: self, at, does: 'rowboat', uses: 'take', extra: true, hold: true, share: rowing.push, text: 'Hold to push it out' };
  }
  const totem = world.items.find((i) => i.kind === 'totem')!;
  const host = world.players[totem.holder];
  if (held?.kind === 'cake' && totem.lost <= 0 && (host ? reach(p, host) < REACH : near(totem))) return { key: 'E', on: { kind: 'item', id: totem.id }, at: host ? over(host) : top(totem), does: 'totem', uses: 'cake', text: 'Feed it the cake' };
  if (p.food > 0 && near(totem)) return { key: 'E', on: { kind: 'item', id: totem.id }, at: top(totem), does: 'totem', uses: 'coconut', ...thanks(p), text: 'Feed' };
  if (p.grip < 0) {
    const i = wanted(seeming(world, p).filter((o) => near(o) && canTake(p, o)), p);
    if (i) return { key: 'E', on: { kind: 'item', id: i.id }, at: top(i), does: i.kind === 'bandage' ? 'heart' : 'take', uses: i.kind, text: i.kind === 'bandage' ? 'Heal' : isGadget(i) ? `Take the ${useOf(i.kind)?.name}` : `Take ${i.kind}` };
  }
  if (p.food > 0 && held === totem) return { key: 'E', on: self, at: over(p), does: 'totem', uses: 'coconut', ...thanks(p), text: 'Feed' };
  const trap = good ? snareAhead(world, p) : undefined;
  if (trap) return { key: 'E', on: { kind: 'item', id: trap.id }, at: top(trap), does: 'take', uses: 'snare', text: 'Undo the trap' };
  const spot = nearestSpot(p);
  const loop = good && spot < 0 ? nooseAhead(world, p) : undefined;
  if (loop) return { key: 'E', on: { kind: 'noose', id: world.nooses!.indexOf(loop) }, at: { x: loop.x, y: loop.y + 0.45, z: loop.z }, does: 'take', uses: 'snare', lesson: 'noose', text: 'Undo the trap' };
  // Hiding has a lesson of its own.
  if (spot < 0 || ['walk', 'run', 'lantern', 'part', 'boat'].includes(world.lesson?.step ?? '')) return undefined;
  const h = HIDING_SPOTS[spot];
  const at = { x: h.x, z: h.z, y: h.y + (h.kind === 'locker' ? 1.9 : h.kind === 'tent' ? 1.5 : 1.35) };
  if (!good) return perchOf(spot) ? { key: 'E', on: { kind: 'spot', id: spot }, at, does: 'fist', lesson: 'shake', text: 'Hit the tree' } : { key: 'E', on: { kind: 'spot', id: spot }, at, does: 'search', text: 'Search' };
  if (p.carry >= 0 || p.grip >= 0 || world.players.some((q) => q.hiding === spot)) return undefined;
  return { key: 'E', on: { kind: 'spot', id: spot }, at, does: 'hide', ...(perchOf(spot) ? { uses: 'jump', lesson: 'climb', text: 'Climb' } : { text: 'Hide' }) };
}

/** From further off hardly any throw hits. The traitor's F throws food as well while he is this close (game.ts). */
const LOB = 14;
/** A part flies less far than a coconut, and a friend catches only from close by. */
const HURL = 7;
const TOSS = 10;
/** Somebody in plain sight, straight ahead and on their feet, whom a throw would reach. */
const target = (world: World, p: Player, far: number, want: (q: Player) => boolean): Player | undefined =>
  nearest(world.players.filter((q) => q !== p && q.status === 'up' && q.hiding < 0 && q.limp <= 0 && want(q) && dist(p, q) > 2 && dist(p, q) < far && facing(p, q) < 0.5 && clearLine(p, q)), p);

/** What food is good for besides eating: it floors him, and a hurt friend catches it. The first night has a sign of its own for it. */
function lob(world: World, p: Player): Offer | undefined {
  if (world.lesson || p.food <= 0) return undefined;
  const totem = world.items.find((i) => i.kind === 'totem')!;
  // Beside the totem the same key feeds it.
  if (p.role === 'survivor' && (totem.holder === p.id || lies(p)(totem))) return undefined;
  const killer = target(world, p, LOB, (q) => q.role === 'killer');
  if (killer) return { key: 'F', on: { kind: 'person', id: killer.id }, at: over(killer), does: 'throw', uses: 'coconut', lesson: 'lob', text: 'Throw food at the killer' };
  const friend = p.role === 'survivor' ? target(world, p, TOSS, (q) => q.role !== 'killer' && q.hp < 3 && !q.caught && q.carry < 0 && q.grip < 0) : undefined;
  return friend && { key: 'F', on: { kind: 'person', id: friend.id }, at: over(friend), does: 'throw', uses: 'heart', lesson: 'treat', text: 'Throw food to your friend' };
}

/** The killer a ghost would shout at. In a borrowed face he is a friend like any other, and under the ground he hears nothing. */
export const frightens = (world: World, p: Player): Player | undefined => world.players.find((q) => q.role === 'killer' && dist(q, p) < 5 && !masked(q) && !gripped(q));

/** Whom he is closing in on, for the dead: there they are needed. Not while the living could not tell that he is about. */
export function hunted(world: World): Player | undefined {
  const killer = world.players.find((q) => q.role === 'killer');
  if (!killer || killer.guise !== HIMSELF || killer.under > 0 || world.killerWait > 0) return undefined;
  return nearest(world.players.filter((q) => q.role !== 'killer' && q.status === 'up' && q.hiding < 0 && dist(q, killer) < 25), killer);
}

/** The loose thing a ghost would throw, or -1. With the killer right there it shouts at him instead. */
export function hurls(world: World, p: Player): number {
  if (frightens(world, p)) return -1;
  // No powder: it goes off where it lands, and a friend may only stumble.
  const prop = loose(world, p, 4, 'powderkeg');
  return world.players.some((q) => q.grip === prop) ? -1 : prop;
}

/** A ghost's eyes are this far to the right of it, so that its body is not in the way of what it throws. */
export const GHOST_EYE = 1.2;

/** How far a ghost throws: as far as whoever stands about where it looks, whoever that is. */
export const hurlFar = (world: World, p: Player): number => {
  const q = nearest(world.players.filter((o) => o.status === 'up' && o.hiding < 0 && dist(p, o) < 15 && facing(p, o) < 0.35), p);
  return q ? dist(p, q) : 9;
};

/** What F does: always something of your own, never the thing in front of you. */
export function ownOffer(world: World, p: Player): Offer | undefined {
  // Up a tree with a coconut, and he stands right below.
  if (p.food > 0 && p.status === 'up' && perchOf(p.hiding)) {
    const below = world.players.find((q) => q.role === 'killer' && q.status === 'up' && q.limp <= 0 && !masked(q) && dist(p, q) < 1.5);
    return below && { key: 'F', on: { kind: 'person', id: below.id }, at: over(below), does: 'throw', uses: 'coconut', lesson: 'lob', text: 'Drop it on his head' };
  }
  if (frozen(world, p) || p.hiding >= 0 || p.stun > 0) return undefined;
  if (p.status === 'ghost') {
    if (p.trick > 0) return undefined;
    const { killer, prop } = { killer: frightens(world, p), prop: hurls(world, p) };
    // Whoever lies there already cannot jump.
    if (killer && killer.limp > 0) return undefined;
    if (killer) return { key: 'F', on: { kind: 'person', id: killer.id }, at: over(killer), does: 'ghost', text: 'Boo' };
    return prop < 0 ? undefined : { key: 'F', on: { kind: 'prop', id: prop }, at: { ...world.props[prop], y: world.props[prop].y + 0.8 }, does: 'hurl', text: 'Throw' };
  }
  if (p.status !== 'up') return undefined;
  if (p.role !== 'killer' && world.items[p.carry]?.kind === 'cake') return { key: 'F', on: { kind: 'self', id: p.id }, at: over(p), does: 'heart', uses: 'cake', text: 'Eat it all yourself' };
  const throws = p.role === 'killer' ? undefined : lob(world, p);
  if (p.role === 'traitor' && !p.caught) {
    if (p.carry < 0 && p.trick <= 0 && dist(p, BOAT) < BOAT_REACH && world.sailing <= 0) {
      const part = world.items.find((i) => isPart(i) && i.holder === IN_BOAT);
      if (part) return { key: 'F', on: { kind: 'boat', id: 0 }, at: { ...atBoat(), y: 1.3 }, does: 'steal', uses: part.kind, dark: true, text: 'Steal' };
    }
    if (throws) return throws;
    const friend = p.trick <= 0 ? victim(world, p) : undefined;
    if (friend && facing(p, friend) < 0.6) return { key: 'F', on: { kind: 'person', id: friend.id }, at: over(friend), does: `face-${world.killerLook}`, dark: true, text: `Tell the killer where ${friend.name} is` };
    if (!friend && p.trick <= 0 && !victim(world, p) && cryAt(p)) return { key: 'F', on: { kind: 'self', id: p.id }, at: over(p), does: 'scream', dark: true, text: 'Scream over there' };
  }
  if (throws) return throws;
  if (p.role !== 'killer' || p.trick > 0 || p.windup > 0 || p.carry >= 0 || p.grip >= 0) return undefined;
  // Something to leave here needs no sign in the middle: the button says it, and somebody may be standing there.
  if (world.killerLook !== 'fisherman') return undefined;
  const prey = nearest(world.players.filter((q) => q !== p && q.status === 'up' && q.hiding < 0 && q.safe <= 0 && lineHolds(p, q.x, q.z, dist(p, q)) && dist(p, q) > 3 && facing(p, q) < 0.3 && canTouch(p, q)), p);
  return prey && { key: 'F', on: { kind: 'person', id: prey.id }, at: over(prey), does: 'hook', text: 'Hook' };
}

/** A scare counts only with a living friend within fourteen metres of him. */
export const guardedFriend = (world: World, killer: Player) => world.players.find((q) => q.role !== 'killer' && q.status === 'up' && dist(q, killer) < 14);

/** What the hands could do: hit someone, grab a crate. */
export function handOffer(world: World, p: Player): Offer | undefined {
  if (frozen(world, p) || p.status !== 'up' || p.hiding >= 0 || p.snared > 0) return undefined;
  const gun = gunOf(world, p);
  if (p.role !== 'killer' && p.stun <= 0 && p.fuse === 0 && p.grip !== AIMS && gun && !gunBlock(gun, p)) {
    // Low in front of you, clear of what you aim at.
    const at = { x: p.x + Math.sin(p.aim) * 2.4, z: p.z + Math.cos(p.aim) * 2.4, y: p.y + 0.4 };
    return { key: 'hit', on: { kind: 'self', id: p.id }, at, does: 'ball', lesson: 'musket', text: 'Fire. Everybody hears it' };
  }
  if (p.carry >= 0) {
    // Not the gun: that one is for loading. What you throw at him is on the ground beside him afterwards.
    const held = world.items[p.carry];
    const killer = world.lesson || p.role === 'killer' || p.stun > 0 || held.kind === 'musket' ? undefined : target(world, p, HURL, (q) => q.role === 'killer');
    return killer && { key: 'hit', on: { kind: 'person', id: killer.id }, at: over(killer), does: 'throw', uses: held.kind, lesson: 'hurl', text: `Throw the ${held.kind} at the killer` };
  }
  if (p.grip >= 0) {
    const o = p.grip >= PERSON ? undefined : world.props[p.grip];
    // With a burning keg in the arms the key stays, however near he is: that is when it is wanted.
    const burns = world.kegs?.some((k) => k.prop === p.grip && k.lit > 0 && !k.gone);
    return { key: 'hit', on: { kind: 'self', id: p.id }, at: o ? { x: o.x, z: o.z, y: o.y + 0.7 } : over(p), does: 'throw', lesson: burns ? 'hurl' : 'toss', text: 'Throw' };
  }
  if (p.role === 'killer') {
    const prey = swipeAt(world, p);
    return prey && { key: 'hit', on: { kind: 'person', id: prey.id }, at: over(prey), does: 'swipe', lesson: 'hit', text: 'Hit' };
  }
  if (world.players.some((q) => q.role === 'killer' && q.status === 'up' && q.hiding < 0 && dist(p, q) < 1.5 && facing(p, q) < 1)) return undefined;
  const prop = loose(world, p, radiusOf(p) + 1.3);
  if (prop < 0 || facing(p, world.props[prop]) > 0.5) return undefined;
  const o = world.props[prop];
  return { key: 'grab', on: { kind: 'prop', id: prop }, at: { x: o.x, z: o.z, y: o.y + 0.75 }, does: 'take', hold: true, lesson: 'grab', text: 'Hold to grab' };
}

/** A fallen friend in front of empty hands: they go over the shoulder, as `hands` in game.ts takes them. */
export function carryOffer(world: World, p: Player): Offer | undefined {
  if (frozen(world, p) || p.status !== 'up' || p.role === 'killer' || p.hiding >= 0 || p.snared > 0 || p.heldBy >= 0 || p.stun > 0 || p.hold > 0 || p.carry >= 0 || p.grip >= 0) return undefined;
  if ([Pose.swim, Pose.dive, Pose.climb, Pose.hang, Pose.haul].includes(p.pose as never)) return undefined;
  const q = nearest(world.players.filter((o) => o !== p && o.role !== 'killer' && o.status === 'down' && o.heldBy < 0 && o.limp <= 0 && Math.abs(o.y - p.y) <= 1.4
    && Math.hypot(o.x - p.x - Math.sin(p.aim) * 1.05, o.z - p.z - Math.cos(p.aim) * 1.05) < radiusOf(p) + 0.75 && canTouch(p, o)), p);
  return q && { key: 'grab', on: { kind: 'person', id: q.id }, at: over(q), does: face(q), uses: 'jump', hold: true, lesson: 'carry', text: 'Carry' };
}

/** The cross, first swipe sign and red thumb agree. Check the actual arc and obstacles,
 * then allow for a runner leaving reach or still being safe when the blow falls. */
function swipeAt(world: World, p: Player): Player | undefined {
  if (p.cooldown > 0 || p.windup > 0 || p.stun > 0 || p.grip >= 0 || p.snared > 0 || p.hiding >= 0 || p.status !== 'up' ||
      p.pose === Pose.dive || p.pose === Pose.slide || frozen(world, p)) return undefined;
  const q = struckBy(world, p);
  if (!q || q.safe > STRIKE) return undefined;
  return Math.hypot(q.x - p.x + (q.vx - p.vx) * STRIKE, q.z - p.z + (q.vz - p.vz) * STRIKE) < reachOf(world) ? q : undefined;
}

/** Somebody stands within a blow, in front of you. */
export const inFront = (world: World, p: Player): boolean => p.carry < 0 && (p.role === 'killer' ? !!swipeAt(world, p) : world.players.some((q) => {
  const d = dist(q, p);
  if (q === p || q.status !== 'up' || q.hiding >= 0 || d > 1.5 || Math.abs(q.y - p.y) > 1.7) return false;
  return (Math.sin(p.aim) * (q.x - p.x) + Math.cos(p.aim) * (q.z - p.z)) / (d || 1) > 0.5;
}));

/** The friend a lie would be about: whoever is nearest, as in game.ts. */
export const victim = (world: World, p: Player): Player | undefined =>
  nearest(world.players.filter((q) => q !== p && q.role !== 'killer' && q.status === 'up' && dist(p, q) < EARSHOT), p);

function loose(world: World, p: Player, far: number, but?: string): number {
  let best = far;
  let found = -1;
  world.props.forEach((o, i) => {
    const d = dist(o, p) + Math.max(0, Math.abs(o.y - p.y - 0.4) - 1);
    if (d < best && o.kind !== but) [best, found] = [d, i];
  });
  return found;
}

export interface Refusal { on?: Thing; at?: Offer['at']; lacks: string; /** There, but it does not help now. */ full?: boolean }
/** Why nothing happened, as a picture. */
export function refusal(world: World, p: Player, key: Key): Refusal | undefined {
  // While the totem asks, F and E are the answer (weight.ts).
  if (world.phase !== 'play' || p.limp > 0 || isAsked(p.deal)) return undefined;
  if (unarmed(world, p)) return { lacks: 'lock', full: true };
  if (key === 'hit' || key === 'grab') {
    const gun = gunOf(world, p);
    const lacks = gun && p.role !== 'killer' && p.status === 'up' && !p.fuse && gunBlock(gun, p);
    return lacks ? { lacks } : undefined;
  }
  if (key === 'G') return p.carry < 0 && p.grip < 0 ? { lacks: 'take' } : undefined;
  if (key === 'F') {
    if (p.trick > 0 && (p.role !== 'survivor' || p.status === 'ghost')) return { lacks: 'wait', full: true };
    if (p.role === 'traitor' && !p.caught) return victim(world, p) || cryAt(p) ? undefined : { lacks: 'people' };
    return p.status === 'up' && p.role === 'survivor' && !p.food ? { lacks: 'coconut' } : undefined;
  }
  if (key !== 'E' || p.status !== 'up') return undefined;
  const good = p.role !== 'killer';
  const held = world.items[p.carry] as Item | undefined;
  const i = wanted(seeming(world, p).filter((o) => lies(p)(o) && o.kind !== 'snare' && !barred(world, p, o)), p);
  const bars = world.items.find((o) => lies(p)(o) && barred(world, p, o));
  if (!i && bars && good) return { on: { kind: 'item', id: bars.id }, at: top(bars), lacks: 'riddle' };
  if (i) {
    const base = { on: { kind: 'item', id: i.id } as const, at: top(i) };
    if (isLocked(i) && good) return { ...base, lacks: held ? held.kind : 'lock', full: !!held };
    if (isFood(i)) return { ...base, lacks: 'coconut', full: true };
    if (i.kind === 'bandage' && good) return { ...base, lacks: 'heart', full: true };
    if (held) return { ...base, lacks: held.kind, full: true };
    return { ...base, lacks: 'close', full: true };
  }
  if (good && dist(p, BOAT) < BOAT_REACH && world.sailing <= 0) {
    const part = world.items.find((o) => isPart(o) && o.holder !== IN_BOAT);
    if (part) return { on: { kind: 'boat', id: 0 }, at: atBoat(), lacks: part.kind };
  }
  const spot = nearestSpot(p);
  if (spot >= 0 && good) {
    const h = HIDING_SPOTS[spot];
    const at = { x: h.x, z: h.z, y: h.y + 1.4 };
    const inside = world.players.find((q) => q.hiding === spot);
    if (inside) return { on: { kind: 'spot', id: spot }, at, lacks: face(inside), full: true };
    if (held) return { on: { kind: 'spot', id: spot }, at, lacks: held.kind, full: true };
  }
  return { lacks: '' };
}

/** Something you do again and again is told until you know it. After that the trick in the corner lights up, and that is enough. */
export const lessonOf = (o: Offer): string => o.lesson ?? (o.does === 'steal' ? 'steal' : o.dark && o.on.kind === 'person' ? 'lie' : o.key === 'hit' ? 'chain'
  : o.on.kind === 'self' && o.does === 'totem' ? 'fed' : o.does === 'heart' ? `heart ${o.on.kind}` : o.does === 'boat' ? `boat ${o.uses === 'run' || o.uses === 'next' ? o.uses : 'part'}` : o.does);
/** The first words of it, for a sign: "Hold to help", "Take". */
export const wordOf = (o: Offer): string => o.text.split(/\.| the | food | without | over | alone| all | where | it out| loose/)[0];
