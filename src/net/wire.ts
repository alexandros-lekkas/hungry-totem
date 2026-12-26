/**
 * Turns the match into small messages and back.
 *
 * Every field of the match is listed in the tables below with how it travels. The compiler complains
 * when one is missing, so nothing new is forgotten, and nothing secret goes out by accident:
 *   a number   how finely it is rounded: 100 keeps two decimals. For things that change all the time.
 *   FLAG       true or false.
 *   a list     one of these words.
 *   TURN       which way it is turned.
 *   TEXT       anything else that rarely changes: words, lists, nested things.
 *   rough(...) only about how much.
 *   mine(...)  only the player it is about is told.
 *   SECRET     nobody is told.
 * After changing a table, raise the number in APP in lobby.ts.
 */
import { ON_GROUND, type GameEvent, type Input, type Item, type KillerLook, type Player, type Role, type World } from '../sim/game';
import { EMOTES } from '../sim/emotes';
import { NUMBERS, sizeFor } from '../sim/island';
import type { Mover } from '../sim/move';
import { UPRIGHT, type Prop, type Quat } from '../sim/props';
import { cleanShow } from '../sim/show';
import { cleanLook, plain } from '../safe';
import { honestNight } from './shapes';
import { DUEL_SIZE } from '../sim/duel';

const FLAG = 'flag';
const TURN = 'turn';
const TEXT = 'text';
const SECRET = 'secret';
/** Has its own table. */
const LIST = 'list';
type Plain = number | typeof FLAG | typeof TURN | readonly string[] | { below: number[]; say: number[] };
type Field = Plain | typeof TEXT | typeof SECRET | typeof LIST | { mine: Plain };
const mine = (as: Plain) => ({ mine: as });
/** Below the first number say the first word, and so on. The last word is for everything above. */
const rough = (below: number[], say: number[]) => ({ below, say });
type Table<T> = Record<keyof Required<T>, Field>;

const ROLES: readonly Role[] = ['survivor', 'traitor', 'killer'];

const WORLD: Table<World> = {
  map: TEXT, size: TEXT, killerLook: TEXT,
  phase: ['reveal', 'play', 'over'], time: 100, killerWait: 100, bloodMoon: FLAG, engine: 1000, sailing: 100,
  // Its face shows how it feels (`moodOf` in story.ts), and no more than that.
  belly: rough([18, 36, 62], [8, 27, 49, 80]), hunger: SECRET,
  players: LIST, items: LIST, props: LIST, nests: TEXT, lesson: TEXT, twist: TEXT, vaults: TEXT, sky: TEXT, horn: TEXT, cannon: TEXT, out: TEXT, show: TEXT, kegs: TEXT, nooses: TEXT, duel: TEXT, ran: 10,
};
const PLAYER: Table<Player> = {
  id: SECRET, // Their place in the list says it.
  name: TEXT, look: TEXT, bot: FLAG, role: ROLES, status: ['up', 'down', 'ghost', 'escaped'],
  x: 1000, y: 1000, z: 1000, vx: 1000, vy: 1000, vz: 1000, yaw: 1000, aim: 1000, speed: 100,
  stun: 1000, hiding: 1, carry: 1, grip: 1, heldBy: 1, grounded: FLAG, face: 100, pose: 1, poseTime: 100, ledge: 1000, limp: 100, q: TURN,
  mark: 1, deal: mine(1), dealTime: mine(10), grace: mine(10), paid: FLAG,
  hp: 1, food: 1, lantern: FLAG, safe: 10, shield: FLAG, aid: 100, respite: SECRET, windup: 100, hold: 100, swings: 1,
  stamina: mine(100), tired: mine(FLAG), rest: mine(100), coyote: mine(1000), buffer: mine(1000), jumpHeld: mine(FLAG), cooldown: mine(100), bleed: mine(10),
  trick: mine(100), snared: 100, caught: FLAG, load: 100, emote: 1, tilt: 100, fuse: 1, powder: 1, ram: 100, gadget: 1, using: 1, guise: 1, bored: mine(100), under: 100, here: FLAG, paint: 1, seat: 1,
};
const ITEM: Table<Item> = {
  id: SECRET, kind: TEXT, x: 100, y: 100, z: 100, q: TURN, holder: 1, hot: 1, lost: 1,
  thrower: SECRET, fake: SECRET, stuck: 10, loaded: FLAG, wet: FLAG,
};
const PROP: Table<Prop> = { kind: TEXT, x: 100, y: 100, z: 100, q: TURN };

/** Who hears about what happened. */
const EVENTS: Record<GameEvent['type'], (e: any, viewer: Player | undefined, over: boolean, duel: boolean) => boolean> = {
  tip: (e, viewer) => !!viewer && e.to === viewer.id,
  // In a duel whoever runs sees the same hint: it is about nobody else.
  ping: (e, viewer, _, duel) => (e.why !== 'reveal' && e.why !== 'cough') || viewer?.role === 'killer' || (duel && e.why === 'reveal'),
  sound: () => true,
  news: () => true,
  hook: () => true,
  shot: () => true,
  blast: () => true,
  end: (_e, _viewer, over) => over,
};

type Check = (v: unknown) => boolean;
const words: Check = (v) => typeof v === 'string' && v.length <= 1000;
/** No island and no number of anybody goes further than this. */
const near: Check = (v) => typeof v === 'number' && Math.abs(v) <= 2000;
const maybe = (is: Check): Check => (v) => v === undefined || is(v);
const all = (is: Check): Check => (v) => Array.isArray(v) && v.length <= 1000 && v.every(is);
const line = { x: near, y: near, z: near, tx: near, ty: near, tz: near, hit: near };
/** What each is made of. The page draws, plays and reads it, so one of another shape would stop the picture. */
const SHAPES: { [T in GameEvent['type']]: Record<Exclude<keyof Required<Extract<GameEvent, { type: T }>>, 'type'>, Check> } = {
  tip: { to: near, text: words, mood: maybe(near), by: maybe(words), about: maybe(words), place: maybe(words), aside: maybe((v) => typeof v === 'boolean') },
  ping: { x: near, z: near, why: words },
  sound: { name: words, x: near, z: near },
  news: { text: words },
  hook: line,
  shot: { ...line, by: near },
  blast: { x: near, y: near, z: near },
  end: { lines: all(words), last: words, acts: maybe(all((a) => !!a && typeof a === 'object')) },
};
const isEvent = (e: any): e is GameEvent => typeof e?.type === 'string' && Object.hasOwn(SHAPES, e.type)
  && Object.entries<Check>(SHAPES[e.type as GameEvent['type']]).every(([key, is]) => is(e[key]));
export const mayHear = (e: GameEvent, viewer: Player | undefined, world: World) => EVENTS[e.type]?.(e, viewer, world.phase === 'over', !!world.duel) ?? false;

export function visibleRole(p: Player, viewer: Player | undefined, over: boolean): Role {
  if (over || p === viewer || p.role === 'killer') return p.role;
  return 'survivor';
}

/** Both deeds done leave a brighter mark than any loyal person can get: it would be proof. Others see it as the one below. */
export const visibleMark = (mark: number) => (mark === 3 ? 2 : mark);

/** How long a fallen friend has left, in whole seconds: one decides by it whether to run. The killer is not told. */
export const visibleLeft = (p: Player, viewer: Player | undefined) => (viewer && viewer.role !== 'killer' && p.status === 'down' ? Math.ceil(p.bleed) : 0);

/** Blanks what nobody may see and blurs what is only shown roughly, for the host's own screen. */
export function hideSecrets(world: World): void {
  const row = world as Row;
  for (const [key, as] of Object.entries(WORLD)) {
    if (as === SECRET) row[key] = 0;
    else if (typeof as === 'object' && 'say' in as) row[key] = as.say[step(as.below, row[key])];
  }
}

// --- Things as whole numbers ------------------------------------------------------------------------

/** One moment of the match as whole numbers: the world, then a list each for players, items and props. */
export type Frame = number[][];
type Row = Record<string, any>;
interface Column { key: string; as: Plain; mine: boolean }

const columns = (table: Record<string, Field>): Column[] => Object.entries(table).flatMap(([key, as]): Column[] => {
  if (typeof as === 'object' && 'mine' in as) return [{ key, as: as.mine, mine: true }];
  return as === TEXT || as === SECRET || as === LIST ? [] : [{ key, as: as as Plain, mine: false }];
});
const texts = (table: Record<string, Field>) => Object.keys(table).filter((key) => table[key] === TEXT);
const COLUMNS = { world: columns(WORLD), players: columns(PLAYER), items: columns(ITEM), props: columns(PROP) };
const TEXTS = { world: texts(WORLD), players: texts(PLAYER), items: texts(ITEM), props: texts(PROP) };
const widthOf = (list: Column[]) => list.reduce((n, c) => n + (c.as === TURN ? 4 : 1), 0);
/** Where in a player's numbers the time left is. */
const LEFT = widthOf(COLUMNS.players.slice(0, COLUMNS.players.findIndex((c) => c.key === 'bleed')));
const WIDTH = { players: widthOf(COLUMNS.players), items: widthOf(COLUMNS.items), props: widthOf(COLUMNS.props) };

const step = (below: number[], v: number) => (below.findIndex((b) => v < b) + below.length + 1) % (below.length + 1);

/** Always a whole number that fits, even if the rules produce something odd. */
const whole = (v: number) => Math.round(Math.max(-2e9, Math.min(2e9, v || 0)));

function pack(out: number[], cols: Column[], row: Row, isMine = true): void {
  for (const { key, as, mine: own } of cols) {
    const v = own && !isMine ? undefined : row[key];
    if (as === TURN) for (let i = 0; i < 4; i++) out.push(whole((v ?? UPRIGHT)[i] * 1000));
    else if (as === FLAG) out.push(v ? 1 : 0);
    else if (typeof as === 'number') out.push(whole(v * as));
    else if ('say' in as) out.push(step(as.below, v));
    else out.push(Math.max(0, as.indexOf(v)));
  }
}

function unpack(from: number[], at: number, cols: Column[], row: Row): number {
  for (const { key, as } of cols) {
    if (as === TURN) row[key] = [from[at++] / 1000, from[at++] / 1000, from[at++] / 1000, from[at++] / 1000] satisfies Quat;
    else if (as === FLAG) row[key] = from[at++] !== 0;
    else if (typeof as === 'number') row[key] = from[at++] / as;
    else if ('say' in as) row[key] = as.say[from[at++]] ?? as.say[0];
    else row[key] = as[from[at++]] ?? as[0];
  }
  return at;
}

/** What everybody may know at this moment. The same for all, so it is worked out once for all of them. */
export function packCommon(world: World): Frame {
  const over = world.phase === 'over';
  const frame: Frame = [[], [], [], []];
  pack(frame[0], COLUMNS.world, world);
  for (const p of world.players) packPlayer(frame[1], p, visibleRole(p, undefined, over), false);
  for (const i of world.items) {
    // Things in someone's hands follow that person, so their place need not be sent.
    pack(frame[2], COLUMNS.items, { ...i, ...(i.holder !== ON_GROUND && { x: 0, y: 0, z: 0, q: UPRIGHT }), hot: i.hot > 0 ? 1 : 0, lost: i.lost > 0 ? 1 : 0 });
  }
  for (const o of world.props) pack(frame[3], COLUMNS.props, o);
  return frame;
}

function packPlayer(out: number[], p: Player, role: Role, isMine: boolean): void {
  // Which way a body lies matters only when it is limp or carried.
  pack(out, COLUMNS.players, { ...p, role, mark: isMine ? p.mark : visibleMark(p.mark), q: p.limp > 0 || p.heldBy >= 0 ? p.q : UPRIGHT }, isMine);
}

/** What one player may know at this moment: what everybody may, and all about themselves. Frames share lists, so never change one. */
export function packFrame(world: World, viewerId: number, common = packCommon(world)): Frame {
  const viewer = world.players[viewerId];
  if (!viewer) return common;
  const own: number[] = [];
  packPlayer(own, viewer, viewer.role, true);
  const players = common[1].slice();
  world.players.forEach((p, i) => (players[i * WIDTH.players + LEFT] = whole(visibleLeft(p, viewer) * 10)));
  for (let i = 0, at = viewerId * WIDTH.players; i < own.length; i++) players[at + i] = own[i];
  return [common[0], players, common[2], common[3]];
}

// --- Words and other things that rarely change --------------------------------------------------------

/** Sent when a match starts and again whenever something in it changes. */
export interface Info {
  world: Row;
  players: unknown[][];
  items: unknown[][];
  props: unknown[][];
}
const pick = (row: Row, keys: string[]) => keys.map((key) => row[key]);

export const packInfo = (world: World): Info => ({
  world: Object.fromEntries(TEXTS.world.map((key) => [key, (world as Row)[key]])),
  players: world.players.map((p) => TEXTS.players.map((key) => key === 'look' ? cleanLook(p.look) : (p as Row)[key])),
  items: world.items.map((i) => pick(i, TEXTS.items)),
  props: world.props.map((o) => pick(o, TEXTS.props)),
});

/** Every killer there is. The compiler asks for a new one here. */
const KILLERS: Record<KillerLook, true> = { fisherman: true, clown: true, hermit: true, junkman: true };
/** What things are called: words of our own, never markup. */
const isKind = (v: unknown) => typeof v === 'string' && /^[a-z][a-z -]{0,23}$/.test(v);

/** A host may send anything. Names are made plain as in the room, and with anything else that is no word of ours it all counts for nothing. */
export function cleanInfo(info: unknown): Info | undefined {
  const { world, players, items, props } = (info ?? {}) as Partial<Info>;
  if (!world || typeof world !== 'object' || typeof world.killerLook !== 'string' || !Object.hasOwn(KILLERS, world.killerLook)) return undefined;
  if (![players, items, props].every((list) => Array.isArray(list) && list.every(Array.isArray))) return undefined;
  const at = (kind: 'players' | 'items' | 'props', key: string) => TEXTS[kind].indexOf(key);
  if (!items!.every((i) => isKind(i[at('items', 'kind')])) || !props!.every((o) => isKind(o[at('props', 'kind')]))) return undefined;
  if (!honestNight(world, players!.length, items!.length, props!.length)) return undefined;
  const [name, look] = [at('players', 'name'), at('players', 'look')];
  return { world: world.show === undefined ? world : { ...world, show: cleanShow(world.show, players!.length) }, items: items!, props: props!, players: players!.map((p) => p.map((v, i) => (i === name ? plain(v, 14) || 'Tourist' : i === look ? cleanLook(v) : v))) };
}

export type Shared = Omit<World, 'hunger'>;

const sameRow = (a: number[], b: number[], at: number, wide: number) => {
  for (let i = at + wide - 1; i >= at; i--) if (a[i] !== b[i]) return false;
  return true;
};

/** An island is some 500 m across. Lines of sight are walked in steps, so a place a million metres off would stop the page. */
const MOST_FAR = 2000;
const MOST_FAST = 200;
const keepIn = (row: Row, keys: string[], most: number) => {
  for (const key of keys) if (Math.abs(row[key]) > most) row[key] = Math.sign(row[key]) * most;
};

/** Only islands there are: one a hundred times as large would stop the page that builds it. */
export const isIsland = (map: unknown, size: unknown): boolean => Number.isInteger(map) && (map as number) >= 0 && (map as number) < NUMBERS
  && (size === DUEL_SIZE || Array.from({ length: 12 }, (_, n) => sizeFor(n + 1)).includes(size as number));

/** What a host says about a match, before anything is built from it. No list is much longer than an honest one. */
export function fits(info: unknown): info is Info {
  const { world, players, items, props } = (info ?? {}) as Partial<Info>;
  const list = (v: unknown, most: number) => Array.isArray(v) && v.length <= most;
  return !!world && typeof world === 'object' && isIsland(world.map, world.size) && list(world.nests ?? [], 16) && list(world.vaults ?? [], 16)
    && ([[players, 16], [items, 250], [props, 400]] as const).every(([rows, most]) => list(rows, most) && (rows as unknown[]).every(Array.isArray));
}

/** One moment has as many players and things as were told of, no fewer: they point at each other by number. */
export const isWhole = (frame: Frame, info: Info): boolean => frame[0].length === COLUMNS.world.length
  && (['players', 'items', 'props'] as const).every((kind, i) => frame[i + 1].length === WIDTH[kind] * info[kind].length);

/**
 * One of each with all its fields. An object that is given dozens of fields one by one by name is kept as a list to search by the browser,
 * and every later use of it is slow. A copy of one that came from JSON is not.
 */
const blank = (kind: 'players' | 'items' | 'props', rest: Row): Row =>
  JSON.parse(JSON.stringify({ id: 0, ...rest, ...Object.fromEntries([...TEXTS[kind], ...COLUMNS[kind].map((c) => c.key)].map((key) => [key, 0])) }));
const BLANK = { players: blank('players', {}), items: blank('items', { thrower: -1 }), props: blank('props', {}) };

/** Puts a match back together from what was sent. Things that are as they were in `last` are the very same objects, so never change one. */
export function unpackFrame(frame: Frame, info: Info, last?: { frame: Frame; info: Info; world: Shared }): Shared {
  const list = (n: number, kind: 'players' | 'items' | 'props') => {
    const rows: Row[] = [];
    const old = last && last.info === info && kind !== 'players' ? { list: last.frame[n], rows: last.world[kind] as Row[] } : undefined;
    const wide = WIDTH[kind];
    for (let at = 0; at + WIDTH[kind] <= frame[n].length && rows.length < info[kind].length;) {
      const was = old?.rows[rows.length];
      if (was && sameRow(frame[n], old!.list, at, wide)) {
        rows.push(was);
        at += wide;
        continue;
      }
      const row: Row = { ...BLANK[kind], id: rows.length };
      TEXTS[kind].forEach((key, i) => (row[key] = info[kind][rows.length][i]));
      at = unpack(frame[n], at, COLUMNS[kind], row);
      keepIn(row, ['x', 'y', 'z'], MOST_FAR);
      if (kind === 'players') keepIn(row, ['vx', 'vy', 'vz', 'speed'], MOST_FAST);
      rows.push(row);
    }
    return rows as any[];
  };
  const world: Row = { ...info.world };
  unpack(frame[0], 0, COLUMNS.world, world);
  world.players = list(1, 'players');
  world.items = list(2, 'items');
  world.props = list(3, 'props');
  // Nobody carries what is not there. The tape asks for the world alone.
  for (const p of world.players) if (p.carry >= world.items.length) p.carry = -1;
  return world as Shared;
}

// --- Bytes ----------------------------------------------------------------------------------------------

const MOST = 20000;

export class Writer {
  private buffer = new Uint8Array(1024);
  private at = 0;

  byte(v: number): void {
    if (this.at === this.buffer.length) {
      const more = new Uint8Array(this.at * 2);
      more.set(this.buffer);
      this.buffer = more;
    }
    this.buffer[this.at++] = v;
  }

  /** A whole number from 0 up. Small ones take one byte. */
  uint(v: number): void {
    for (; v > 127; v = Math.floor(v / 128)) this.byte((v % 128) + 128);
    this.byte(v);
  }

  int(v: number): void {
    this.uint(v < 0 ? -v * 2 - 1 : v * 2);
  }

  text(s: string): void {
    const bytes = new TextEncoder().encode(s);
    this.uint(bytes.length);
    for (const b of bytes) this.byte(b);
  }

  done(): Uint8Array {
    return this.buffer.slice(0, this.at);
  }
}

/** Throws when the message ends early or a number is absurd. */
export class Reader {
  private at = 0;
  constructor(private bytes: Uint8Array) {}

  get left(): number {
    return this.bytes.length - this.at;
  }

  byte(): number {
    if (this.at >= this.bytes.length) throw new Error('short message');
    return this.bytes[this.at++];
  }

  uint(most = 2 ** 34): number {
    let v = 0;
    for (let scale = 1; ; scale *= 128) {
      const b = this.byte();
      v += (b & 127) * scale;
      // Empty bytes without end would make this NaN, which gets past every comparison and spreads from one player to all.
      if (!(v <= most) || scale > 2 ** 28) throw new Error('number too big');
      if (b < 128) return v;
    }
  }

  int(): number {
    const v = this.uint();
    return v % 2 ? -(v + 1) / 2 : v / 2;
  }

  text(): string {
    const n = this.uint(this.left);
    this.at += n;
    return new TextDecoder().decode(this.bytes.subarray(this.at - n, this.at));
  }
}

/** Writes how a list differs from an older one: how many are the same, how many are not, and by how much. */
function writeList(w: Writer, now: number[], old: number[]): void {
  w.uint(now.length);
  const diff = (i: number) => now[i] - (old[i] ?? 0);
  for (let i = 0; i < now.length;) {
    let same = i;
    while (same < now.length && diff(same) === 0) same++;
    w.uint(same - i);
    if (same === now.length) return;
    // One unchanged number costs less inside a run than ending the run.
    let end = same + 1;
    while (end < now.length && (diff(end) !== 0 || (end + 1 < now.length && diff(end + 1) !== 0))) end++;
    w.uint(end - same);
    for (i = same; i < end; i++) w.int(diff(i));
  }
}

function readList(r: Reader, old: number[]): number[] {
  const size = r.uint(MOST);
  const now = Array.from({ length: size }, (_, i) => old[i] ?? 0);
  for (let i = 0; i < size;) {
    i += r.uint(size - i);
    if (i === size) break;
    for (let n = r.uint(size - i); n > 0; n--) {
      now[i] += r.int();
      // `whole` never writes more than this.
      if (!(Math.abs(now[i++]) <= 2e9)) throw new Error('number too big');
    }
  }
  return now;
}

// --- Messages ---------------------------------------------------------------------------------------------

const SNAP = 1;
const KEYS_ = 2;
const NOTHING: Frame = [[], [], [], []];

/** Something that happened, numbered so it can be sent until the other side has it. */
export interface Numbered { n: number; tick: number; e: GameEvent }

export interface Snap {
  match: number;
  /** This message's number, and the older one it builds on (0 for none). */
  n: number;
  base: number;
  tick: number;
  /** The last of the player's own keys in it. */
  ack: number;
  events: Numbered[];
}

const short = (_: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);

export function writeSnap(s: Snap, frame: Frame, old: Frame | undefined): Uint8Array {
  const w = new Writer();
  w.byte(SNAP);
  w.uint(s.match);
  w.uint(s.n);
  w.uint(old ? s.n - s.base : 0);
  w.uint(s.tick);
  w.uint(s.ack);
  frame.forEach((list, i) => writeList(w, list, (old ?? NOTHING)[i]));
  if (s.events.length) {
    w.uint(s.events[0].n);
    w.text(JSON.stringify(s.events.map(({ tick, e }) => [s.tick - tick, e]), short));
  }
  return w.done();
}

/** Gives nothing when the message is broken, of another match, or builds on something never received. */
export function readSnap(bytes: Uint8Array, match: number, older: Map<number, Frame>): (Snap & { frame: Frame }) | undefined {
  try {
    const r = new Reader(bytes);
    if (r.byte() !== SNAP || r.uint() !== match) return undefined;
    const n = r.uint();
    const back = r.uint(n);
    const old = back ? older.get(n - back) : NOTHING;
    if (!old) return undefined;
    const tick = r.uint();
    const ack = r.uint();
    const frame = NOTHING.map((_, i) => readList(r, old[i]));
    const events: Numbered[] = [];
    if (r.left) {
      let id = r.uint();
      for (const [ago, e] of JSON.parse(r.text()) as [number, GameEvent][]) {
        if (isEvent(e)) events.push({ n: id, tick: tick - (Number(ago) || 0), e });
        id++;
      }
    }
    return { match, n, base: back && n - back, tick, ack, events, frame };
  } catch {
    return undefined;
  }
}

/** Keys as whole numbers: seq, mx, mz, yaw, pitch, buttons. An emote's number sits above the buttons. */
export type PackedInput = [seq: number, mx: number, mz: number, yaw: number, pitch: number, keys: number];

const BUTTONS: Record<Exclude<keyof Input, 'mx' | 'mz' | 'yaw' | 'pitch' | 'emote'>, true> = {
  sprint: true, jump: true, use: true, grab: true, first: true, tapUse: true, act: true, feed: true, drop: true, lantern: true, here: true, gadget: true,
};
const KEYS = Object.keys(BUTTONS) as (keyof typeof BUTTONS)[];

export function packInput(seq: number, i: Input): PackedInput {
  const keys = KEYS.reduce((bits, key, n) => (i[key] ? bits + 2 ** n : bits), Math.min(EMOTES.length, Math.max(0, Math.trunc(i.emote) || 0)) * 2 ** KEYS.length);
  return [seq, whole(i.mx * 1000), whole(i.mz * 1000), whole(i.yaw * 1000), whole(i.pitch * 1000), keys];
}

/** Both sides move by this, never by the raw keys, so they get the same answer. */
export function unpackInput([, mx, mz, yaw, pitch, keys]: PackedInput): Input {
  const size = Math.max(1000, Math.hypot(mx, mz));
  const input = { mx: mx / size, mz: mz / size, yaw: yaw / 1000, pitch: Math.max(-1.5, Math.min(1.5, pitch / 1000)) } as Input;
  KEYS.forEach((key, n) => (input[key] = Math.floor(keys / 2 ** n) % 2 === 1));
  input.emote = Math.floor(keys / 2 ** KEYS.length);
  return input;
}

export interface Keys {
  match: number;
  /** The newest snapshot and event the player has. */
  got: number;
  heard: number;
  inputs: PackedInput[];
}

export const MOST_INPUTS = 40;

export function writeKeys(k: Keys): Uint8Array {
  const w = new Writer();
  w.byte(KEYS_);
  w.uint(k.match);
  w.uint(k.got);
  w.uint(k.heard);
  w.uint(k.inputs.length);
  if (k.inputs.length) w.uint(k.inputs[0][0]);
  let old: number[] = [0, 0, 0, 0, 0, 0];
  for (const now of k.inputs) {
    let changed = 0;
    for (let i = 1; i < 6; i++) if (now[i] !== old[i]) changed |= 1 << i;
    w.byte(changed);
    for (let i = 1; i < 6; i++) if (changed & (1 << i)) w.int(now[i] - old[i]);
    old = now;
  }
  return w.done();
}

/** Gives nothing when the message is broken, so a bad peer cannot upset the match. */
export function readKeys(bytes: Uint8Array): Keys | undefined {
  try {
    const r = new Reader(bytes);
    if (r.byte() !== KEYS_) return undefined;
    const [match, got, heard] = [r.uint(), r.uint(), r.uint()];
    const count = r.uint(MOST_INPUTS);
    const inputs: PackedInput[] = [];
    let seq = count ? r.uint() : 0;
    let old = [0, 0, 0, 0, 0, 0];
    for (let n = 0; n < count; n++) {
      const changed = r.byte();
      const now = old.map((v, i) => (i && changed & (1 << i) ? v + r.int() : v));
      if (now[5] < 0 || now[5] >= (EMOTES.length + 1) * 2 ** KEYS.length || !now.every((v) => Math.abs(v) <= 2 ** 31)) return undefined;
      now[0] = seq++;
      inputs.push(now as PackedInput);
      old = now;
    }
    return r.left ? undefined : { match, got, heard, inputs };
  } catch {
    return undefined;
  }
}

/** More messages a second than this from one line, two seconds running, is no game. */
const LOUD = 700;

/**
 * Tells a line that sends without end from a page that was frozen and gets all it missed at once. Such a clump is
 * over in a moment, and nothing of it may be lost: a `start` is said only once. The seconds begin with a message,
 * not with the clock, so no clump falls into two of them.
 */
export class Loud {
  private since = -Infinity;
  private count = 0;
  private before = false;
  ok(now: number): boolean {
    if (now - this.since >= 1000) {
      this.before = this.count > LOUD && now - this.since < 2000;
      this.since = now;
      this.count = 0;
    }
    return ++this.count <= LOUD || !this.before;
  }
}

/** Is someone or something else moving this body? Then its own keys say nothing about where it is. */
export const isLoose = (p: Mover) => p.limp > 0 || (p.heldBy >= 0 && p.status === 'down');

/** For a match handed over whole: what a guest would not believe, no new host runs. */
export function isHonest(world: World): boolean {
  const info = JSON.parse(JSON.stringify(packInfo(world)));
  const all = [...world.players, ...world.items, ...world.props];
  const clean = fits(info) && cleanInfo(info);
  if (!clean || all.some((o) => Number.isNaN(o.x + o.y + o.z))) return false;
  // Names and looks as a room has them, whatever the last host wrote there.
  world.players.forEach((p, i) => TEXTS.players.forEach((key, n) => ((p as unknown as Row)[key] = clean.players[i][n])));
  for (const o of all) keepIn(o, ['x', 'y', 'z'], MOST_FAR);
  return true;
}
