/**
 * Parts behind a lock that wants thinking (docs/hill-climb/escape.md). A cage holds the part, in plain sight. Three stone drums
 * beside it show a sign each; the right ones are painted somewhere in the same house, under something.
 *
 * `world.vaults` is everything anybody may know, sent as text whenever something in it changes: times instead of movement.
 * Whoever does something here is seen doing it. Nothing here asks for a role, and nothing says who it was.
 */
import { ON_GROUND, type Game, type Item, type Player, type World } from './game';
import { BLOCKED, EDGE, GRID, LOCKS, dist, makeRng, type Solid, type Vec2 } from './island';
import { angleBetween, type Mover } from './move';
import { BOARDS, CAGE, COVERS, DRUMS, GATE, SHELF, boxIn, fromHouse, inCage, inHouse, toHouse, type Lock } from './vaulthouse';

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
  /** How far the gate is bent, 0 to 8, and when it was last hit. */
  bent: number;
  hit: number;
  /** Blows the boards of the way out still take. */
  boards: number;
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

export const shut = (v: Vault) => !v.open && !v.broken;
export const fits = (v: Vault, k: number) => v.drums[k] === v.answer[k];

/** Any sign but these. */
function other(not: (number | undefined)[], dice: () => number): number {
  const free = Array.from({ length: SIGNS }, (_, i) => i).filter((i) => !not.includes(i));
  return free[Math.floor(dice() * free.length)];
}

type Plan = Pick<Vault, 'under' | 'swap' | 'answer' | 'drums'>;
function draw(dice: () => number): Plan {
  const answer: number[] = [];
  // Never the same sign twice side by side: that looks like a mistake.
  for (const _ of DRUMS) answer.push(other(answer.slice(-1), dice));
  // No drum is right by luck.
  const drums = answer.map((a) => (a + 1 + Math.floor(dice() * (SIGNS - 1))) % SIGNS);
  return { under: Math.floor(dice() * COVERS.length), swap: dice() < 0.5, answer, drums };
}
const luckOf = (map: number) => makeRng(map + 60013);
/** What the lock of an island will be like, so that the host can choose one that differs from the last (nights.ts). */
export const planOf = (map: number): Plan => draw(luckOf(map));
/** What hangs or lies there. */
export const coverOf = (v: Pick<Vault, 'swap'>, k: number): 'cloth' | 'picture' | 'mat' => (k === 2 ? 'mat' : (k === 0) !== !!v.swap ? 'cloth' : 'picture');

export function firstVaults(items: Item[], map: number): Vault[] {
  const dice = luckOf(map);
  return LOCKS.map(() => {
    const item = items.find((i) => i.kind === 'fuel can')!;
    const { answer, drums, under, swap } = draw(dice);
    return {
      item: item.id, open: false, since: -9, broken: false, drums, turned: [-9, -9, -9], answer, paint: [...answer], wet: -99,
      under, swap, off: COVERS.map(() => 0), helps: false, bent: 0, hit: -9, boards: PLANKS,
    };
  });
}
/** Where the part in the cage lies. */
export const shelfOf = (l: Lock): Vec2 & { y: number } => ({ ...fromHouse(l, SHELF.x, SHELF.z), y: l.y + SHELF.h });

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
    if (!v.broken && (v.open ? time < v.since + 0.75 : time > v.since + DROP * 0.7)) list.push(boxIn(l, GATE.x, 0, GATE.z, GATE.w, GATE.h, 0.16));
    if (v.boards > 0) list.push(boxIn(l, BOARDS.x, 0, BOARDS.z, 0.2, BOARDS.h, BOARDS.w));
  });
  return list;
}

/** A closed gate between two things: no hand gets through. Bars that never move are solid anyway. */
export const barred = (world: Seen, a: Vec2, b: Vec2): boolean => !!world.vaults?.some((v, i) => {
  const l = LOCKS[i];
  if (!l || !shut(v)) return false;
  const [p, q] = [inCage(l, a), inCage(l, b)];
  // Beside the broken boards the gate is not between them.
  return p !== q && !(v.boards <= 0 && toHouse(l, p ? b : a).x > CAGE.right - 0.3);
});

/** What somebody at a lock would do with E, and to what. */
export type Touch = { do: 'turn'; vault: number; drum: number } | { do: 'pull'; vault: number; cover: number } | { do: 'smear'; vault: number };
const ahead = (p: Mover, o: Vec2) => Math.abs(angleBetween(p.aim, Math.atan2(o.x - p.x, o.z - p.z)));

export const drumAt = (l: Lock, k: number) => ({ ...fromHouse(l, DRUMS[k].x, DRUMS[k].z), y: l.y + 1.25 });
export const coverAt = (l: Lock, k: number) => ({ ...fromHouse(l, COVERS[k].x, COVERS[k].z), y: l.y + COVERS[k].y });
export const gateAt = (l: Lock) => ({ ...fromHouse(l, GATE.x, GATE.z), y: l.y + 1.2 });
export const boardsAt = (l: Lock) => ({ ...fromHouse(l, BOARDS.x, BOARDS.z), y: l.y + 1.2 });

export function touchFor(world: Seen, p: Player): Touch | undefined {
  if (p.role === 'killer' || !world.vaults) return undefined;
  for (const [i, v] of world.vaults.entries()) {
    const l = LOCKS[i];
    if (!l || dist(l, p) > 9 || Math.abs(p.y - l.y) > 1.2 || inCage(l, p) || !inHouse(l, p)) continue;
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

/** What a blow would land on. */
export function blowAt(world: Seen, p: Player, far = 1.75): { vault: number; on: 'gate' | 'boards' | 'drums' } | undefined {
  if (!world.vaults) return undefined;
  for (const [i, v] of world.vaults.entries()) {
    const l = LOCKS[i];
    if (!l || dist(l, p) > 9 || Math.abs(p.y - l.y) > 1.2) continue;
    if (v.boards > 0 && inCage(l, p) && dist(p, boardsAt(l)) < far && ahead(p, boardsAt(l)) < 0.9) return { vault: i, on: 'boards' };
    if (shut(v) && dist(p, gateAt(l)) < far && ahead(p, gateAt(l)) < 0.9) return { vault: i, on: 'gate' };
    if (p.role === 'killer' && !v.broken && !inCage(l, p) && inHouse(l, p) && dist(p, drumAt(l, 1)) < far && ahead(p, drumAt(l, 1)) < 0.8) return { vault: i, on: 'drums' };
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
    const now = v.off.filter(Boolean).length + v.drums.filter((_, k) => fits(v, k)).length;
    if (now > (this.far[i] ?? 0)) {
      this.far[i] = now;
      this.helped[i] ||= (this.stuck[i] ?? 0) > ALONE;
      this.stuck[i] = 0;
    }
    if (!world.players.some((p) => isPerson(p) && p.status === 'up' && inHouse(l, p) && dist(p, l) < 9)) return;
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
      if (!shut(v) || v.helps || !this.begun[i]) return;
      const l = LOCKS[i];
      if (world.players.some((p) => p.role !== 'killer' && p.status === 'up' && dist(p, l) < 9 && inHouse(l, p))) this.tried[i] = (this.tried[i] ?? 0) + dt;
      if (this.tried[i] > HELP) v.helps = true;
    });
  }

  /** E pressed. True when it did something. */
  tap(p: Player): boolean {
    const { world } = this;
    const t = touchFor(world, p);
    if (!t || t.do === 'smear') return false;
    const v = world.vaults![t.vault];
    const l = LOCKS[t.vault];
    this.begun[t.vault] = 1;
    if (t.do === 'pull') {
      v.off[t.cover] = world.time;
      this.game.sound('tug', coverAt(l, t.cover));
      return true;
    }
    // A drum turns once at a time.
    if (world.time < v.turned[t.drum] + 0.16) return true;
    this.turn(v, l, t.drum, 1);
    return true;
  }

  private turn(v: Vault, l: Lock, k: number, by: number): void {
    const { world } = this;
    v.drums[k] = (v.drums[k] + by) % SIGNS;
    v.turned[k] = world.time;
    this.game.sound(v.helps && fits(v, k) ? 'latch' : 'drum', drumAt(l, k));
    if (v.open) this.close(v, l);
    else if (v.drums.every((_, n) => fits(v, n))) {
      v.open = true;
      v.since = world.time + SETTLE;
      this.game.progress();
      this.game.sound('gate', gateAt(l));
    }
  }

  private close(v: Vault, l: Lock): void {
    v.open = false;
    v.since = this.world.time;
    this.game.sound('gatefall', gateAt(l));
    // Whoever stands right under it is thrown clear, to the side they are on.
    for (const p of this.world.players) {
      const q = toHouse(l, p);
      if (p.status !== 'up' || Math.abs(q.x - GATE.x) > 0.9 || Math.abs(q.z - GATE.z) > 0.42 || dist(p, l) > 9) continue;
      const to = fromHouse(l, GATE.x, GATE.z + (q.z > GATE.z ? 1 : -1));
      this.game.topple(p, 0.6, (to.x - p.x) * 2.5, 2, (to.z - p.z) * 2.5);
    }
  }

  /** E held down on the painting. */
  hold(p: Player, before: number, dt: number): boolean {
    const { world } = this;
    const t = touchFor(world, p);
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
    this.game.sound('bars', gateAt(l));
    const pause = world.time - (this.last[b.vault] ?? -9);
    const both = pause < 1 && this.by[b.vault] !== p.id ? CROWD : 1;
    this.last[b.vault] = world.time;
    this.by[b.vault] = p.id;
    // Before anybody has thought about it, it only rings.
    if (!v.helps) return true;
    this.work[b.vault] = (this.work[b.vault] ?? 0) + Math.min(pause, 0.5) * both;
    v.bent = Math.min(8, Math.floor((this.work[b.vault] / FORCE) * 9));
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
      const q = fromHouse(l, BOARDS.x + out, BOARDS.z);
      BLOCKED[Math.round(q.z + EDGE) * GRID + Math.round(q.x + EDGE)] = 0;
    }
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
      DRUMS.forEach((_, k) => {
        v.drums[k] = (v.answer[k] + 1 + Math.floor(this.dice() * (SIGNS - 1))) % SIGNS;
        v.turned[k] = world.time;
      });
      this.game.sound('bars', drumAt(l, 1));
      v.open = open;
      if (open) this.close(v, l);
    }
    return true;
  }
}

/** Nothing else is ever put down in a cage. */
export const caged = (p: Vec2): boolean => LOCKS.some((l) => dist(l, p) < 9 && inCage(l, p));
/** The lock that keeps this thing, while it does. */
export const vaultOf = (world: World, item: Item): number => {
  if (item.holder !== ON_GROUND || !world.vaults) return -1;
  return world.vaults.findIndex((v, i) => LOCKS[i] && shut(v) && inCage(LOCKS[i], item));
};
