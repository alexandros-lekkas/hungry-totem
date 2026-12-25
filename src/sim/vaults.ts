/**
 * Parts behind a lock that wants thinking (docs/hill-climb/escape.md). A cage holds the part, in plain sight. Three stone drums
 * beside it show a sign each; the right ones are painted somewhere in the same house, under something. In the other kind of house
 * a projector in the back room shows three places, one after the other, as long as somebody cranks it, and they are pushed on a map
 * in the front room: one sees, the other acts.
 *
 * `world.vaults` is everything anybody may know, sent as text whenever something in it changes: times instead of movement.
 * Whoever does something here is seen doing it. Nothing here asks for a role, and nothing says who it was.
 */
import { JAM, LOCK, ON_GROUND, PART_KINDS, type Game, type Item, type Player, type World } from './game';
import { BLOCKED, EDGE, GRID, LOCKS, dist, lockOf, makeRng, type Solid, type Vec2 } from './island';
import { angleBetween, type Mover } from './move';
import { BOARD, BOARDS, CAGE, COVERS, DRUMS, GATE, PLACES_ON_MAP, PROJECTOR, SHELF, plateX, boxIn, fromHouse, inCage, inHouse, toHouse, type Lock, type LockKind } from './vaulthouse';

export interface Vault {
  /** The part in the cage. */
  item: number;
  open: boolean;
  /** When the gate last began to move. */
  since: number;
  /** Bent open for good. */
  broken: boolean;
  /** The sign each drum shows, and when it was last turned. */
  drums: number[];
  turned: number[];
  answer: number[];
  /** The painting, which somebody may have changed, and when they did. */
  paint: number[];
  wet: number;
  /** Which cover it is under, and when each was pulled away. 0: still there. */
  under: number;
  /** Cloth and picture have changed places. */
  swap: boolean;
  off: number[];
  /** They have tried for long enough: a drum that is right says so. */
  helps: boolean;
  /** How far the gate is bent, 0 to 8, a little more with every blow that counts, and when it was last hit. */
  bent: number;
  hit: number;
  /** Blows the boards of the way out still take. */
  boards: number;
  /** Slides only: how many places are found, until when the lamp burns, until when the crank slips after a wrong place, and the last plate pushed. */
  got?: number;
  lit?: number;
  dead?: number;
  push?: [place: number, at: number];
}

export const SIGNS = 6;
/** It takes this long until the gate begins to rise after the last drum, and until somebody fits under it. */
export const SETTLE = 0.45;
export const RISE = 1.1;
export const DROP = 0.3;
/** Trying for this long, and the lock begins to help. Only then does it give way to blows. */
export const HELP = 40;
/** Seconds of steady hitting that open a gate. More people are hardly quicker. */
export const FORCE = 75;
const CROWD = 1.25;
/** Blows of the killer that take a gate down. */
export const SMASH = 5;
export const PLANKS = 4;
/** Holding E this long paints over a sign, or wipes that off again. */
export const SMEAR = 2;
/** Paint stays on hands this long. */
export const STAIN = 45;

/**
 * So long the lamp of the projector goes on by itself once it is wound all the way: enough for one person to run round the house and
 * push. Each second at the crank adds WIND_UP to it, so two people, one cranking and one pushing, never wait for it. A wrong place
 * puts it out, and for so long the crank slips.
 */
export const WOUND = 16;
export const WIND_UP = 2.4;
export const DEAD = 2;
/** The slides give themselves away later than the drums: by then one person alone could have run round three times. */
const HELP_SLIDES = 75;
/** The plates stand out of the board while the lamp burns. In the dark they are sunk, and there is nothing to push. */
export const out = (v: Vault, now: number) => v.open || v.helps || now < v.lit!;
/** Found already: it stays in, and pushing it again does nothing. */
export const found = (v: Vault, place: number) => v.answer.slice(0, v.got).includes(place);

export const shut = (v: Vault) => !v.open && !v.broken;
/** Blows get nowhere yet. Then the gate stands still, and what does open it answers instead. */
export const inVain = (v: Vault) => shut(v) && !v.helps && !v.bent;
export const fits = (v: Vault, k: number) => v.drums[k] === v.answer[k];

/** Any sign but these. */
function other(not: (number | undefined)[], dice: () => number): number {
  const free = Array.from({ length: SIGNS }, (_, i) => i).filter((i) => !not.includes(i));
  return free[Math.floor(dice() * free.length)];
}

/** `part`: which of PART_KINDS lies behind it. */
type Plan = Pick<Vault, 'under' | 'swap' | 'answer' | 'drums'> & { part: number };
function draw(dice: () => number, kind?: LockKind): Plan {
  const plan = riddle(dice, kind);
  return { ...plan, part: Math.floor(dice() * PART_KINDS.length) };
}
function riddle(dice: () => number, kind: LockKind = 'wheels'): Omit<Plan, 'part'> {
  const answer: number[] = [];
  if (kind === 'slides') {
    while (answer.length < 3) {
      const free = Array.from({ length: PLACES_ON_MAP }, (_, i) => i).filter((i) => !answer.includes(i));
      answer.push(free[Math.floor(dice() * free.length)]);
    }
    return { under: -1, swap: false, answer, drums: [] };
  }
  // Never the same sign twice side by side: that looks like a mistake.
  for (const _ of DRUMS) answer.push(other(answer.slice(-1), dice));
  // No drum is right by luck.
  const drums = answer.map((a) => (a + 1 + Math.floor(dice() * (SIGNS - 1))) % SIGNS);
  return { under: Math.floor(dice() * COVERS.length), swap: dice() < 0.5, answer, drums };
}
const luckOf = (map: number) => makeRng(map + 60013);
/** What the lock of an island will be like, so that the host can choose one that differs from the last (nights.ts). */
export const planOf = (map: number): Plan => draw(luckOf(map), lockOf(map));
/** What hangs or lies there. */
export const coverOf = (v: Pick<Vault, 'swap'>, k: number): 'cloth' | 'picture' | 'mat' => (k === 2 ? 'mat' : (k === 0) !== !!v.swap ? 'cloth' : 'picture');

export function firstVaults(items: Item[], map: number): Vault[] {
  const dice = luckOf(map);
  return LOCKS.map(({ kind }) => {
    const { answer, drums, under, swap, part } = draw(dice, kind);
    const item = items.find((i) => i.kind === PART_KINDS[part])!;
    // The lock is its trouble. Of the other two one has its own, as chain and log are on every island: never both, and never none.
    for (const i of items) i.stuck = i !== item && i.kind === (PART_KINDS[part] === 'propeller' ? 'fuel can' : 'propeller') ? (i.kind === 'propeller' ? JAM : LOCK) : 0;
    const slides = kind === 'slides';
    return {
      item: item.id, open: false, since: -9, broken: false, drums, turned: drums.map(() => -9), answer, paint: slides ? [] : [...answer], wet: -99,
      under, swap, off: slides ? [] : COVERS.map(() => 0), helps: false, bent: 0, hit: -9, boards: PLANKS,
      ...(slides && { got: 0, lit: 0, dead: 0, push: [0, -9] as [number, number] }),
    };
  });
}
/** Where the part in the cage lies. */
export const shelfOf = (l: Lock): Vec2 & { y: number } => ({ ...fromHouse(l.cage, SHELF.x, SHELF.z), y: l.y + SHELF.h });

/** Somebody at a keyboard who wants that part and can still get it. */
export const isPerson = (p: Player): boolean => !p.bot && p.role !== 'killer' && (p.status === 'up' || p.status === 'down');
/** So long a person has to think before a computer friend lends a hand, then until the next one, and when friends stop waiting for somebody to come. */
const ALONE = 60;
const AGAIN = 25;
export const LATE = 270;

type Seen = Pick<World, 'vaults' | 'time'>;
/** Gates and boards, as long as they are in the way. */
export function vaultSolids({ vaults, time }: Seen): Solid[] {
  const list: Solid[] = [];
  vaults?.forEach((v, i) => {
    const l = LOCKS[i];
    if (!l) return;
    if (!v.broken && (v.open ? time < v.since + 0.75 : time > v.since + DROP * 0.7)) list.push(boxIn(l.cage, GATE.x, 0, GATE.z, GATE.w, GATE.h, 0.16));
    if (v.boards > 0) list.push(boxIn(l.cage, BOARDS.x, 0, BOARDS.z, 0.2, BOARDS.h, BOARDS.w));
  });
  return list;
}

/** A closed gate between two things: no hand gets through. Bars that never move are solid anyway. */
export const barred = (world: Seen, a: Vec2, b: Vec2): boolean => !!world.vaults?.some((v, i) => {
  const l = LOCKS[i];
  if (!l || !shut(v)) return false;
  const [p, q] = [inCage(l, a), inCage(l, b)];
  // Beside the broken boards the gate is not between them.
  return p !== q && !(v.boards <= 0 && toHouse(l.cage, p ? b : a).x > CAGE.right - 0.3);
});

/** What somebody at a lock would do with E, and to what. */
export type Touch = { do: 'turn'; vault: number; drum: number } | { do: 'pull'; vault: number; cover: number } | { do: 'smear'; vault: number }
  | { do: 'push'; vault: number; place: number } | { do: 'wind'; vault: number };
const ahead = (p: Mover, o: Vec2) => Math.abs(angleBetween(p.aim, Math.atan2(o.x - p.x, o.z - p.z)));

export const drumAt = (l: Lock, k: number) => ({ ...fromHouse(l.works, DRUMS[k].x, DRUMS[k].z), y: l.y + 1.25 });
export const plateAt = (l: Lock, k: number) => ({ ...fromHouse(l.works, plateX(k), BOARD.z), y: l.y + BOARD.y });
export const projectorAt = (l: Lock) => ({ ...fromHouse(l.lamp, PROJECTOR.x, PROJECTOR.z), y: l.y + PROJECTOR.y });
export const coverAt = (l: Lock, k: number) => ({ ...fromHouse(l.covers[k], COVERS[k].x, COVERS[k].z), y: l.y + COVERS[k].y });
export const gateAt = (l: Lock) => ({ ...fromHouse(l.cage, GATE.x, GATE.z), y: l.y + 1.2 });
export const boardsAt = (l: Lock) => ({ ...fromHouse(l.cage, BOARDS.x, BOARDS.z), y: l.y + 1.2 });

export function touchFor(world: Seen, p: Player): Touch | undefined {
  if (p.role === 'killer' || !world.vaults) return undefined;
  for (const [i, v] of world.vaults.entries()) {
    const l = LOCKS[i];
    if (!l || dist(l, p) > l.r || Math.abs(p.y - l.y) > 1.2 || inCage(l, p) || !inHouse(l, p)) continue;
    if (l.kind === 'slides') {
      const lamp = projectorAt(l);
      if (dist(p, lamp) < 1.9 && ahead(p, lamp) < 0.9) return { do: 'wind', vault: i };
      if (v.broken || !out(v, world.time) || (v.open && world.time < v.since + 1.6) || toHouse(l.works, p).z < BOARD.z) continue;
      let [best, place] = [0.6, -1];
      for (let k = 0; k < PLACES_ON_MAP; k++) {
        const off = ahead(p, plateAt(l, k));
        if (off < best) [best, place] = [off, k];
      }
      // Two friends who push the same one: the second hand finds it in, and not the one beside it.
      if (place >= 0 && !found(v, place) && dist(p, plateAt(l, place)) < 1.95) return { do: 'push', vault: i, place };
      continue;
    }
    // Nobody shuts it by one press too many.
    if (!v.broken && !(v.open && world.time < v.since + 1.6)) {
      let [best, drum] = [0.75, -1];
      DRUMS.forEach((_, k) => {
        const at = drumAt(l, k);
        const off = ahead(p, at);
        if (off < best) [best, drum] = [off, k];
      });
      // The one looked at or none: never a nearer one beside it.
      if (drum >= 0 && dist(p, drumAt(l, drum)) < 1.95) return { do: 'turn', vault: i, drum };
    }
    for (let k = 0; k < COVERS.length; k++) {
      const at = coverAt(l, k);
      const flat = COVERS[k].is === 'mat';
      if (dist(p, at) > (flat ? 1.9 : 1.85) || (ahead(p, at) > 0.8 && dist(p, at) > 0.7)) continue;
      if (!v.off[k]) return { do: 'pull', vault: i, cover: k };
      // Not to somebody who reads them: only right up against it, and not at once.
      if (k === v.under && shut(v) && dist(p, at) < (flat ? 0.7 : 0.95) && world.time > v.off[k] + 6 && world.time > v.wet + 4) return { do: 'smear', vault: i };
    }
  }
  return undefined;
}

/** The middle of what one works at: drums or map. */
export const worksAt = (l: Lock) => (l.kind === 'slides' ? { ...fromHouse(l.works, BOARD.x, BOARD.z), y: l.y + BOARD.y } : drumAt(l, 1));

/** Does somebody stand before the drums or the map, lit or dark? `far` a little more for whoever already does. */
export const atWorks = (p: Player, far = 2.1): boolean => p.role !== 'killer' && LOCKS.some((l) => dist(l, p) < l.r && Math.abs(p.y - l.y) < 1.2 && !inCage(l, p) && inHouse(l, p)
  && toHouse(l.works, p).z > BOARD.z && dist(p, worksAt(l)) < far && ahead(p, worksAt(l)) < 1.2);

/** What a blow would land on. */
export function blowAt(world: Seen & Pick<World, 'players'>, p: Player, far = 1.75): { vault: number; on: 'gate' | 'boards' | 'drums' } | undefined {
  if (!world.vaults) return undefined;
  for (const [i, v] of world.vaults.entries()) {
    const l = LOCKS[i];
    if (!l || dist(l, p) > l.r || Math.abs(p.y - l.y) > 1.2) continue;
    if (v.boards > 0 && inCage(l, p) && dist(p, boardsAt(l)) < far && ahead(p, boardsAt(l)) < 0.9) return { vault: i, on: 'boards' };
    // The killer has no use for an open cage with nobody in it: it would only save them the work.
    if (shut(v) && (p.role !== 'killer' || world.players.some((q) => q !== p && q.status !== 'ghost' && inCage(l, q))) && dist(p, gateAt(l)) < far && ahead(p, gateAt(l)) < 0.9) return { vault: i, on: 'gate' };
    if (p.role === 'killer' && !v.broken && !inCage(l, p) && inHouse(l, p) && dist(p, worksAt(l)) < far && ahead(p, worksAt(l)) < 0.8) return { vault: i, on: 'drums' };
  }
  return undefined;
}

/** The host's side. `save.ts` keeps its fields, so they must stay plain. */
export class Vaults {
  /** For each lock: how long it has been tried, whether anybody has begun, how long it has been hit, the last blow and whose, the killer's blows, the last call. */
  private tried: number[] = [];
  private begun: number[] = [];
  private work: number[] = [];
  private last: number[] = [];
  private by: number[] = [];
  private smashed: number[] = [];
  private called: number[] = [];

  /** For each lock: how far it has got, for how long a person has stood there without getting on, when one was last there, whether friends have helped. */
  private far: number[] = [];
  private stuck: number[] = [];
  private seen: number[] = [];
  private helped: boolean[] = [];

  constructor(private readonly game: Game, private readonly dice: () => number) {}

  /** The puzzle belongs to people. Computer friends touch it only when nobody is left to do it, somebody is stuck, or nobody has come. */
  mayHelp(i: number): boolean {
    const { world } = this;
    if (!world.players.some(isPerson)) return true;
    if ((this.stuck[i] ?? 0) > (this.helped[i] ? AGAIN : ALONE)) return true;
    return world.time > LATE && world.time > (this.seen[i] ?? 0) + 40;
  }

  /** Who gets on, and who stands there and does not. */
  private watch(v: Vault, i: number, dt: number): void {
    const { world } = this;
    const l = LOCKS[i];
    const now = v.off.filter(Boolean).length + v.drums.filter((_, k) => fits(v, k)).length + (v.got ?? 0) + (v.lit ? 1 : 0);
    if (now > (this.far[i] ?? 0)) {
      this.far[i] = now;
      this.helped[i] ||= (this.stuck[i] ?? 0) > ALONE;
      this.stuck[i] = 0;
    }
    if (!world.players.some((p) => isPerson(p) && p.status === 'up' && inHouse(l, p) && dist(p, l) < l.r)) return;
    this.seen[i] = world.time;
    this.stuck[i] = (this.stuck[i] ?? 0) + dt;
  }

  private get world() {
    return this.game.world;
  }

  step(dt: number): void {
    const { world } = this;
    for (const p of world.players) p.paint = Math.max(0, (p.paint ?? 0) - dt);
    world.vaults?.forEach((v, i) => {
      if (shut(v) && LOCKS[i]) this.watch(v, i, dt);
      const l = LOCKS[i];
      // The plates give no answer in the dark, so standing before them is trying as well.
      if (l?.kind === 'slides' && !this.begun[i] && world.players.some((p) => isPerson(p) && p.status === 'up' && dist(p, l) < l.r && atWorks(p))) this.begun[i] = 1;
      if (!shut(v) || v.helps || !this.begun[i]) return;
      if (world.players.some((p) => p.role !== 'killer' && p.status === 'up' && dist(p, l) < l.r && inHouse(l, p))) this.tried[i] = (this.tried[i] ?? 0) + dt;
      if (this.tried[i] > (l.kind === 'slides' ? HELP_SLIDES : HELP)) v.helps = true;
    });
  }

  /** E pressed. True when it did something. */
  tap(p: Player): boolean {
    const { world } = this;
    const t = touchFor(world, p);
    // Whoever cranks holds it down (hold).
    if (!t || t.do === 'smear') return false;
    if (t.do === 'wind') return true;
    const v = world.vaults![t.vault];
    const l = LOCKS[t.vault];
    this.begun[t.vault] = 1;
    if (t.do === 'pull') {
      v.off[t.cover] = world.time;
      this.game.sound('tug', coverAt(l, t.cover));
      return true;
    }
    if (t.do === 'push') {
      this.push(v, l, t.place);
      return true;
    }
    // A drum turns once at a time.
    if (world.time < v.turned[t.drum] + 0.16) return true;
    this.turn(v, l, t.drum, 1);
    return true;
  }

  private push(v: Vault, l: Lock, place: number): void {
    const { world } = this;
    const at = plateAt(l, place);
    if (world.time < v.push![1] + 0.3) return;
    v.push = [place, world.time];
    const right = !v.open && place === v.answer[v.got!];
    // The next picture drops into its place, and burns no longer than somebody has wound.
    if (v.open) v.lit = world.time + WOUND;
    if (v.open) {
      // The last picture is asked for once more.
      v.got = v.answer.length - 1;
      this.close(v, l);
    } else if (!right) {
      v.dead = world.time + DEAD;
      v.lit = 0;
      this.game.sound('clang', at);
    } else {
      v.got!++;
      this.game.sound('latch', at);
      this.game.sound('newslide', projectorAt(l));
      if (v.got! >= v.answer.length) this.lift(v, l);
    }
  }

  private lift(v: Vault, l: Lock): void {
    v.open = true;
    v.since = this.world.time + SETTLE;
    this.game.progress();
    this.game.sound('gate', gateAt(l));
  }

  private turn(v: Vault, l: Lock, k: number, by: number): void {
    const { world } = this;
    v.drums[k] = (v.drums[k] + by) % SIGNS;
    v.turned[k] = world.time;
    this.game.sound(v.helps && fits(v, k) ? 'latch' : 'drum', drumAt(l, k));
    if (v.open) this.close(v, l);
    else if (v.drums.every((_, n) => fits(v, n))) this.lift(v, l);
  }

  private close(v: Vault, l: Lock): void {
    v.open = false;
    v.since = this.world.time;
    this.game.sound('gatefall', gateAt(l));
    // Whoever stands right under it is thrown clear, to the side they are on.
    for (const p of this.world.players) {
      const q = toHouse(l.cage, p);
      if (p.status !== 'up' || Math.abs(q.x - GATE.x) > 0.9 || Math.abs(q.z - GATE.z) > 0.42 || dist(p, l) > l.r) continue;
      const to = fromHouse(l.cage, GATE.x, GATE.z + (q.z > GATE.z ? 1 : -1));
      this.game.topple(p, 0.6, (to.x - p.x) * 2.5, 2, (to.z - p.z) * 2.5);
    }
  }

  /** E held down on the painting, or on the crank. */
  hold(p: Player, before: number, dt: number): boolean {
    const { world } = this;
    const t = touchFor(world, p);
    if (t?.do === 'wind') {
      const v = world.vaults![t.vault];
      this.begun[t.vault] = 1;
      // Told once a second is enough: it burns on for longer than that.
      if (world.time > v.dead! && Math.floor(before - 0.35 + dt) > Math.floor(before - 0.35)) {
        if (v.lit! < world.time) this.game.sound('newslide', worksAt(LOCKS[t.vault]));
        v.lit = Math.min(world.time + WOUND, Math.max(v.lit!, world.time + 1) + 1 + WIND_UP);
        this.game.sound('drum', projectorAt(LOCKS[t.vault]));
      }
      return true;
    }
    if (t?.do !== 'smear') return false;
    if (before < SMEAR && before + dt >= SMEAR) {
      const v = world.vaults![t.vault];
      if (v.paint.some((s, k) => s !== v.answer[k])) v.paint = [...v.answer];
      else {
        const k = Math.floor(this.dice() * v.paint.length);
        v.paint = v.paint.map((s, n) => (n === k ? other([s, v.answer[k], v.paint[k - 1], v.paint[k + 1]], this.dice) : s));
      }
      v.wet = world.time;
      p.paint = STAIN;
      this.game.sound('smear', p);
    }
    return true;
  }

  private free(i: number): void {
    const v = this.world.vaults![i];
    v.open = v.broken = true;
    v.since = this.world.time;
    this.game.progress();
    this.game.sound('wreck', gateAt(LOCKS[i]));
  }

  /** A fist. True when it hit something of a lock. */
  punch(p: Player): boolean {
    const { world } = this;
    const b = blowAt(world, p);
    if (!b) return false;
    const v = world.vaults![b.vault];
    const l = LOCKS[b.vault];
    if (b.on === 'boards') {
      this.plank(v, l);
      return true;
    }
    v.hit = world.time;
    // Hitting it is trying as well: whoever never finds the drums gets in too, late and loud.
    this.begun[b.vault] = 1;
    this.game.sound('bars', gateAt(l));
    const pause = world.time - (this.last[b.vault] ?? -9);
    const both = pause < 1 && this.by[b.vault] !== p.id ? CROWD : 1;
    this.last[b.vault] = world.time;
    this.by[b.vault] = p.id;
    // Before anybody has thought about it, it only rings.
    if (!v.helps) return true;
    this.work[b.vault] = (this.work[b.vault] ?? 0) + Math.min(pause, 0.5) * both;
    v.bent = Math.max(v.bent, Math.min(8, Math.round((this.work[b.vault] / FORCE) * 800) / 100));
    if (world.time - (this.called[b.vault] ?? -99) > 11) {
      // This is heard all over the island by one.
      this.called[b.vault] = world.time;
      this.game.reveal(gateAt(l));
    }
    if (this.work[b.vault] >= FORCE) this.free(b.vault);
    return true;
  }

  private plank(v: Vault, l: Lock): void {
    v.boards--;
    this.game.sound(v.boards > 0 ? 'crack' : 'wreck', boardsAt(l));
    if (v.boards <= 0) this.clear(l);
  }

  /** Computer players may walk where the boards were. */
  private clear(l: Lock): void {
    for (let out = -0.9; out <= 1.6; out += 0.4) {
      const q = fromHouse(l.cage, BOARDS.x + out, BOARDS.z);
      BLOCKED[Math.round(q.z + EDGE) * GRID + Math.round(q.x + EDGE)] = 0;
    }
  }

  /** Powder that goes off near by (powder.ts). */
  blast(at: Vec2, far: number): void {
    this.world.vaults?.forEach((v, i) => {
      const l = LOCKS[i];
      if (v.boards > 0 && dist(boardsAt(l), at) < far) {
        v.boards = 1;
        this.plank(v, l);
      }
      if (shut(v) && dist(gateAt(l), at) < far) this.free(i);
    });
  }

  /** The killer's hammer. */
  smash(p: Player): boolean {
    const { world } = this;
    const b = blowAt(world, p, 2.5);
    if (!b) return false;
    const v = world.vaults![b.vault];
    const l = LOCKS[b.vault];
    v.hit = world.time;
    if (b.on === 'boards') {
      v.boards = 1;
      this.plank(v, l);
    } else if (b.on === 'gate') {
      this.smashed[b.vault] = (this.smashed[b.vault] ?? 0) + 1;
      v.bent = Math.max(v.bent, Math.min(8, this.smashed[b.vault] * 2));
      this.game.sound('bars', gateAt(l));
      if (this.smashed[b.vault] >= SMASH) this.free(b.vault);
    } else {
      const open = v.open;
      v.open = false;
      v.drums.forEach((_, k) => {
        v.drums[k] = (v.answer[k] + 1 + Math.floor(this.dice() * (SIGNS - 1))) % SIGNS;
        v.turned[k] = world.time;
      });
      if (v.got !== undefined) v.got = 0;
      this.game.sound('bars', worksAt(l));
      v.open = open;
      if (open) this.close(v, l);
    }
    return true;
  }
}

/** Nothing else is ever put down in a cage. */
export const caged = (p: Vec2): boolean => LOCKS.some((l) => dist(l, p) < l.r && inCage(l, p));
/** The lock that keeps this thing, while it does. */
export const vaultOf = (world: World, item: Item): number => {
  if (item.holder !== ON_GROUND || !world.vaults) return -1;
  return world.vaults.findIndex((v, i) => LOCKS[i] && shut(v) && inCage(LOCKS[i], item));
};
